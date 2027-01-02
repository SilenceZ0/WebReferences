/* AMBiENT: todas las imágenes al azar, con fundido, para dejarlo de fondo en una tele.
   Página aparte y sin sintaxis reciente (?., ??, ||=): los navegadores de las teles suelen ser antiguos. */
(function () {
  const $ = (id) => document.getElementById(id);
  const FADE = 4000, CAPTION = 9000, MAX_SCALE = 1.6;   // ampliar más una imagen pequeña la deja borrosa
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let all = [], deck = [], past = [], pos = -1;   // past: las escenas ya vistas, para poder volver atrás
  let current = null, paused = false, timer = 0, turn = 0, upcoming = null, fails = 0;

  const conf = { from: '', every: '30', names: true, shape: '' };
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
  let lastSrc = [], loadedAt = 0;
  function shuffled() {
    const d = all.filter((m) => !conf.from || m.group === conf.from || m.cat === conf.from);
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = d[i]; d[i] = d[j]; d[j] = t; }
    if (d.length > 1 && lastSrc.indexOf(d[d.length - 1].src) >= 0) d.unshift(d.pop());
    return d;
  }
  function refill(n) {
    if (deck.length >= n) return;
    while (deck.length < n) { const d = shuffled(); if (!d.length) return; deck = d.concat(deck); }
    if (Date.now() - loadedAt > 3600000) { loadedAt = Date.now(); load().catch(() => { /* sin red: sigue con lo que hay */ }); }   // en una tele siempre encendida, así entran los sobres nuevos
  }
  function at(i) {
    while (i >= past.length) {
      const rows = compose();
      if (!rows) return null;
      lastSrc = [].concat(...rows).map((m) => m.src);
      past.push({ rows, ratio: ratio() });
    }
    return past[i];
  }

  /* ---------- Orientación ---------- */
  const GAP = 6, WINDOW = 16, MAX_ROWS = 5;
  const turned = () => conf.shape === 'der' || conf.shape === 'izq';
  const size = () => (turned() ? [innerHeight, innerWidth] : [innerWidth, innerHeight]);
  const ratio = () => { const s = size(); return s[0] / s[1]; };
  const tall = () => (conf.shape ? conf.shape !== 'h' : ratio() < .85);
  // Zona del mural: toda la pantalla o, si se pide vertical en una apaisada, una columna 9:16 en el centro
  function area() {
    const s = size(), w = ratio() < .85 ? s[0] : Math.min(s[0], s[1] * 9 / 16);
    return { x: (s[0] - w) / 2, w, h: s[1] };
  }
  // Una escena son filas de una imagen o de dos verticales juntas. En horizontal, una sola
  function compose() {
    if (!tall()) { refill(1); return deck.length ? [[deck.pop()]] : null; }
    refill(WINDOW);
    const near = deck.slice(-WINDOW * 2).reverse();   // la próxima de la baraja, primero
    let list = near.filter((m, i) => near.findIndex((n) => n.src === m.src) === i);
    const fresh = list.filter((m) => lastSrc.indexOf(m.src) < 0);
    if (fresh.length > 3) list = fresh;
    list = list.slice(0, WINDOW);
    if (!list.length) return null;
    const a = area(), units = [];
    const unit = (row) => {
      const h = a.w / row.reduce((t, m) => t + m.w / m.h, 0);
      units.push({ row, h, bad: row.reduce((t, m) => t + .1 * Math.max(0, h / m.h / MAX_SCALE - 1), 0) });   // mejor no ampliar mucho las pequeñas
    };
    list.forEach((m, i) => { unit([m]); list.slice(0, i).forEach((n) => { if (m.h > m.w * 1.1 && n.h > n.w * 1.1) unit([n, m]); }); });
    // Busca las filas que, a todo el ancho, suman el alto de la pantalla: así casi no hay que recortar
    let best = null, err = Infinity;
    const search = (from, rows, h, bad) => {
      const e = Math.abs(Math.log(h / (a.h - GAP * (rows.length - 1)))) + bad + (rows.length < 2 ? .08 : 0);
      if (e < err) { err = e; best = rows; }
      if (rows.length === MAX_ROWS || h > a.h) return;
      for (let i = from; i < units.length && err > .03; i++) {
        const u = units[i];
        if (h + u.h < a.h * 1.2 && !rows.some((r) => r.some((m) => u.row.indexOf(m) >= 0))) search(i + 1, rows.concat([u.row]), h + u.h, bad + u.bad);
      }
    };
    units.filter((u) => u.row.indexOf(list[0]) >= 0).forEach((u) => { if (err > .03) search(0, [u.row], u.h, u.bad); });
    const used = [].concat(...best);
    used.forEach((m) => deck.splice(deck.lastIndexOf(m), 1));
    const k = Math.floor(Math.random() * best.length);
    return best.slice(k).concat(best.slice(0, k));   // que la primera no caiga siempre arriba
  }

  /* ---------- Escena ---------- */
  const image = (src) => new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => (im.decode ? im.decode().then(() => ok(im), () => ok(im)) : ok(im));
    im.onerror = () => no(new Error(src));
    im.src = src;
  });
  function prepare(i) {
    const scene = at(i);
    if (!scene) return Promise.reject(new Error('vacío'));
    if (upcoming && upcoming.scene === scene) return upcoming.ready;
    const list = [].concat(...scene.rows);
    const ready = Promise.all([image(list[0].thumb).catch(() => null)].concat(list.map((m) => image(m.src)))).then((got) => {
      const layer = document.createElement('div'); layer.className = 'layer';
      layer.appendChild(backdrop(got[0] || got[1]));
      const cells = list.map((m, n) => {
        const im = got[n + 1], box = document.createElement('div'); box.className = 'cell'; im.alt = m.title; box.appendChild(im);
        layer.appendChild(box);
        return { m, im, box };
      });
      return { layer, cells, scene, mural: tall() };
    });
    upcoming = { scene, ready };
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
  const place = (e, x, y, w, h) => Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  function fit(s) {
    if (s.mural) return fitMural(s);
    // Llena la pantalla si apenas se recorta; si no, la imagen se ve entera sobre su fondo
    const c = s.cells[0], m = c.m, W = size()[0], H = size()[1], contain = Math.min(W / m.w, H / m.h), cover = Math.max(W / m.w, H / m.h);
    s.full = contain / cover > .86 && cover <= MAX_SCALE;
    const k = s.full ? cover : Math.min(contain, MAX_SCALE), w = m.w * k, h = m.h * k;
    place(c.box, 0, 0, W, H); place(c.im, (W - w) / 2, (H - h) / 2, w, h);
  }
  function fitMural(s) {
    const a = area(), rows = s.scene.rows, sum = (row) => row.reduce((t, m) => t + m.w / m.h, 0);
    const room = a.h - GAP * (rows.length - 1), total = rows.reduce((t, r) => t + a.w / sum(r), 0);
    const k = Math.min(1.35, room / total);   // con muy pocas imágenes puede no llenarse: mejor centrar que recortar de más
    let y = (room - total * k) / 2, n = 0;
    s.full = true;
    rows.forEach((row) => {
      const h = a.w / sum(row) * k, free = a.w - GAP * (row.length - 1);
      let x = a.x;
      row.forEach((m) => {
        const w = free * (m.w / m.h) / sum(row), c = s.cells[n++];
        place(c.box, x, y, w, h); place(c.im, 0, 0, w, h);
        x += w + GAP;
      });
      y += h + GAP;
    });
  }
  function drift(s) {
    if (calm.matches) return;
    const a = s.full ? 1 : .955, b = s.full ? 1.045 : 1;
    s.cells.forEach((c) => {
      const out = Math.random() < .5;
      c.im.style.transform = 'scale(' + (out ? b : a) + ')';
      c.im.getBoundingClientRect();   // fija el punto de partida antes de animar
      c.im.style.transition = 'transform ' + (Number(conf.every) * 1000 + FADE * 2) + 'ms linear';
      c.im.style.transform = 'scale(' + (out ? a : b) + ')';
    });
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
      caption(s);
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
  function write(c, m) { c.children[0].textContent = m.title; c.children[1].textContent = m.by; }
  function caption(s) {
    const c = $('caption');
    clearTimeout(capTimer); c.classList.remove('on'); s.layer.classList.remove('named');
    if (!conf.names) return;
    capTimer = setTimeout(() => {
      if (s.mural) {
        s.cells.forEach((x) => { if (x.box.children.length < 2 && (x.m.title || x.m.by)) { const p = c.cloneNode(true); p.removeAttribute('id'); p.className = 'cap'; write(p, x.m); x.box.appendChild(p); p.getBoundingClientRect(); } });
        s.layer.classList.add('named');
      } else if (s.cells[0].m.title || s.cells[0].m.by) { write(c, s.cells[0].m); c.classList.add('on'); }
      capTimer = setTimeout(() => { c.classList.remove('on'); s.layer.classList.remove('named'); }, CAPTION);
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
  $('from').onchange = (e) => { conf.from = e.target.value; save(); past = past.slice(0, pos + 1); upcoming = null; deck = []; go(pos + 1); wake(); };
  // Otra orientación u otra proporción: las escenas preparadas ya no encajan
  function recompose() { past = []; pos = -1; upcoming = null; if (all.length) go(0); }
  const drawShape = () => { document.body.classList.toggle('der', conf.shape === 'der'); document.body.classList.toggle('izq', conf.shape === 'izq'); };
  $('shape').value = conf.shape;
  if ($('shape').selectedIndex < 0) $('shape').value = conf.shape = '';
  $('shape').onchange = (e) => { conf.shape = e.target.value; save(); drawShape(); if (current) fit(current); recompose(); wake(); };
  drawShape();
  const drawNames = () => $('names').setAttribute('aria-pressed', conf.names);
  $('names').onclick = () => { conf.names = !conf.names; save(); drawNames(); if (current) caption(current); };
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
  let resized = 0;
  addEventListener('resize', () => {
    if (!current) return;
    fit(current); clearTimeout(resized);
    resized = setTimeout(() => { if (tall() !== current.mural || (current.mural && Math.abs(Math.log(ratio() / current.scene.ratio)) > .08)) recompose(); }, 400);
  });

  awake(); wake(12000);
  (function start() {
    load().then(() => { loadedAt = Date.now(); go(0); }, (e) => { console.error(e); $('msg').textContent = 'No se han podido cargar las imágenes. Reintentando…'; setTimeout(start, 10000); });
  })();
})();
