/* BOARD: lienzo infinito para juntar referencias. Todo se guarda en este navegador (IndexedDB). */
window.Board = (() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const GAP = 12, SIZE = 400, MIN = .02, MAX = 8, MAX_OWN = 2400, UNDO = 100;
  const stage = $('bd-stage'), world = $('bd-world'), frame = $('bd-sel');

  /* ---------- Guardado ---------- */
  // boards: { id, name, items, view, updated } · images: { id, blob, added }
  let dbp = null;
  const wait = (q) => new Promise((ok, ko) => { q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); });
  const db = () => dbp ||= (() => {
    const q = indexedDB.open('board', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('boards', { keyPath: 'id' }); q.result.createObjectStore('images', { keyPath: 'id' }); };
    return wait(q);
  })();
  const store = async (name, mode = 'readonly') => (await db()).transaction(name, mode).objectStore(name);
  const read = async (name, id) => wait((await store(name)).get(id));
  const all = async (name) => wait((await store(name)).getAll());
  const write = async (name, v) => wait((await store(name, 'readwrite')).put(v));
  const erase = async (name, id) => wait((await store(name, 'readwrite')).delete(id));
  const news = 'BroadcastChannel' in window ? new BroadcastChannel('board') : null;   // avisa a otras pestañas

  // items: { id, x, y, w, h, nw, nh, name, src, ref } de la biblioteca, o con img en vez de src si es propia. El orden es la profundidad
  let app = null, on = false, cur = null, items = [], view = { x: 0, y: 0, s: 1 }, sel = new Set(), hist = [], at = 0, timer = 0, booted = null;
  const nodes = new Map(), urls = new Map();

  let msgTimer;
  function say(t, keep) { $('bd-msg').textContent = t; clearTimeout(msgTimer); if (t && !keep) msgTimer = setTimeout(() => { $('bd-msg').textContent = ''; }, 4000); }
  const lost = (e) => { console.error(e); say(e?.name === 'QuotaExceededError' ? 'No queda espacio en el navegador: el último cambio no se ha guardado.' : 'Este navegador no deja guardar: usa Archivo › Guardar copia antes de salir.', true); };
  function touch() { clearTimeout(timer); timer = setTimeout(flush, 400); }
  async function flush() {
    if (!timer || !cur) return;
    clearTimeout(timer); timer = 0;
    Object.assign(cur, { items: clone(items), view: { ...view }, updated: Date.now() });
    try { await write('boards', { ...cur }); news?.postMessage(cur.id); } catch (e) { lost(e); }
  }
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  news?.addEventListener('message', async (e) => {
    if (!cur || e.data !== cur.id || timer || act) return;
    const b = await read('boards', cur.id).catch(() => null);
    if (b && !timer && !act) { const v = view; load(b); view = v; place(); }
  });

  const clone = (a) => a.map((i) => ({ ...i }));
  function commit() {
    hist.length = at + 1; hist.push(clone(items)); if (hist.length > UNDO) hist.shift();
    at = hist.length - 1; touch(); draw();
  }
  function travel(d) {
    if (act || !hist[at + d]) return;
    at += d; items = clone(hist[at]); sel = new Set([...sel].filter((id) => items.some((i) => i.id === id)));
    touch(); draw();
  }

  /* ---------- Tableros ---------- */
  function load(b) {
    act = null; cur = b; items = clone(b.items); view = { ...b.view }; sel.clear(); hist = [clone(items)]; at = 0;
    for (const n of nodes.values()) n.remove(); nodes.clear();
    for (const u of urls.values()) Promise.resolve(u).then((x) => x && URL.revokeObjectURL(x)); urls.clear();
    $('bd-name').value = b.name;
    try { localStorage.setItem('tablero', b.id); } catch { /* se abrirá el más reciente */ }
    draw(); place();
  }
  async function create(name, its = []) {
    await flush();
    const b = { id: uid(), name, items: its, view: { x: 0, y: 0, s: 1 }, updated: Date.now() };
    try { await write('boards', b); } catch (e) { lost(e); }
    load(b); fit();
    return b;
  }
  const boards = async () => (await all('boards').catch(() => [])).sort((a, b) => b.updated - a.updated);
  function freeName(base, list) { let n = base, i = 2; while (list.some((b) => b.name === n)) n = `${base} ${i++}`; return n; }
  async function boot() {
    const list = await boards();
    let last = ''; try { last = localStorage.getItem('tablero'); } catch { /* da igual */ }
    const b = list.find((x) => x.id === last) || list[0];
    if (b) load(b); else await create('Mi tablero');
    // Imágenes propias que ya no usa ningún tablero (con un día de margen por si hay otra pestaña abierta)
    const used = new Set(list.flatMap((x) => x.items.map((i) => i.img)));
    for (const m of await all('images').catch(() => [])) if (!used.has(m.id) && Date.now() - m.added > 864e5) erase('images', m.id).catch(() => {});
  }
  async function listBoards() {
    await flush();
    $('bd-list').replaceChildren(...(await boards()).map((b) => {
      const x = el('button', { type: 'button' }, b.name, el('small', { textContent: b.items.length }));
      x.setAttribute('aria-current', b.id === cur.id);
      x.onclick = async () => { closeMenus(); if (b.id !== cur.id) { await flush(); load(await read('boards', b.id)); } };
      return x;
    }));
  }
  $('bd-boards').ontoggle = () => { if ($('bd-boards').open) listBoards(); };
  $('bd-new').onclick = async () => { closeMenus(); await create(freeName('Tablero nuevo', await boards())); $('bd-name').focus(); $('bd-name').select(); };
  $('bd-name').oninput = () => { if (cur) { cur.name = $('bd-name').value.trim() || 'Sin nombre'; touch(); } };
  $('bd-name').onchange = () => { $('bd-name').value = cur.name; };
  $('bd-name').onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') $('bd-name').blur(); };
  let sure = 0;
  function calm() { clearTimeout(sure); sure = 0; $('bd-delete').textContent = 'Eliminar tablero'; }
  $('bd-delete').onclick = async () => {
    if (!sure) { $('bd-delete').textContent = 'Pulsa otra vez para eliminarlo'; sure = setTimeout(calm, 4000); return; }
    calm(); closeMenus(); clearTimeout(timer); timer = 0;
    const name = cur.name;
    try { await erase('boards', cur.id); } catch (e) { return lost(e); }
    const [next] = await boards();
    if (next) load(next); else await create('Mi tablero');
    say(`«${name}» eliminado`);
  };
  const menus = document.querySelectorAll('.bd-menu');
  function closeMenus() { for (const m of menus) m.open = false; calm(); }
  addEventListener('pointerdown', (e) => { for (const m of menus) if (m.open && !m.contains(e.target)) m.open = false; }, true);

  /* ---------- Dibujo ---------- */
  function url(i) {
    if (i.src) return i.src;
    if (!urls.has(i.img)) urls.set(i.img, read('images', i.img).then((m) => m ? URL.createObjectURL(m.blob) : '', () => ''));
    return urls.get(i.img);
  }
  function node(i) {
    const img = el('img', { alt: '', draggable: false }), n = el('div', { className: 'bd-it', tabIndex: 0 }, img);
    n.dataset.id = i.id; n.setAttribute('role', 'img'); n.setAttribute('aria-label', i.name || 'Imagen');
    img.onerror = () => n.classList.add('gone');
    Promise.resolve(url(i)).then((u) => { if (u) img.src = u; else n.classList.add('gone'); });
    n.onfocus = () => { if (n.matches(':focus-visible') && !act) { sel = new Set([i.id]); draw(); } };
    nodes.set(i.id, n); world.append(n);
    return n;
  }
  function draw() {
    const alive = new Set(items.map((i) => i.id));
    for (const [id, n] of nodes) if (!alive.has(id)) { n.remove(); nodes.delete(id); }
    items.forEach((i, z) => {
      const n = nodes.get(i.id) || node(i);
      Object.assign(n.style, { left: `${i.x}px`, top: `${i.y}px`, width: `${i.w}px`, height: `${i.h}px`, zIndex: z });
      n.classList.toggle('on', sel.has(i.id));
    });
    $('bd-empty').hidden = items.length > 0;
    $('bd-undo').disabled = !at; $('bd-redo').disabled = at >= hist.length - 1;
    $('bd-order').disabled = items.length < 2; $('bd-fit').disabled = $('bd-png').disabled = !items.length;
    const s = chosen();
    $('bd-acts').hidden = !s.length;
    $('bd-count').textContent = s.length === 1 ? '1 imagen' : `${s.length} imágenes`;
    $('bd-card').hidden = !(s.length === 1 && app?.refs.some((r) => r.id === s[0].ref));
    drawFrame();
  }
  function place() {
    world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
    world.style.setProperty('--px', `${1 / view.s}px`);
    $('bd-level').textContent = `${Math.round(view.s * 100)} %`;
    drawFrame();
  }
  const chosen = () => items.filter((i) => sel.has(i.id));
  function box(a) {
    const x = Math.min(...a.map((i) => i.x)), y = Math.min(...a.map((i) => i.y));
    return { x, y, w: Math.max(...a.map((i) => i.x + i.w)) - x, h: Math.max(...a.map((i) => i.y + i.h)) - y };
  }
  function drawFrame() {
    const s = chosen(); frame.hidden = !s.length;
    if (!s.length) return;
    const b = box(s);
    Object.assign(frame.style, { left: `${b.x * view.s + view.x}px`, top: `${b.y * view.s + view.y}px`, width: `${b.w * view.s}px`, height: `${b.h * view.s}px` });
  }
  const at2 = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const toWorld = ([x, y]) => [(x - view.x) / view.s, (y - view.y) / view.s];
  function zoom(s, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
    s = clamp(s, MIN, MAX); const k = s / view.s;
    view = { s, x: x - (x - view.x) * k, y: y - (y - view.y) * k }; place(); touch();
  }
  function fit(a = items) {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!a.length || !W) { view = { x: W / 2, y: H / 2, s: 1 }; return place(); }
    const b = box(a), s = clamp(Math.min((W - 60) / b.w, (H - 100) / b.h), MIN, a === items ? 1 : MAX);
    view = { s, x: W / 2 - (b.x + b.w / 2) * s, y: H / 2 - 20 - (b.y + b.h / 2) * s };   // abajo queda sitio para las barras
    place(); touch();
  }

  /* ---------- Añadir ---------- */
  // Hueco libre más cercano a un punto
  function spot(w, h, [cx, cy]) {
    const free = (x, y) => items.every((i) => x >= i.x + i.w + GAP || x + w + GAP <= i.x || y >= i.y + i.h + GAP || y + h + GAP <= i.y);
    for (let r = 0; r < 20000; r += 60) {
      const n = Math.max(1, Math.min(48, Math.round(r / 30)));
      for (let k = 0; k < n; k++) { const t = k / n * 2 * Math.PI, x = cx + r * Math.cos(t) - w / 2, y = cy + r * Math.sin(t) * .7 - h / 2; if (free(x, y)) return [x, y]; }
    }
    return [cx - w / 2, cy - h / 2];
  }
  const middle = () => toWorld([stage.clientWidth / 2, stage.clientHeight / 2]);
  function put(data, near) {
    const k = SIZE / Math.max(data.nw, data.nh), w = data.nw * k, h = data.nh * k, [x, y] = spot(w, h, near || middle());
    const i = { id: uid(), x, y, w, h, ...data }; items.push(i);
    return i.id;
  }
  function addRef(r) {
    sel = new Set(r.images.map((m) => put({ nw: m.w, nh: m.h, src: m.src, ref: r.id, name: r.title || 'Sin título' }))); commit();
  }
  async function keep(blob) {   // guarda una imagen propia y devuelve su id y tamaño
    const u = URL.createObjectURL(blob), img = el('img', { src: u });
    try {
      await img.decode();
      let nw = img.naturalWidth, nh = img.naturalHeight; const k = MAX_OWN / Math.max(nw, nh);
      if (!nw) throw new Error('sin tamaño');
      if (k < 1 && blob.type !== 'image/gif') {
        nw = Math.max(1, Math.round(nw * k)); nh = Math.max(1, Math.round(nh * k));
        const cv = el('canvas', { width: nw, height: nh }), x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, nw, nh);
        blob = await new Promise((ok) => cv.toBlob(ok, 'image/webp', .9)) || blob;
      }
      const id = uid();
      try { await write('images', { id, blob, added: Date.now() }); } catch (e) { lost(e); urls.set(id, URL.createObjectURL(blob)); }   // al menos se ve hasta cerrar
      return { img: id, nw, nh };
    } finally { URL.revokeObjectURL(u); }
  }
  async function addFiles(files, near) {
    const imgs = files.filter((f) => f.type.startsWith('image/')), ids = [], bad = [], board = cur;
    if (!imgs.length) return say('Eso no es una imagen.');
    navigator.storage?.persist?.().catch(() => {});   // pide al navegador que no borre los tableros por falta de espacio
    say('Añadiendo…', true);
    for (const f of imgs) {
      try {
        const d = await keep(f);
        if (cur !== board) return say('');
        ids.push(put({ ...d, name: /^image\.\w+$/i.test(f.name || '') ? 'Imagen propia' : f.name || 'Imagen propia' }, near));
      } catch { bad.push(f.name); }
    }
    if (ids.length) { sel = new Set(ids); commit(); if (!near) reveal(ids); }
    say(bad.length ? `No se han podido abrir: ${bad.join(', ')}` : '');
  }
  // Si lo recién añadido no cabe en pantalla, se encuadra todo
  function reveal(ids) {
    const b = box(items.filter((i) => ids.includes(i.id))), [x0, y0] = toWorld([0, 0]), [x1, y1] = toWorld([stage.clientWidth, stage.clientHeight]);
    if (b.x < x0 || b.y < y0 || b.x + b.w > x1 || b.y + b.h > y1) fit();
  }
  const openPicker = () => {
    const before = items.length;
    app.pick({ ref: addRef, files: (f) => addFiles(f), done: () => { if (items.length !== before) fit(); } });
  };
  $('bd-add').onclick = $('bd-add2').onclick = openPicker;

  /* ---------- Acciones ---------- */
  function dup() {
    const s = chosen(); if (!s.length) return;
    const b = box(s), copies = s.map((i) => ({ ...i, id: uid(), x: i.x + Math.min(40, b.w / 4), y: i.y + Math.min(40, b.h / 4) }));
    items.push(...copies); sel = new Set(copies.map((i) => i.id)); commit();
  }
  function drop() { if (!sel.size) return; items = items.filter((i) => !sel.has(i.id)); sel.clear(); commit(); }
  function depth(front) { const s = chosen(), rest = items.filter((i) => !sel.has(i.id)); if (!s.length) return; items = front ? [...rest, ...s] : [...s, ...rest]; commit(); }
  // Filas de la misma altura, todas igual de anchas; lo seleccionado o, si no hay varias, todo
  function order() {
    const some = sel.size > 1, a = some ? chosen() : items; if (a.length < 2) return;
    const b = box(a), H = a.map((i) => i.h).sort((p, q) => p - q)[a.length >> 1], ratio = (i) => i.w / i.h;
    const W = Math.max(Math.sqrt(a.reduce((s, i) => s + H * H * ratio(i), 0) * 1.6), H * Math.max(...a.map(ratio)));
    const rows = [[]]; let len = 0;
    for (const i of a) { const w = H * ratio(i); if (len && len + w / 2 > W) { rows.push([]); len = 0; } rows.at(-1).push(i); len += w + GAP; }
    let y = 0;
    rows.forEach((row, n) => {
      const full = (W - GAP * (row.length - 1)) / row.reduce((s, i) => s + ratio(i), 0), h = n === rows.length - 1 && n ? Math.min(H, full) : full; let x = 0;
      for (const i of row) { const w = h * ratio(i); Object.assign(i, { x, y, w, h }); x += w + GAP; }
      y += h + GAP;
    });
    const c = box(a), dx = b.x + b.w / 2 - c.w / 2, dy = b.y + b.h / 2 - c.h / 2;
    for (const i of a) { i.x += dx; i.y += dy; }
    commit(); if (!some) fit();
  }
  $('bd-order').onclick = order; $('bd-fit').onclick = () => fit();
  $('bd-undo').onclick = () => travel(-1); $('bd-redo').onclick = () => travel(1);
  $('bd-in').onclick = () => zoom(view.s * 1.3); $('bd-out').onclick = () => zoom(view.s / 1.3);
  $('bd-dup').onclick = dup; $('bd-del').onclick = drop;
  $('bd-front').onclick = () => depth(true); $('bd-back').onclick = () => depth(false);
  $('bd-card').onclick = () => app.open(chosen()[0].ref);

  /* ---------- Ratón, dedo y teclado ---------- */
  // act: lo que se está haciendo. pan mueve el lienzo; move y size, la selección; area, recuadro de selección; pinch, dos dedos
  let act = null, space = false;
  const fingers = new Map(), rub = $('bd-area');
  const undoAct = () => { if (act?.before) { items = act.before; draw(); } rub.hidden = true; act = null; };
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.bd-over') || e.button > 1) return;
    e.preventDefault(); document.activeElement?.blur?.(); stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, at2(e));
    if (fingers.size === 2) { undoAct(); act = { type: 'pinch', ...pinch() }; return; }
    if (fingers.size > 2) return;
    const p = at2(e), id = e.target.closest('.bd-it')?.dataset.id, add = e.shiftKey || e.ctrlKey || e.metaKey, corner = e.target.dataset.h;
    const base = { p, moved: false };
    if (e.button === 1 || space) act = { ...base, type: 'pan', from: { ...view } };
    else if (corner) {
      const b = box(chosen()), [l, t] = [corner.includes('w'), corner.includes('n')];
      act = { ...base, type: 'size', before: clone(items), fix: [l ? b.x + b.w : b.x, t ? b.y + b.h : b.y], diag: [l ? -b.w : b.w, t ? -b.h : b.h], small: Math.min(...chosen().map((i) => Math.min(i.w, i.h))) };
    } else if (id) {
      const had = sel.has(id);
      if (add) { had ? sel.delete(id) : sel.add(id); } else if (!had) sel = new Set([id]);
      act = { ...base, type: 'move', before: clone(items), only: had && !add ? id : null }; draw();
    } else if (add) act = { ...base, type: 'area', keep: new Set(sel) };
    else act = { ...base, type: 'pan', from: { ...view }, clear: true };
    stage.classList.toggle('panning', act.type === 'pan');
  });
  const pinch = () => { const [a, b] = [...fingers.values()]; return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
  stage.addEventListener('pointermove', (e) => {
    if (!act || !fingers.has(e.pointerId)) return;
    const q = at2(e); fingers.set(e.pointerId, q);
    if (act.type === 'pinch') {
      if (fingers.size < 2) return;
      const n = pinch(); view.x += n.mid[0] - act.mid[0]; view.y += n.mid[1] - act.mid[1]; zoom(view.s * n.d / act.d, ...n.mid); Object.assign(act, n); return;
    }
    const dx = q[0] - act.p[0], dy = q[1] - act.p[1];
    if (!act.moved && Math.hypot(dx, dy) < 4) return;
    act.moved = true;
    if (act.type === 'pan') { view = { ...act.from, x: act.from.x + dx, y: act.from.y + dy }; place(); return; }
    if (act.type === 'area') {
      const [x0, y0] = toWorld([Math.min(q[0], act.p[0]), Math.min(q[1], act.p[1])]), [x1, y1] = toWorld([Math.max(q[0], act.p[0]), Math.max(q[1], act.p[1])]);
      sel = new Set([...act.keep, ...items.filter((i) => i.x < x1 && i.x + i.w > x0 && i.y < y1 && i.y + i.h > y0).map((i) => i.id)]);
      rub.hidden = false; Object.assign(rub.style, { left: `${Math.min(q[0], act.p[0])}px`, top: `${Math.min(q[1], act.p[1])}px`, width: `${Math.abs(dx)}px`, height: `${Math.abs(dy)}px` });
      return draw();
    }
    let change;
    if (act.type === 'move') change = (o) => ({ x: o.x + dx / view.s, y: o.y + dy / view.s });
    else {   // crece desde la esquina contraria sin deformar
      const [fx, fy] = act.fix, [gx, gy] = act.diag, w = toWorld(q), k = clamp(((w[0] - fx) * gx + (w[1] - fy) * gy) / (gx * gx + gy * gy), 16 / act.small, 100);
      change = (o) => ({ x: fx + (o.x - fx) * k, y: fy + (o.y - fy) * k, w: o.w * k, h: o.h * k });
    }
    items = act.before.map((o) => sel.has(o.id) ? { ...o, ...change(o) } : o); draw();
  });
  function up(e) {
    if (!fingers.delete(e.pointerId) || !act) return;
    stage.classList.remove('panning');
    if (act.type === 'pinch') { if (!fingers.size) act = null; return; }
    if (e.type === 'pointercancel') return undoAct();
    const a = act; act = null; rub.hidden = true;
    if (a.type === 'pan') { if (a.moved) touch(); else if (a.clear) { sel.clear(); draw(); } return; }
    if (a.type === 'area') { if (!a.moved && !a.keep.size) sel.clear(); return draw(); }
    if (a.moved) commit(); else if (a.only) { sel = new Set([a.only]); draw(); }
  }
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', (e) => {
    const id = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.closest('.bd-it'))?.closest('.bd-it').dataset.id;
    if (!e.target.closest('.bd-over')) fit(id ? items.filter((i) => i.id === id) : items);
  });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault(); if (act && act.type !== 'pan') return;
    const d = clamp(e.deltaY * (e.deltaMode ? 33 : 1), -150, 150);
    zoom(view.s * Math.exp(-d * (e.ctrlKey ? .01 : .0018)), ...at2(e));
    if (act) Object.assign(act, { from: { ...view }, p: at2(e) });
  }, { passive: false });

  const busy = () => !on || !cur || document.querySelector('dialog[open]');
  addEventListener('keydown', (e) => {
    if (busy() || e.target.closest?.('input,textarea,select')) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), step = (e.shiftKey ? 50 : 10) / view.s;
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (k === ' ') { if (e.target.closest('button,summary')) return; space = true; stage.classList.add('hand'); }
    else if (ctrl && k === 'z') travel(e.shiftKey ? 1 : -1);
    else if (ctrl && k === 'y') travel(1);
    else if (ctrl && k === 'd') dup();
    else if (ctrl && k === 'a') { sel = new Set(items.map((i) => i.id)); draw(); }
    else if (ctrl || e.altKey) return;
    else if (k === 'delete' || k === 'backspace') { if (!act) drop(); }
    else if (k === 'escape') { if (act) undoAct(); else if ([...menus].some((m) => m.open)) closeMenus(); else { sel.clear(); draw(); } }
    else if (arrow && sel.size && !act) { for (const i of chosen()) { i.x += arrow[0] * step; i.y += arrow[1] * step; } commit(); }
    else if (k === 'f') fit(sel.size ? chosen() : items);
    else if (k === '+') zoom(view.s * 1.3); else if (k === '-') zoom(view.s / 1.3);
    else return;
    e.preventDefault();
  });
  const letGo = () => { space = false; stage.classList.remove('hand'); };
  addEventListener('keyup', (e) => { if (e.key === ' ') letGo(); }); addEventListener('blur', letGo);

  const ready = () => on && cur && !$('view').open;
  addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length && ready()) { e.preventDefault(); addFiles(f); } });
  addEventListener('dragover', (e) => { if (on) e.preventDefault(); });
  addEventListener('drop', (e) => {
    if (!on) return;
    e.preventDefault(); if (!ready()) return;
    const f = [...e.dataTransfer.files];
    f.length ? addFiles(f, $('picker').open ? null : toWorld(at2(e))) : say('Esa web no deja arrastrar la imagen. Usa «Copiar imagen» y pégala aquí con Ctrl+V.');
  });

  /* ---------- Archivo ---------- */
  function save(blob, ext) {
    const u = URL.createObjectURL(blob);
    el('a', { href: u, download: `${cur.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'tablero'}.${ext}` }).click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
  }
  $('bd-png').onclick = async () => {
    closeMenus(); if (!items.length) return;
    say('Preparando la imagen…', true);
    const b = box(items), pad = 24, detail = Math.max(...items.map((i) => i.nw / i.w));   // sin perder detalle, dentro de lo que admite un navegador
    const W = b.w + pad * 2, H = b.h + pad * 2, k = Math.min(detail, 8000 / Math.max(W, H), Math.sqrt(4e7 / (W * H)));
    const cv = el('canvas', { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) }), x = cv.getContext('2d');
    x.fillStyle = getComputedStyle(stage).backgroundColor; x.fillRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high';
    let gone = 0;
    for (const i of clone(items)) {
      const img = el('img', { src: await url(i) });
      try { await img.decode(); x.drawImage(img, (i.x - b.x + pad) * k, (i.y - b.y + pad) * k, i.w * k, i.h * k); } catch { gone++; }
    }
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    if (!blob) return say('No se ha podido crear la imagen.');
    save(blob, 'png'); say(gone ? `Exportado, pero faltan ${gone} que no se han podido cargar.` : 'Imagen descargada');
  };
  const dataUrl = (blob) => new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ko(f.error); f.readAsDataURL(blob); });
  $('bd-save').onclick = async () => {
    closeMenus();
    const images = {};
    for (const id of new Set(items.map((i) => i.img).filter(Boolean))) {
      try { images[id] = await dataUrl(await (await fetch(await url({ img: id }))).blob()); } catch { /* ya no está */ }
    }
    save(new Blob([JSON.stringify({ type: 'webreferences-board', version: 1, name: cur.name, items, images })], { type: 'application/json' }), 'board.json'); say('Copia descargada');
  };
  $('bd-open').onclick = () => { closeMenus(); $('bd-file').click(); };
  $('bd-file').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    say('Abriendo…', true);
    try {
      const j = JSON.parse(await f.text());
      if (j.type !== 'webreferences-board' || !Array.isArray(j.items)) throw new Error('formato');
      const ids = new Map(), its = []; let lostN = 0;
      for (const i of j.items) {   // el archivo puede venir de otra persona: solo se aceptan medidas y rutas válidas
        if (![i.x, i.y].every(Number.isFinite) || ![i.w, i.h, i.nw, i.nh].every((n) => Number.isFinite(n) && n > 0)) { lostN++; continue; }
        const o = { id: uid(), x: i.x, y: i.y, w: i.w, h: i.h, nw: i.nw, nh: i.nh, name: String(i.name || '').slice(0, 200) };
        if (typeof i.src === 'string' && /^imagenes\/[a-z0-9-]+\/[a-z0-9-]+\.(webp|jpg|png|gif)$/.test(i.src)) its.push({ ...o, src: i.src, ref: String(i.ref || '') });
        else {
          const d = Object.hasOwn(j.images || {}, i.img) ? j.images[i.img] : '';
          try { if (!ids.has(i.img)) { if (!/^data:image\//.test(d)) throw 0; ids.set(i.img, (await keep(await (await fetch(d)).blob())).img); } its.push({ ...o, img: ids.get(i.img) }); } catch { lostN++; }
        }
      }
      await create(freeName(String(j.name || 'Tablero').slice(0, 80), await boards()), its);
      say(lostN ? `Abierto, pero faltan ${lostN} imágenes.` : 'Tablero abierto');
    } catch { say('Ese archivo no es una copia de un tablero.'); }
  };

  /* ---------- Entrada desde la web ---------- */
  function show(v, a) {
    app = a;
    if (v === on) return;
    on = v; document.body.classList.toggle('boarding', v); $('board').hidden = !v;
    if (!v) { closeMenus(); undoAct(); fingers.clear(); flush(); return; }
    booted ||= boot().catch(lost);
    booted.then(() => { if (cur) { draw(); if (!items.length) fit(); } });
  }
  return { show };
})();
