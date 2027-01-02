/* Muro y ficha. Todo el estado (canal, búsqueda, color, orden, ficha abierta) vive en la URL. */
(() => {
  const $ = (id) => document.getElementById(id);
  const COLORS = { rojo: '#c93a34', naranja: '#e0822f', amarillo: '#e6c53c', verde: '#4f9a4c', turquesa: '#3fb0a8', azul: '#3c6fc0', violeta: '#7d55b8', rosa: '#dd7fa8', marron: '#7a5236', negro: '#141414', gris: '#858585', blanco: '#f2f2f2' };
  const PAGE = 120, { oklab, extract } = Paleta;
  let refs = [], shown = [], drawn = 0, shuffle = new Map(), loaded = false;

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function colorName(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    if (max < .16) return 'negro';
    const s = d / max;
    if (s < .16) return l > .82 ? 'blanco' : l < .16 ? 'negro' : 'gris';
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    if (h >= 12 && h < 48 && max < .62) return 'marron';
    if (h < 12 || h >= 345) return l > .68 ? 'rosa' : 'rojo';
    return h < 42 ? 'naranja' : h < 68 ? 'amarillo' : h < 160 ? 'verde' : h < 198 ? 'turquesa' : h < 255 ? 'azul' : h < 292 ? 'violeta' : 'rosa';
  }

  /* ---------- Estado en la URL ---------- */
  const get = (k) => new URLSearchParams(location.search).get(k) || '';
  function urlWith(changes) {
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(changes)) v ? p.set(k, v) : p.delete(k);
    const s = p.toString();
    return s ? '?' + s : location.pathname;
  }
  function go(changes, replace) {
    if ('ver' in changes && changes.ver !== 'tools') changes = { ...changes, t: '', f: '', fase: '' };   // filtros propios de T00Ls
    if ('ver' in changes && changes.ver !== 'sobres') changes = { ...changes, s: '', cat: '' };   // sobre y categoría abiertos
    history[replace ? 'replaceState' : 'pushState'](null, '', urlWith(changes)); render();
  }
  addEventListener('popstate', () => render());
  const plain = (e) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.button);

  /* ---------- Muro ---------- */
  let lastKey = null;
  function render() {
    if (!loaded) return;
    const canal = get('canal'), q = get('q'), color = get('color'), orden = get('orden'), ver = get('ver'), build = ver === 'build', board = ver === 'board', tools = ver === 'tools', packs = ver === 'sobres', apart = build || board || tools || packs, tags = picked();
    if ($('q').value.trim() !== q) $('q').value = q;
    const key = [canal, q, color, orden, ver, get('s'), get('cat'), tags].join('\n');
    if (key !== lastKey) {
      lastKey = key;
      const words = norm(q).split(/\s+/).filter(Boolean);
      shown = refs.filter((r) => (!canal || r.channel === canal) && (!color || r._colors.has(color)) && tags.every((t) => r._tags.has(t)) && words.every((w) => r._text.includes(w)));
      if (packs) shown = Sobres.list(get('s'));   // la ficha pasa de una a otra dentro del sobre
      if (orden === 'azar') shown.sort((a, b) => shuffle.get(a.id) - shuffle.get(b.id));
      for (const b of $('channels').children) b.setAttribute('aria-pressed', b.dataset.c === canal);
      for (const b of $('colors').children) b.setAttribute('aria-pressed', b.dataset.c === color);
      for (const b of document.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', !apart && b.dataset.sort === orden);
      $('tab-build').setAttribute('aria-pressed', build); $('tab-board').setAttribute('aria-pressed', board); $('tab-tools').setAttribute('aria-pressed', tools); $('tab-packs').setAttribute('aria-pressed', packs);
      $('build').hidden = $('b-btns').hidden = !build;
      if ($('picker').open) $('picker').close();
      Board.show(board, { refs, pick: openPicker, open: (id) => go({ r: id }) });
      for (const id of ['channels', 'colors', 'count', 'wall', 'more', 'toggles']) $(id).hidden = apart;
      drawTags(tags, apart);
      $('count').textContent = shown.length === 1 ? '1 referencia' : `${shown.length} referencias`;
      $('wall').textContent = ''; drawn = 0; if (!packs) draw();
      const none = !shown.length && !(apart && refs.length);
      $('empty').hidden = !none; $('tools').hidden = !refs.length; $('clear').hidden = !refs.length;
      if (none) message(refs.length ? ['Nada con esos filtros', 'Prueba con otra palabra, color, canal o etiqueta.'] : ['El muro está vacío', 'Las referencias aparecerán aquí en cuanto se publique la primera.']);
    }
    Tools.show(tools, { refs, get, go, url: urlWith, plain, norm, tile });
    Sobres.show(packs, { get, go, url: urlWith, plain, tile, ready, refresh: () => { lastKey = null; render(); } });
    renderView(refs.find((r) => r.id === get('r')) || Sobres.find(get('r')));
  }
  function message([t, p]) { $('empty').hidden = false; $('empty').querySelector('h1').textContent = t; $('empty').querySelector('p').textContent = p; }

  function tile(r, info) {
    const a = el('a', { href: urlWith({ r: r.id }) }, el('img', { src: r.thumb, alt: r.title || 'Referencia sin título', loading: 'lazy', decoding: 'async' }));
    if (info) {
      a.append(el('span', {}, r.title || 'Sin título', el('small', { textContent: r.author || r.channel || '' })));
      if (r.images.length > 1) a.append(el('b', { textContent: r.images.length, title: `${r.images.length} imágenes` }));
    }
    a.onclick = (e) => { if (plain(e)) { e.preventDefault(); go({ r: r.id }); } };
    return a;
  }
  function draw() { $('wall').append(...shown.slice(drawn, drawn + PAGE).map(wallTile)); drawn = Math.min(drawn + PAGE, shown.length); layout(); }

  /* Sin recortes: cada imagen con su proporción, en columnas. Se recuerda en este navegador */
  let whole = false, wallWidth = 0;
  try { whole = localStorage.getItem('sinRecortes') === '1'; } catch { /* bloqueado: empieza en cuadrados */ }
  function wallTile(r) {
    const a = tile(r, true), m = r.images[0];
    if (whole) { a.firstChild.src = m.src; a.style.backgroundColor = r.colors[0] || ''; }   // la miniatura está recortada: hace falta la imagen
    a._tall = m.h / m.w;
    return a;
  }
  function layout() {
    const wall = $('wall'); wall.classList.toggle('whole', whole);
    if (!whole) { wall.style.height = ''; return; }
    const css = getComputedStyle(wall), pad = parseFloat(css.paddingLeft), gap = parseFloat(css.columnGap) || 6, w = wall.clientWidth - pad * 2;
    if (w <= 0) return;
    const n = Math.max(2, Math.floor((w + gap) / (240 + gap))), size = (w - gap * (n - 1)) / n, cols = Array(n).fill(0);
    for (const a of wall.children) {
      const c = cols.indexOf(Math.min(...cols)), h = size * a._tall;   // siempre a la columna más corta
      Object.assign(a.style, { left: `${pad + c * (size + gap)}px`, top: `${cols[c]}px`, width: `${size}px`, height: `${h}px` });
      cols[c] += h + gap;
    }
    wall.style.height = `${Math.max(0, Math.max(...cols) - gap)}px`;
  }
  new ResizeObserver(() => { const w = $('wall').clientWidth; if (w !== wallWidth) { wallWidth = w; layout(); } }).observe($('wall'));
  $('t-whole').setAttribute('aria-pressed', whole);
  $('t-whole').onclick = () => {
    whole = !whole; $('t-whole').setAttribute('aria-pressed', whole);
    try { localStorage.setItem('sinRecortes', whole ? '1' : ''); } catch { /* dura hasta cerrar la página */ }
    $('wall').replaceChildren(...shown.slice(0, drawn).map(wallTile)); layout();
  };

  /* Etiquetas: se combinan (tienen que estar todas). El número dice cuántas quedarían al añadirla */
  let allTags = [], tagsOpen = false;   // allTags: [clave sin mayúsculas ni acentos, nombre]
  const picked = () => get('tags').split(',').filter(Boolean);
  function indexTags() {
    const names = new Map();
    for (const t of refs.flatMap((r) => r.tags)) { const k = norm(t), n = names.get(k) || new Map(); n.set(t, (n.get(t) || 0) + 1); names.set(k, n); }
    const total = (n) => [...n.values()].reduce((a, b) => a + b, 0);
    allTags = [...names].sort((a, b) => total(b[1]) - total(a[1]) || a[0].localeCompare(b[0], 'es')).map(([k, n]) => [k, [...n].sort((a, b) => b[1] - a[1])[0][0]]);
    tagsOpen = picked().length > 0;
  }
  function drawTags(tags, build) {
    const panel = $('t-panel');
    $('t-tags').setAttribute('aria-expanded', tagsOpen); $('t-tags').setAttribute('aria-pressed', tagsOpen || tags.length > 0);
    $('t-tags').textContent = tags.length ? `Etiquetas (${tags.length})` : 'Etiquetas';
    panel.hidden = build || !tagsOpen;
    if (panel.hidden) return;
    const had = panel.contains(document.activeElement) && document.activeElement.dataset.t;
    panel.replaceChildren(...allTags.map(([k, name]) => [k, name, shown.filter((r) => r._tags.has(k)).length]).filter(([k, , n]) => n || tags.includes(k)).map(([k, name, n]) => {
      const on = tags.includes(k), b = el('button', { type: 'button' }, name, el('small', { textContent: n }));
      b.dataset.t = k; b.setAttribute('aria-pressed', on);
      b.onclick = () => go({ tags: (on ? tags.filter((t) => t !== k) : [...tags, k]).join(',') });
      return b;
    }));
    if (tags.length) { const b = el('button', { type: 'button', className: 'none', textContent: 'Quitar todas' }); b.onclick = () => { go({ tags: '' }); $('t-tags').focus(); }; panel.append(b); }
    if (had) [...panel.children].find((b) => b.dataset.t === had)?.focus();
  }
  $('t-tags').onclick = () => { tagsOpen = !tagsOpen; drawTags(picked(), false); };

  /* Parecidas: mitad por colores y el resto por etiquetas (las raras cuentan más) y canal */
  function colorGap(a, b) {
    let sum = 0, all = 0;
    a.forEach((p, i) => { const w = 1 / Math.sqrt(i + 1); sum += w * Math.min(...b.map((q) => Paleta.dist(p, q))); all += w; });
    return sum / all;
  }
  function similar(r) {
    const value = (t) => Math.log((refs.length + 1) / refs.filter((x) => x._tags.has(t)).length), worth = new Map(allTags.map(([k]) => [k, value(k)]));
    const add = (ts) => ts.reduce((s, t) => s + worth.get(t), 0);
    const score = (x) => {
      const color = r._space.length && x._space.length ? 1 - Math.min(1, (colorGap(r._space, x._space) + colorGap(x._space, r._space)) / .3) : 0;
      const any = add([...new Set([...r._tags, ...x._tags])]), tags = any ? add([...r._tags].filter((t) => x._tags.has(t))) / any : 0;
      return .5 * color + .4 * tags + (r.channel && r.channel === x.channel ? .1 : 0);
    };
    return refs.filter((x) => x !== r).map((x) => [score(x), x]).sort((a, b) => b[0] - a[0]).slice(0, 9).map(([, x]) => x);
  }
  const moreSeen = new IntersectionObserver((es) => { if (es[0].isIntersecting && drawn < shown.length) { draw(); moreSeen.unobserve($('more')); moreSeen.observe($('more')); } }, { rootMargin: '900px' });

  /* ---------- Ficha ---------- */
  const view = $('view');
  let current = null, wallTitle = document.title;
  function renderView(r) {
    if (current !== r) closeZoom();
    if (!r) { if (view.open) view.close(); document.documentElement.style.overflow = ''; document.title = wallTitle; current = null; return; }
    if (current !== r) {
      current = r;
      const name = r.title || 'Sin título';
      document.title = `${name} · ${wallTitle}`;
      $('v-stage').className = 'stage' + (r.images.length > 1 ? ' many' : '');
      $('v-stage').replaceChildren(...r.images.map((m, i) => el('a', { href: m.src, target: '_blank', title: 'Pulsa para ampliar' }, el('img', { src: m.src, width: m.w, height: m.h, alt: r.images.length > 1 ? `${name}, imagen ${i + 1}` : name }))));
      $('v-title').textContent = name;
      $('v-author').textContent = r.author || 'Autor desconocido';
      const ok = /^https?:\/\//i.test(r.source || '');
      $('v-source').hidden = !ok; if (ok) $('v-source').href = r.source;
      $('v-notes').textContent = r.notes || ''; $('v-notes').hidden = !r.notes;
      const pal = $('v-pal'), hint = pal.querySelector('.hint');
      pal.hidden = !r.colors.length; hint.textContent = 'Pulsa un color para copiarlo';
      pal.querySelector('.palette').replaceChildren(...r.colors.map((c) => {
        const b = el('button', { type: 'button', title: c }); b.style.background = c; b.setAttribute('aria-label', `Copiar ${c}`);
        b.onclick = () => navigator.clipboard.writeText(c).then(() => { hint.textContent = `${c} copiado`; }, () => { hint.textContent = c; });
        return b;
      }));
      $('v-tags').hidden = !r.tags.length;
      $('v-tags').querySelector('div').replaceChildren(...r.tags.map((t) => { const b = el('button', { type: 'button', textContent: t }); b.onclick = () => { tagsOpen = true; go({ r: '', ver: '', q: '', canal: '', color: '', tags: norm(t) }); }; return b; }));
      const rel = similar(r);
      $('v-rel').hidden = !rel.length;
      $('v-rel').querySelector('div').replaceChildren(...rel.map((x) => tile(x)));
    }
    const i = shown.indexOf(r);
    $('prev').disabled = i < 1; $('next').disabled = i < 0 || i >= shown.length - 1;
    if (!view.open) view.showModal();
    document.documentElement.style.overflow = 'hidden';
    view.scrollTop = $('v-stage').scrollTop = view.querySelector('aside').scrollTop = 0;
  }
  // Pasar de una a otra no llena el historial: «atrás» vuelve al muro
  const step = (d) => { const n = shown[shown.indexOf(current) + d]; if (current && shown.includes(current) && n) go({ r: n.id }, true); };
  const close = () => go({ r: '' });
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('close').onclick = close;
  view.addEventListener('cancel', (e) => { e.preventDefault(); z ? closeZoom() : close(); });
  view.addEventListener('close', () => { if (get('r')) close(); });
  $('v-stage').onclick = (e) => { if (e.target === $('v-stage')) close(); };
  addEventListener('keydown', (e) => { if (view.open && !e.altKey && !e.ctrlKey && !e.metaKey) { if (z) return zoomKey(e); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); } });

  /* ---------- BUiLD: herramientas para artistas ---------- */
  $('tab-tools').onclick = () => go({ ver: 'tools', q: '', canal: '', color: '', orden: '', tags: '', t: '', f: '', fase: '' });
  $('tab-packs').onclick = () => go({ ver: 'sobres', q: '', canal: '', color: '', orden: '', tags: '', s: '', cat: '' });
  $('tab-ambient').onclick = () => { location.href = 'ambient.html'; };
  $('tab-board').onclick = () => go({ ver: 'board', q: '', canal: '', color: '', orden: '', tags: '' });
  $('tab-build').onclick = () => go({ ver: 'build', q: '', canal: '', color: '', orden: '', tags: '' });
  // Baraja: no repite ninguna referencia hasta que han salido todas
  let deck = [], last = null;
  function deal() {
    if (!deck.length) {
      deck = [...refs];
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      if (deck.length > 1 && deck.at(-1) === last) deck.unshift(deck.pop());
    }
    return last = deck.pop();
  }
  let back;
  function note(text) { $('b-msg').textContent = text; clearTimeout(back); back = setTimeout(() => { $('b-msg').textContent = ''; }, 2200); }
  const copy = (hex) => navigator.clipboard.writeText(hex).then(() => note(`${hex} copiado`), () => note(`No se pudo copiar ${hex}`));
  function chip(hex, light, cls = '') {
    const b = el('button', { type: 'button', className: cls, textContent: hex, title: 'Copiar' });
    b.style.background = hex; b.style.color = light ? '#000' : '#fff'; b.setAttribute('aria-label', `Copiar ${hex}`);
    b.onclick = () => copy(hex);
    return b;
  }
  const isLight = (hex) => oklab(...Paleta.rgbOf(hex))[0] > .62;

  /* Lupa de materiales: amplía la zona del cursor y guarda recortes con su color */
  const lens = $('l-view'), MAX_SAMPLES = 6;
  let shot = null, samples = [];   // shot: imagen actual, sus píxeles y el punto (x, y) observado
  try { samples = JSON.parse(localStorage.getItem('muestras') || '[]').filter((s) => /^data:image\//.test(s.src) && /^#[0-9a-f]{6}$/.test(s.hex)).slice(0, MAX_SAMPLES); } catch { samples = []; }
  const side = () => Math.min(shot.w, shot.h) / $('l-zoom').value;   // con 1, el cuadrado más grande que cabe en la imagen
  function crop(cv) {
    const x = cv.getContext('2d'), s = side();
    x.clearRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high';
    // Cerca de los bordes el encuadre se queda dentro de la imagen; lo que se mueve es la marca
    const start = (p, len) => s >= len ? (len - s) / 2 : clamp(p - s / 2, 0, len - s), ox = start(shot.x, shot.w), oy = start(shot.y, shot.h);
    x.drawImage(shot.img, ox, oy, s, s, 0, 0, cv.width, cv.height);
    shot.mark = [(shot.x - ox) / s, (shot.y - oy) / s];
    return x;
  }
  function look(x, y) {
    shot.x = clamp(x, 0, shot.w - 1); shot.y = clamp(y, 0, shot.h - 1);
    const p = shot.px.getImageData(Math.floor(shot.x), Math.floor(shot.y), 1, 1).data;
    shot.hex = '#' + [...p].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
    const c = crop(lens), [mx, my] = shot.mark.map((v) => v * lens.width);
    for (const [w, col] of [[6, '#000'], [2, '#fff']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.arc(mx, my, 14, 0, 7); c.stroke(); }
    $('l-dot').style.background = shot.hex; $('l-hex').textContent = shot.hex;
  }
  function aim(e) { const r = shot.img.getBoundingClientRect(); look((e.clientX - r.left) / r.width * shot.w, (e.clientY - r.top) / r.height * shot.h); }
  function inspect(img) {
    const w = img.naturalWidth, h = img.naturalHeight, px = el('canvas', { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    px.drawImage(img, 0, 0); shot = { img, w, h, px };
    look(w / 2, h / 2);
  }
  function keep() {
    if (samples.length >= MAX_SAMPLES) return note(`Ya tienes ${MAX_SAMPLES} muestras: quita una para guardar otra`);
    const cv = el('canvas', { width: 400, height: 400 }); crop(cv);
    samples.push({ src: cv.toDataURL('image/webp', .9), hex: shot.hex }); store(); note('Muestra guardada');
  }
  function store() { try { localStorage.setItem('muestras', JSON.stringify(samples)); } catch { /* sin espacio o bloqueado: duran hasta cerrar la página */ } drawSamples(); }
  function drawSamples() {
    $('l-save').hidden = !samples.length;
    $('l-list').replaceChildren(...samples.map((s, i) => {
      const del = el('button', { type: 'button', className: 'del', textContent: '✕', title: 'Quitar' }); del.setAttribute('aria-label', `Quitar muestra ${i + 1}`);
      del.onclick = () => { samples.splice(i, 1); store(); };
      return el('div', {}, el('img', { src: s.src, alt: `Muestra ${i + 1}` }), chip(s.hex, isLight(s.hex), 'hex'), del);
    }), ...Array.from({ length: MAX_SAMPLES - samples.length }, () => el('div', { className: 'slot' })));
  }
  const pane = $('b-img');
  pane.onclick = (e) => { if (shot && !dragged && e.target === shot.img) { aim(e); keep(); } };

  /* Enfoques: tres recortes grandes de la imagen. Salen elegidos por detalle y se redibujan arrastrando */
  const FOCUS = 3;
  let zones = [], active = 0, dragged = false, drag = null;
  // Divide la imagen en tres franjas y busca en cada una el encuadre 16:9 con más detalle
  function suggest() {
    const k = 160 / Math.max(shot.w, shot.h), W = Math.max(2, Math.round(shot.w * k)), H = Math.max(2, Math.round(shot.h * k));
    const c = el('canvas', { width: W, height: H }).getContext('2d'); c.drawImage(shot.img, 0, 0, W, H);
    const d = c.getImageData(0, 0, W, H).data, sum = new Float64Array((W + 1) * (H + 1));
    const lum = (x, y) => { const i = (Math.min(y, H - 1) * W + Math.min(x, W - 1)) * 4; return d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; };
    for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) {
      row += Math.abs(lum(x + 1, y) - lum(x, y)) + Math.abs(lum(x, y + 1) - lum(x, y));
      sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
    }
    const area = (x, y, w, h) => { const [a, b, r, t] = [x, y, x + w, y + h].map(Math.round); return sum[t * (W + 1) + r] - sum[b * (W + 1) + r] - sum[t * (W + 1) + a] + sum[b * (W + 1) + a]; };
    const wide = W / H > 1.6, h = wide ? Math.min(W * .32 * 9 / 16, H) : Math.min(H * .32, W * .6 * 9 / 16), w = h * 16 / 9;
    return Array.from({ length: FOCUS }, (_, i) => {
      const len = wide ? W : H, size = wide ? w : h, mid = (i + .5) * len / FOCUS, slack = (len / FOCUS - size) / 2;   // cada recuadro se queda en su franja: no se solapan
      const lo = clamp(mid - slack - size / 2, 0, len - size), hi = clamp(mid + slack - size / 2, 0, len - size), end = wide ? H - h : W - w;
      let best = null, top = -1;
      for (let m = lo; m <= hi; m += 1) for (let o = 0; o <= end; o += 1) {
        const [x, y] = wide ? [m, o] : [o, m], s = area(x, y, w, h) + 2 * area(x + w / 4, y + h / 4, w / 2, h / 2);   // cuenta más el centro
        if (s > top) { top = s; best = { x: x / k, y: y / k, w: w / k, h: h / k }; }
      }
      return best;
    });
  }
  const frames = Array.from({ length: FOCUS }, (_, i) => el('div', { className: 'frame' }, el('b', { textContent: i + 1 })));
  const slots = Array.from({ length: FOCUS }, (_, i) => {
    const b = el('button', { type: 'button', title: 'Elegir este enfoque' }, el('canvas', { width: 720, height: 405 }), el('b', { textContent: i + 1 }));
    b.setAttribute('aria-label', `Enfoque ${i + 1}`);
    b.onkeydown = (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || !shot) return;
      e.preventDefault(); choose(i); shift(i, zones[i], d[0] * shot.w * .02, d[1] * shot.h * .02);
    };
    b.onclick = () => { choose(i); pane.classList.add('armed'); if (innerWidth <= 820) pane.scrollIntoView({ block: 'center' }); };
    return b;
  });
  $('f-list').append(...slots);
  function choose(i) { active = i; slots.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); frames.forEach((f, j) => f.classList.toggle('on', j === i)); }
  function drawZone(i) {
    const z = zones[i], cv = slots[i].firstChild, x = cv.getContext('2d'), k = Math.min(cv.width / z.w, cv.height / z.h), w = z.w * k, h = z.h * k;
    x.clearRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high';
    x.drawImage(shot.img, z.x, z.y, z.w, z.h, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
    Object.assign(frames[i].style, { left: `${z.x / shot.w * 100}%`, top: `${z.y / shot.h * 100}%`, width: `${z.w / shot.w * 100}%`, height: `${z.h / shot.h * 100}%` });
  }
  function shift(i, z, dx, dy) { zones[i] = { ...z, x: clamp(z.x + dx, 0, shot.w - z.w), y: clamp(z.y + dy, 0, shot.h - z.h) }; drawZone(i); }
  // Con un enfoque elegido («armed»), arrastrar dentro de su recuadro lo mueve; fuera, dibuja uno nuevo
  const inside = (e) => { const z = zones[active], [x, y] = at(e); return pane.classList.contains('armed') && x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h; };
  function focusOn() { zones = suggest(); zones.forEach((_, i) => drawZone(i)); pane.append(...frames); choose(0); pane.classList.remove('armed'); }
  const at = (e) => { const r = shot.img.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1) * shot.w, clamp((e.clientY - r.top) / r.height, 0, 1) * shot.h]; };
  pane.onpointerdown = (e) => {
    dragged = false;
    if (!shot || e.button || !e.isPrimary) return;
    const tag = frames.findIndex((f) => f.contains(e.target));
    if (tag >= 0) { choose(tag); pane.classList.add('armed'); }
    if (e.pointerType === 'touch' && !pane.classList.contains('armed')) return;
    drag = { from: at(e), x: e.clientX, y: e.clientY, before: zones[active], move: tag >= 0 || inside(e) };
  };
  pane.onpointermove = (e) => {
    if (!shot || !e.isPrimary) return;
    if (!drag) { if (e.pointerType !== 'touch') { aim(e); pane.classList.toggle('over', inside(e)); } return; }
    if (!dragged) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return; dragged = true; pane.setPointerCapture(e.pointerId); pane.classList.toggle('moving', drag.move); }
    const [x0, y0] = drag.from, [x1, y1] = at(e);
    if (drag.move) return shift(active, drag.before, x1 - x0, y1 - y0);
    zones[active] = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(1, Math.abs(x1 - x0)), h: Math.max(1, Math.abs(y1 - y0)) };
    drawZone(active);
  };
  pane.onpointerup = pane.onpointercancel = (e) => {
    if (!drag || !e.isPrimary) return;
    const { before, move } = drag, z = zones[active], small = Math.min(z.w, z.h) < Math.min(shot.w, shot.h) * .03;
    drag = null; pane.classList.remove('moving');
    if (!dragged || (move && e.type === 'pointerup')) return;
    if (small || e.type === 'pointercancel') { zones[active] = before; drawZone(active); return; }
    pane.classList.remove('armed'); choose((active + 1) % FOCUS);   // el siguiente recuadro va al siguiente hueco
  };
  pane.onkeydown = (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!shot || !(d || e.key === 'Enter' || e.key === ' ')) return;
    e.preventDefault();
    if (d) look(shot.x + d[0] * side() / 8, shot.y + d[1] * side() / 8); else if (!e.repeat) keep();
  };
  $('l-zoom').oninput = () => { if (shot) look(shot.x, shot.y); };
  $('l-save').onclick = async () => {
    const T = 400, B = 64, cv = el('canvas', { width: T * samples.length, height: T + B }), x = cv.getContext('2d');
    x.font = '600 26px "Instrument Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const [i, s] of samples.entries()) {
      const im = el('img', { src: s.src }); await im.decode();
      x.drawImage(im, i * T, 0, T, T); x.fillStyle = s.hex; x.fillRect(i * T, T, T, B);
      x.fillStyle = isLight(s.hex) ? '#000' : '#fff'; x.fillText(s.hex, i * T + T / 2, T + B / 2);
    }
    const url = URL.createObjectURL(await new Promise((ok) => cv.toBlob(ok, 'image/png')));
    el('a', { href: url, download: 'muestras.png' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  drawSamples();

  // Pone una imagen en BUiLD: ref es su ficha, o null si es del usuario. Devuelve false si falla y null si se ha pedido otra mientras cargaba
  let turn = 0, ownUrl = '';
  async function put(src, name, ref) {
    const t = ++turn, a = $('b-link'), img = el('img', { src, alt: name, draggable: false });
    const ok = await img.decode().then(() => img.naturalWidth > 0, () => false);   // se cambia cuando ya está cargada, sin parpadeo
    if (t !== turn) return null;
    if (!ok) return false;
    pane.replaceChildren(img); a.textContent = name;
    if (ref) { a.href = urlWith({ r: ref.id }); a.title = 'Abrir la ficha'; } else { a.removeAttribute('href'); a.title = ''; }
    a.onclick = ref && ((e) => { if (plain(e)) { e.preventDefault(); go({ r: ref.id }); } });
    $('b-pal').replaceChildren(...extract(img, 16).sort((a, b) => b.L - a.L).map(({ hex, light }) => chip(hex, light)));
    inspect(img); focusOn();
    $('b-hint').hidden = true; $('b-pick').hidden = false;
    if (ownUrl) URL.revokeObjectURL(ownUrl);
    ownUrl = ref ? '' : src;
    return true;
  }
  const putRef = (r) => put(r.images[0].src, [r.title || 'Sin título', r.author].filter(Boolean).join(' · '), r);
  $('b-random').onclick = async () => {
    $('b-random').setAttribute('aria-busy', 'true');
    const ok = await putRef(deal());
    if (ok === null) return;
    $('b-random').removeAttribute('aria-busy');
    if (!ok) { $('b-hint').hidden = false; $('b-hint').textContent = 'No se ha podido cargar la imagen. Vuelve a pulsar.'; }
  };

  /* Select BUiLD: una imagen propia, que no sale del navegador, o una de la biblioteca */
  const picker = $('picker'), MAX_OWN = 3000;
  const tell = (t) => { $('p-msg').textContent = t; };
  function drawPicker() {
    const words = norm($('p-q').value).split(/\s+/).filter(Boolean), c = $('p-channel').value;
    const some = refs.filter((r) => (!c || r.channel === c) && words.every((w) => r._text.includes(w)));
    $('p-wall').replaceChildren(...some.map((r) => {
      const b = el('button', { type: 'button', title: r.title || 'Sin título' }, el('img', { src: r.thumb, alt: r.title || 'Referencia sin título', loading: 'lazy', decoding: 'async', draggable: false }));
      b.onclick = async () => {
        if (target) { target.ref(r); b.classList.add('added'); tell(`${++added} ${added === 1 ? 'añadida' : 'añadidas'} al tablero`); return; }
        tell('Cargando…'); settle(await putRef(r));
      };
      return b;
    }));
    tell(some.length ? '' : 'Nada con esa búsqueda.');
  }
  let target = null, added = 0;   // target: el tablero que pide imágenes; sin él, son para BUiLD
  function openPicker(to = null) {
    target = to; added = 0;
    $('p-title').textContent = to ? 'Añadir al tablero' : 'Elige una imagen';
    $('p-own').textContent = to ? 'Añadir imágenes mías' : 'Usar una imagen mía';
    $('p-note').textContent = to ? 'También puedes arrastrarlas o pegarlas con Ctrl+V. No se suben a ningún sitio.' : 'También puedes arrastrarla o pegarla con Ctrl+V. No se sube a ningún sitio.';
    $('p-file').multiple = !!to;
    if ($('p-channel').length === 1) $('p-channel').append(...[...new Set(refs.map((r) => r.channel).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')).map((c) => el('option', { value: c, textContent: c })));
    drawPicker();
    if (!picker.open) picker.showModal();
  }
  function settle(ok) {
    if (ok === null) return;
    if (ok) { $('b-random').removeAttribute('aria-busy'); picker.close(); return; }
    if (!picker.open) openPicker();
    tell('No se ha podido abrir esa imagen. Prueba con otra en JPG, PNG o WebP.');
  }
  async function putOwn(file) {
    let url = URL.createObjectURL(file);
    const t = ++turn, img = el('img', { src: url });
    tell('Cargando…');
    const ok = await img.decode().then(() => img.naturalWidth > 0, () => false);
    const k = ok ? MAX_OWN / Math.max(img.naturalWidth, img.naturalHeight) : 1;
    if (k < 1) {   // las fotos muy grandes se reducen: algunos móviles no pueden leer sus píxeles
      const cv = el('canvas', { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) }), x = cv.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise((done) => cv.toBlob(done, 'image/webp', .95));
      if (blob) { URL.revokeObjectURL(url); url = URL.createObjectURL(blob); }
    }
    const done = t !== turn ? null : ok && await put(url, /^image\.\w+$/i.test(file.name) ? 'Imagen propia' : file.name, null);
    if (!done) URL.revokeObjectURL(url);
    settle(done);
  }
  $('b-select').onclick = () => openPicker();
  picker.addEventListener('close', () => { const t = target; target = null; t?.done(); });
  $('p-close').onclick = () => picker.close();
  $('p-q').oninput = $('p-channel').onchange = drawPicker;
  $('p-own').onclick = () => $('p-file').click();
  $('p-file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (!f.length) return; if (target) { target.files(f); picker.close(); } else putOwn(f[0]); };
  // Pegar y arrastrar valen en todo BUiLD, con el selector abierto o no
  const building = () => loaded && get('ver') === 'build' && !view.open;
  addEventListener('paste', (e) => { const f = e.clipboardData.files[0]; if (f && building()) { e.preventDefault(); putOwn(f); } });
  addEventListener('dragover', (e) => { if (building() && e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f && building()) { e.preventDefault(); putOwn(f); } });

  /* ---------- Zoom ---------- */
  // z: tamaño ajustado (w, h), escala (s) y posición (x, y) de la imagen dentro de la capa
  const layer = $('zoom'), zimg = layer.querySelector('img'), MAX_ZOOM = 10, STEP = 1.5;
  let z = null, touches = new Map(), moved = false, from = null;
  function place(smooth) {
    const W = layer.clientWidth, H = layer.clientHeight, w = z.w * z.s, h = z.h * z.s;
    z.x = w <= W ? (W - w) / 2 : clamp(z.x, W - w, 0);
    z.y = h <= H ? (H - h) / 2 : clamp(z.y, H - h, 0);
    layer.classList.toggle('smooth', !!smooth);
    zimg.style.transform = `translate(${z.x}px,${z.y}px) scale(${z.s})`;
    $('z-level').textContent = `${Math.round(z.s * 100)} %`;
    $('z-in').disabled = z.s >= MAX_ZOOM;
  }
  // Escala dejando fijo el punto (px, py) de la capa
  function zoomTo(s, px = layer.clientWidth / 2, py = layer.clientHeight / 2, smooth) {
    s = clamp(s, 1, MAX_ZOOM);
    z.x = px - (px - z.x) * s / z.s; z.y = py - (py - z.y) * s / z.s; z.s = s;
    place(smooth);
  }
  function openZoom(link, e, s) {
    const img = link.querySelector('img'), r = img.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && (e.clientX || e.clientY);
    const fx = inside ? (e.clientX - r.left) / r.width : .5, fy = inside ? (e.clientY - r.top) / r.height : .5;
    from = link; layer.hidden = false;
    const W = layer.clientWidth, H = layer.clientHeight, iw = +img.getAttribute('width'), ih = +img.getAttribute('height'), k = Math.min(W / iw, H / ih);
    zimg.src = img.src; zimg.alt = img.alt; $('z-full').href = link.href;
    z = { w: iw * k, h: ih * k, s: 1, x: 0, y: 0 };
    zimg.style.width = z.w + 'px'; zimg.style.height = z.h + 'px';
    place(); zimg.getBoundingClientRect();   // parte de la imagen entera para que se vea el acercamiento
    zoomTo(s, z.x + fx * z.w, z.y + fy * z.h, true);
    $('z-close').focus({ preventScroll: true });
  }
  function closeZoom() {
    if (!z) return;
    z = null; touches.clear(); layer.hidden = true; layer.classList.remove('drag');
    zimg.removeAttribute('src'); from?.focus({ preventScroll: true }); from = null;
  }
  $('v-stage').addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && plain(e)) { e.preventDefault(); openZoom(a, e, 2.5); } });
  // Con una sola imagen la rueda amplía directamente; con varias sirve para recorrerlas (Ctrl + rueda amplía)
  $('v-stage').addEventListener('wheel', (e) => {
    const a = e.target.closest('a');
    if (!a || !(e.ctrlKey || (current.images.length === 1 && innerWidth > 820))) return;
    e.preventDefault(); if (e.deltaY < 0) openZoom(a, e, STEP);
  }, { passive: false });
  layer.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.deltaY > 0 && z.s <= 1) return closeZoom();
    const px = e.deltaY * (e.deltaMode ? 33 : 1);
    zoomTo(z.s * Math.exp(-clamp(px, -150, 150) * .0025), e.clientX, e.clientY);
  }, { passive: false });
  const mid = () => { const p = [...touches.values()], [a, b = a] = p; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
  layer.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('.zoombar') || touches.size > 1) return;
    e.preventDefault(); layer.setPointerCapture(e.pointerId);
    if (!touches.size) moved = false; else moved = true;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); layer.classList.add('drag');
  });
  layer.addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId); if (!p) return;
    if (!moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 5) return;
    moved = true;
    const a = mid(); p.x = e.clientX; p.y = e.clientY; const b = mid();
    z.x += b.x - a.x; z.y += b.y - a.y;
    if (a.d && b.d) zoomTo(z.s * b.d / a.d, b.x, b.y); else place();
  });
  layer.addEventListener('pointerup', (e) => {
    if (!touches.delete(e.pointerId) || touches.size) return;
    layer.classList.remove('drag');
    if (!moved) closeZoom();   // un clic sin arrastrar vuelve a la imagen entera
  });
  layer.addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); if (!touches.size) layer.classList.remove('drag'); });
  $('z-in').onclick = () => zoomTo(z.s * STEP, undefined, undefined, true);
  $('z-out').onclick = () => z.s <= 1 ? closeZoom() : zoomTo(z.s / STEP, undefined, undefined, true);
  $('z-close').onclick = closeZoom;
  addEventListener('resize', closeZoom);
  function zoomKey(e) {
    const move = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (move) { z.x += move[0] * 120; z.y += move[1] * 120; place(true); }
    else if (e.key === '+') $('z-in').click(); else if (e.key === '-') $('z-out').click(); else return;
    e.preventDefault();
  }

  /* ---------- Controles ---------- */
  $('q').oninput = () => go({ q: $('q').value.trim(), ver: '' }, true);
  $('home').onclick = (e) => { if (plain(e)) { e.preventDefault(); history.pushState(null, '', location.pathname); render(); scrollTo(0, 0); } };
  $('clear').onclick = () => go({ q: '', canal: '', color: '', tags: '' });
  for (const b of document.querySelectorAll('[data-sort]')) b.onclick = () => {
    if (b.dataset.sort) { mix(); lastKey = null; }
    go({ orden: b.dataset.sort, ver: '' });
  };
  const mix = () => { shuffle = new Map(refs.map((r) => [r.id, Math.random()])); };

  // Añade a cada ficha lo que usan los filtros y las parecidas
  function ready(r) {
    r = { ...r, colors: r.colors || [], tags: r.tags || [] };
    r._colors = new Set(r.colors.slice(0, 6).map(colorName)); r._space = r.colors.map((c) => Paleta.space(oklab(...Paleta.rgbOf(c)))); r._tags = new Set(r.tags.map(norm)); r._text = norm([r.title, r.author, r.channel, r.notes, ...r.tags].join(' '));
    return r;
  }

  fetch('data/referencias.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => {
    refs = j.referencias.map(ready).sort((a, b) => b.date.localeCompare(a.date));
    mix(); indexTags(); loaded = true;
    const covers = new Map();
    for (const r of refs) if (r.channel && !covers.has(r.channel)) covers.set(r.channel, r.thumb);
    const names = [...covers.keys()].sort((a, b) => a.localeCompare(b, 'es'));
    if (names.length) $('channels').append(...['', ...names].map((c) => {
      const b = el('button', { type: 'button', textContent: c || 'Todo' }); b.dataset.c = c;
      const img = c ? covers.get(c) : refs[0].thumb;
      b.style.backgroundImage = `url("${encodeURI(img)}")`;
      b.onclick = () => go({ canal: get('canal') === c ? '' : c });
      return b;
    }));
    const used = new Set(refs.flatMap((r) => [...r._colors]));
    $('colors').append(...Object.entries(COLORS).filter(([n]) => used.has(n)).map(([n, hex]) => {
      const i = el('i'); i.style.background = hex;
      const label = n === 'marron' ? 'marrón' : n;
      const b = el('button', { type: 'button', title: label }, i); b.dataset.c = n; b.setAttribute('aria-label', `Color ${label}`);
      b.onclick = () => go({ color: get('color') === n ? '' : n });
      return b;
    }));
    render(); moreSeen.observe($('more'));
  }).catch((e) => { console.error(e); $('tools').hidden = $('clear').hidden = true; message(['No se han podido cargar las referencias', 'Recarga la página. En tu PC, ábrela con editor.bat, no con doble clic en el HTML.']); });
})();
