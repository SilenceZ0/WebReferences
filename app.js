/* Muro y ficha. Todo el estado (canal, búsqueda, color, orden, ficha abierta) vive en la URL. */
(() => {
  const $ = (id) => document.getElementById(id);
  const COLORS = { rojo: '#c93a34', naranja: '#e0822f', amarillo: '#e6c53c', verde: '#4f9a4c', turquesa: '#3fb0a8', azul: '#3c6fc0', violeta: '#7d55b8', rosa: '#dd7fa8', marron: '#7a5236', negro: '#141414', gris: '#858585', blanco: '#f2f2f2' };
  const PAGE = 120;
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
  function go(changes, replace) { history[replace ? 'replaceState' : 'pushState'](null, '', urlWith(changes)); render(); }
  addEventListener('popstate', () => render());
  const plain = (e) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.button);

  /* ---------- Muro ---------- */
  let lastKey = null;
  function render() {
    if (!loaded) return;
    const canal = get('canal'), q = get('q'), color = get('color'), orden = get('orden'), build = get('ver') === 'build';
    if ($('q').value.trim() !== q) $('q').value = q;
    const key = [canal, q, color, orden, build].join('\n');
    if (key !== lastKey) {
      lastKey = key;
      const words = norm(q).split(/\s+/).filter(Boolean);
      shown = refs.filter((r) => (!canal || r.channel === canal) && (!color || r._colors.has(color)) && words.every((w) => r._text.includes(w)));
      if (orden === 'azar') shown.sort((a, b) => shuffle.get(a.id) - shuffle.get(b.id));
      for (const b of $('channels').children) b.setAttribute('aria-pressed', b.dataset.c === canal);
      for (const b of $('colors').children) b.setAttribute('aria-pressed', b.dataset.c === color);
      for (const b of document.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', !build && b.dataset.sort === orden);
      $('tab-build').setAttribute('aria-pressed', build);
      $('build').hidden = $('b-btns').hidden = !build;
      if (!build && $('picker').open) $('picker').close();
      for (const id of ['channels', 'colors', 'count', 'wall', 'more']) $(id).hidden = build;
      $('count').textContent = shown.length === 1 ? '1 referencia' : `${shown.length} referencias`;
      $('wall').textContent = ''; drawn = 0; draw();
      const none = !shown.length && !(build && refs.length);
      $('empty').hidden = !none; $('tools').hidden = !refs.length; $('clear').hidden = !refs.length;
      if (none) message(refs.length ? ['Nada con esos filtros', 'Prueba con otra palabra, otro color u otro canal.'] : ['El muro está vacío', 'Las referencias aparecerán aquí en cuanto se publique la primera.']);
    }
    renderView(refs.find((r) => r.id === get('r')));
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
  function draw() { $('wall').append(...shown.slice(drawn, drawn + PAGE).map((r) => tile(r, true))); drawn = Math.min(drawn + PAGE, shown.length); }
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
      $('v-tags').querySelector('div').replaceChildren(...r.tags.map((t) => { const b = el('button', { type: 'button', textContent: t }); b.onclick = () => go({ r: '', ver: '', q: t, canal: '', color: '' }); return b; }));
      const rel = refs.filter((x) => x !== r && x.channel && x.channel === r.channel).slice(0, 9);
      $('v-rel').hidden = !rel.length;
      $('v-rel').querySelector('h3').textContent = `Más de ${r.channel}`;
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
  $('tab-build').onclick = () => go({ ver: 'build', q: '', canal: '', color: '', orden: '' });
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
  // OKLab: distancias parecidas a las que percibe el ojo
  function oklab(r, g, b) {
    [r, g, b] = [r, g, b].map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // Agrupa los colores (k-means) y de cada grupo toma el color real más cercano al centro. De claro a oscuro.
  function extract(img, n) {
    const k = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const x = el('canvas', { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    let pts = [];
    for (const shift of [3, 1, 0]) {   // más detalle solo si la imagen tiene muy pocos colores
      const bins = new Map();
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        const key = (d[i] >> shift) << 16 | (d[i + 1] >> shift) << 8 | d[i + 2] >> shift, b = bins.get(key) || [0, 0, 0, 0];
        b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; bins.set(key, b);
      }
      pts = [...bins.values()].map((b) => { const rgb = b.slice(0, 3).map((v) => Math.round(v / b[3])); return { rgb, lab: oklab(...rgb), n: b[3], near: Infinity }; });
      if (pts.length >= n * 2) break;
    }
    if (!pts.length) return [];
    // Semillas: colores abundantes y a la vez distintos de los ya elegidos, para no perder los acentos
    const seeds = [pts.reduce((a, b) => b.n > a.n ? b : a).lab];
    while (seeds.length < Math.min(n, pts.length)) {
      let best = null, top = -1;
      for (const p of pts) { p.near = Math.min(p.near, dist(p.lab, seeds.at(-1))); const s = p.near * Math.sqrt(p.n); if (s > top) { top = s; best = p; } }
      seeds.push(best.lab);
    }
    let groups;
    for (let turn = 0; turn < 10; turn++) {
      groups = seeds.map(() => []);
      for (const p of pts) { let g = 0, m = Infinity; seeds.forEach((c, i) => { const v = dist(p.lab, c); if (v < m) { m = v; g = i; } }); groups[g].push(p); }
      groups.forEach((g, i) => { const t = g.reduce((s, p) => s + p.n, 0); if (t) seeds[i] = [0, 1, 2].map((c) => g.reduce((s, p) => s + p.lab[c] * p.n, 0) / t); });
    }
    return groups.map((g, i) => g.length && g.reduce((a, b) => dist(b.lab, seeds[i]) < dist(a.lab, seeds[i]) ? b : a)).filter(Boolean)
      .sort((a, b) => b.lab[0] - a.lab[0]).map((p) => ({ hex: '#' + p.rgb.map((v) => v.toString(16).padStart(2, '0')).join(''), light: p.lab[0] > .62 }));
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
  const isLight = (hex) => oklab(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))[0] > .62;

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
    $('b-pal').replaceChildren(...extract(img, 16).map(({ hex, light }) => chip(hex, light)));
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
      b.onclick = async () => { tell('Cargando…'); settle(await putRef(r)); };
      return b;
    }));
    tell(some.length ? '' : 'Nada con esa búsqueda.');
  }
  function openPicker() {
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
  $('b-select').onclick = openPicker;
  $('p-close').onclick = () => picker.close();
  $('p-q').oninput = $('p-channel').onchange = drawPicker;
  $('p-own').onclick = () => $('p-file').click();
  $('p-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) putOwn(f); };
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
  $('clear').onclick = () => go({ q: '', canal: '', color: '' });
  for (const b of document.querySelectorAll('[data-sort]')) b.onclick = () => {
    if (b.dataset.sort) { mix(); lastKey = null; }
    go({ orden: b.dataset.sort, ver: '' });
  };
  const mix = () => { shuffle = new Map(refs.map((r) => [r.id, Math.random()])); };

  fetch('data/referencias.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => {
    refs = j.referencias.map((r) => ({ ...r, colors: r.colors || [], tags: r.tags || [] })).sort((a, b) => b.date.localeCompare(a.date));
    for (const r of refs) { r._colors = new Set(r.colors.map(colorName)); r._text = norm([r.title, r.author, r.channel, r.notes, ...r.tags].join(' ')); }
    mix(); loaded = true;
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
