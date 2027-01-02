/* AMBiENT: todas las imágenes al azar, con fundido, para dejarlo de fondo en una tele.
   Página aparte y sin sintaxis reciente (?., ??, ||=): los navegadores de las teles suelen ser antiguos. */
(function () {
  const $ = (id) => document.getElementById(id);
  const FADE = 4000, CAPTION = 9000, MAX_SCALE = 1.6;   // ampliar más una imagen pequeña la deja borrosa
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let all = [], deck = [], past = [], pos = -1;   // past: lo ya visto, para poder volver atrás
  let current = null, paused = false, timer = 0, turn = 0, upcoming = null, fails = 0;

  const conf = { from: '', every: '30', names: true };
  try { Object.assign(conf, JSON.parse(localStorage.getItem('ambient') || '{}')); } catch (e) { /* bloqueado: valores de serie */ }
  const save = () => { try { localStorage.setItem('ambient', JSON.stringify(conf)); } catch (e) { /* no se recuerda */ } };

  /* ---------- Datos ---------- */
  const json = (url) => fetch(url, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });
  function load() {
    return Promise.all([json('data/referencias.json'), json('sobres/sobres.json')]).then(([lib, packs]) => {
      const list = [];
      const add = (refs, group, cat, name) => refs.forEach((r) => r.images.forEach((m) => list.push({ src: m.src, w: m.w, h: m.h, thumb: r.thumb, title: r.title || '', by: [r.author, name === r.author ? '' : name].filter(Boolean).join(' · '), group, cat })));
      add(lib.referencias, 'lib', '', '');
      packs.sobres.forEach((p) => add(p.referencias, 's:' + p.id, 'c:' + p.categoria, p.nombre));
      all = list;
      const sel = $('from');
      while (sel.children.length > 2) sel.removeChild(sel.lastChild);
      packs.categorias.forEach((c) => {
        const mine = packs.sobres.filter((p) => p.categoria === c.id);
        if (!mine.length) return;
        const g = document.createElement('optgroup'); g.label = c.nombre;
        g.appendChild(new Option('Todo ' + c.nombre, 'c:' + c.id));
        mine.forEach((p) => g.appendChild(new Option(p.nombre, 's:' + p.id)));
        sel.appendChild(g);
      });
      sel.value = conf.from;
      if (sel.selectedIndex < 0) sel.value = conf.from = '';   // el sobre guardado ya no existe
    });
  }

  /* Baraja: no repite ninguna hasta que han salido todas */
  function shuffle() {
    deck = all.filter((m) => !conf.from || m.group === conf.from || m.cat === conf.from);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    const last = past[past.length - 1];
    if (last && deck.length > 1 && deck[deck.length - 1].src === last.src) deck.unshift(deck.pop());
  }
  function at(i) {
    while (i >= past.length) {
      if (!deck.length) { shuffle(); load().catch(() => { /* sin red: sigue con lo que hay */ }); }   // en una tele siempre encendida, así entran los sobres nuevos
      if (!deck.length) return null;
      past.push(deck.pop());
    }
    return past[i];
  }

  /* ---------- Escena ---------- */
  const image = (src) => new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => (im.decode ? im.decode().then(() => ok(im), () => ok(im)) : ok(im));
    im.onerror = () => no(new Error(src));
    im.src = src;
  });
  function prepare(i) {
    const m = at(i);
    if (!m) return Promise.reject(new Error('vacío'));
    if (upcoming && upcoming.m === m) return upcoming.ready;
    const ready = Promise.all([image(m.src), image(m.thumb).catch(() => null)]).then(([im, mini]) => {
      const layer = document.createElement('div'); layer.className = 'layer';
      layer.appendChild(backdrop(mini || im)); im.alt = m.title; layer.appendChild(im);
      return { layer, im, m };
    });
    upcoming = { m, ready };
    ready.catch(() => { /* lo trata quien la pida */ });
    return ready;
  }
  // Fondo desenfocado: se reduce a unos pocos píxeles y se vuelve a ampliar. Mucho más ligero que un filtro CSS
  function backdrop(im) {
    const draw = (src, w, h, sw, sh) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      const s = Math.max(w / sw, h / sh);
      x.drawImage(src, (w - sw * s) / 2, (h - sh * s) / 2, sw * s, sh * s);
      return c;
    };
    let c = draw(im, 64, 36, im.naturalWidth, im.naturalHeight), w = 64, h = 36;
    for (const n of [32, 16, 8, 16, 32, 64, 128, 256]) { const nh = Math.round(n * 9 / 16); c = draw(c, n, nh, w, h); w = n; h = nh; }
    return c;
  }
  // Llena la pantalla si apenas se recorta; si no, la imagen se ve entera sobre su fondo
  function fit(s) {
    const W = innerWidth, H = innerHeight, m = s.m, contain = Math.min(W / m.w, H / m.h), cover = Math.max(W / m.w, H / m.h);
    s.full = contain / cover > .86 && cover <= MAX_SCALE;
    const k = s.full ? cover : Math.min(contain, MAX_SCALE), w = m.w * k, h = m.h * k;
    Object.assign(s.im.style, { width: w + 'px', height: h + 'px', left: (W - w) / 2 + 'px', top: (H - h) / 2 + 'px' });
  }
  function drift(s) {
    if (calm.matches) return;
    const a = s.full ? 1 : .955, b = s.full ? 1.045 : 1, out = Math.random() < .5;
    s.im.style.transform = 'scale(' + (out ? b : a) + ')';
    s.im.getBoundingClientRect();   // fija el punto de partida antes de animar
    s.im.style.transition = 'transform ' + (Number(conf.every) * 1000 + FADE * 2) + 'ms linear';
    s.im.style.transform = 'scale(' + (out ? a : b) + ')';
  }

  function go(i) {
    clearTimeout(timer);
    const mine = ++turn;
    if (i < 0) i = 0;
    prepare(i).then((s) => {
      if (mine !== turn) return;
      fails = 0; pos = i; upcoming = null; $('msg').textContent = '';
      const old = current; current = s;
      fit(s); $('scene').appendChild(s.layer); drift(s);
      s.layer.getBoundingClientRect(); s.layer.classList.add('on');
      setTimeout(() => { if (old) old.layer.remove(); }, FADE + 200);
      caption(s.m);
      if (past.length > 400) { past.splice(0, 200); pos -= 200; }   // encendida durante días, la lista no crece sin fin
      prepare(pos + 1).catch(() => {});
      wait();
    }, () => {
      if (mine !== turn) return;
      upcoming = null;
      if (!all.length || !at(i)) { $('msg').textContent = 'No hay imágenes que mostrar.'; return; }
      pos = i;
      // Sin conexión no se queda en bucle: cada fallo espera un poco más
      timer = setTimeout(() => go(pos + 1), Math.min(30000, 500 * Math.pow(2, fails++)));
    });
  }
  function wait() {
    clearTimeout(timer);
    if (!paused && !document.hidden) timer = setTimeout(() => go(pos + 1), Number(conf.every) * 1000 + FADE);
  }

  // El texto se va solo: uno fijo acabaría marcando las pantallas OLED
  let capTimer = 0;
  function caption(m) {
    const c = $('caption');
    clearTimeout(capTimer); c.classList.remove('on');
    if (!conf.names || !(m.title || m.by)) return;
    capTimer = setTimeout(() => {
      c.children[0].textContent = m.title; c.children[1].textContent = m.by;
      c.classList.add('on');
      capTimer = setTimeout(() => c.classList.remove('on'), CAPTION);
    }, 1600);
  }

  /* ---------- Controles ---------- */
  const panel = $('panel'), idle = () => document.body.classList.contains('idle');
  let idleTimer = 0;
  function wake(ms) {
    document.body.classList.remove('idle'); clearTimeout(idleTimer);
    const open = document.activeElement && document.activeElement.tagName === 'SELECT';   // puede tener la lista desplegada
    idleTimer = setTimeout(() => { if (panel.contains(document.activeElement)) document.activeElement.blur(); document.body.classList.add('idle'); }, ms || (open ? 20000 : 5000));
  }
  let mx = -1, my = -1;
  addEventListener('mousemove', (e) => { if (e.screenX === mx && e.screenY === my) return; mx = e.screenX; my = e.screenY; wake(); });
  addEventListener('click', () => wake());
  addEventListener('touchstart', () => wake(), { passive: true });

  function setPaused(p) { paused = p; $('pause').textContent = p ? 'Reanudar' : 'Pausar'; wait(); }
  $('pause').onclick = () => setPaused(!paused);
  $('next').onclick = () => go(pos + 1);
  $('prev').onclick = () => go(pos - 1);
  $('every').value = conf.every;
  if ($('every').selectedIndex < 0) $('every').value = conf.every = '30';
  $('every').onchange = (e) => { conf.every = e.target.value; save(); wait(); wake(); };
  $('from').onchange = (e) => { conf.from = e.target.value; save(); past = past.slice(0, pos + 1); upcoming = null; shuffle(); go(pos + 1); wake(); };
  const drawNames = () => $('names').setAttribute('aria-pressed', conf.names);
  $('names').onclick = () => { conf.names = !conf.names; save(); drawNames(); if (current) caption(current.m); };
  drawNames();

  const root = document.documentElement, enter = root.requestFullscreen || root.webkitRequestFullscreen, leave = document.exitFullscreen || document.webkitExitFullscreen;
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  $('full').hidden = !enter;
  $('full').onclick = () => { const p = isFull() ? leave.call(document) : enter.call(root); if (p && p.catch) p.catch(() => {}); };
  const drawFull = () => { $('full').textContent = isFull() ? 'Salir de pantalla completa' : 'Pantalla completa'; };
  document.addEventListener('fullscreenchange', drawFull); document.addEventListener('webkitfullscreenchange', drawFull);

  // Mando: con los controles ocultos, izquierda y derecha pasan de imagen y cualquier otra tecla los muestra
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, hidden = idle();
    if (hidden && d) { e.preventDefault(); go(pos + d); return; }
    if (['Shift', 'Escape', 'F11'].indexOf(e.key) >= 0) return;
    wake();
    const items = [].filter.call(panel.querySelectorAll('button,select,a'), (x) => !x.hidden), i = items.indexOf(document.activeElement);
    if (hidden || (i < 0 && e.key !== 'Tab')) { e.preventDefault(); if (e.key === ' ') setPaused(!paused); (e.key === ' ' ? $('pause') : items[0]).focus(); return; }
    if (d && i >= 0) { e.preventDefault(); items[(i + d + items.length) % items.length].focus(); }
  });

  /* Que la pantalla no se apague, donde el navegador lo permita */
  let lock = null;
  function awake() {
    if (!navigator.wakeLock || document.hidden || lock) return;
    navigator.wakeLock.request('screen').then((l) => { lock = l; l.addEventListener('release', () => { lock = null; }); }, () => {});
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else { awake(); if (current) wait(); } });
  addEventListener('click', awake);
  addEventListener('resize', () => { if (current) fit(current); });

  awake(); wake(12000);
  (function start() {
    load().then(() => go(0), (e) => { console.error(e); $('msg').textContent = 'No se han podido cargar las imágenes. Reintentando…'; setTimeout(start, 10000); });
  })();
})();
