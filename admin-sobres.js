/* Editor de C0LLECTIONs: crea, edita, ordena y borra sobres en local a través de serve.py. */
(() => {
  const $ = (id) => document.getElementById(id);
  const { el, slug, uid, api, b64, canvas, encode, titleOf, numbered, weight } = Editor;
  const MAX = 2048, THUMB = 1000, LIMIT = 140e6;   // serve.py admite 200 MB por envío y en base64 todo ocupa un tercio más
  let packs = [], cats = [], pack = null, dirty = false, busy = false, photo = null, dragged = null;

  const say = (t) => { $('status').textContent = t; };
  const touch = () => { dirty = true; };
  const checkPublish = Editor.publisher({ say, unsaved: () => dirty ? 1 : 0 });
  function lock(v) { busy = v; for (const id of ['save', 'pick', 'pick-folder', 'new', 'new-folder', 'close', 'remove', 'apply']) $(id).disabled = v; $('refs').inert = $('packs').inert = v; }
  const button = (text, onclick, cls = 'btn', label = '') => { const b = el('button', { type: 'button', className: cls, textContent: text, onclick }); if (label) { b.title = label; b.setAttribute('aria-label', label); } return b; };
  const loadImg = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('no se pudo leer una imagen')); i.src = src; });

  /* ---------- Estante ---------- */
  async function load() {
    try { const r = await fetch('sobres/sobres.json', { cache: 'no-store' }); if (!r.ok) throw 0; ({ sobres: packs, categorias: cats } = await r.json()); }
    catch { return say('No se pudieron leer los sobres. Abre el editor con editor.bat.'); }
    shelf(); checkPublish();
  }
  function shelf() {
    const card = (p, i, mine) => {
      const env = button('', () => edit(p), 'env', `Editar ${p.nombre}`), pickCat = options(el('select', { onchange: () => recategorize(p, pickCat.value) }), p.categoria);
      env.append(el('img', { src: p.sobre, alt: '' })); pickCat.setAttribute('aria-label', `Categoría de ${p.nombre}`);
      return el('article', {}, env,
        el('strong', { textContent: p.nombre }), el('small', { textContent: `${p.referencias.length} ${p.referencias.length === 1 ? 'imagen' : 'imágenes'}` }), pickCat,
        el('div', { className: 'row' }, Object.assign(button('←', () => swap(p, mine[i - 1]), 'btn', `Mover ${p.nombre} antes`), { disabled: !i }), button('Editar', () => edit(p)), Object.assign(button('→', () => swap(p, mine[i + 1]), 'btn', `Mover ${p.nombre} después`), { disabled: i === mine.length - 1 })));
    };
    $('packs').replaceChildren(...cats.flatMap((c) => {
      const mine = packs.filter((p) => p.categoria === c.id);
      return [el('h2', { textContent: c.nombre }), ...mine.length ? mine.map((p, i) => card(p, i, mine)) : [el('p', { textContent: 'Aún no hay sobres en esta categoría.' })]];
    }));
  }
  function options(select, value) {
    if (!value) select.append(el('option', { value: '', textContent: 'Elige una' }));
    select.append(...cats.map((c) => el('option', { value: c.id, textContent: c.nombre }))); select.value = value || '';
    return select;
  }
  async function send(path, body, done) {
    lock(true);
    try { await api(path, body); say(done); } catch (e) { say(e.message); }
    lock(false); await load();
  }
  const recategorize = (p, categoria) => send('/__sobre-category', { id: p.id, categoria }, `«${p.nombre}» movido a ${cats.find((c) => c.id === categoria).nombre}. Guardado en tu PC.`);
  // El orden es de cada categoría: se intercambia con el sobre vecino de la misma
  const swap = (p, q) => send('/__sobre-order', { ids: packs.map((r) => (r === p ? q : r === q ? p : r).id) }, 'Orden guardado en tu PC.');

  /* ---------- Sobre abierto ---------- */
  function open(p) {
    pack = p; dirty = false; photo = null;
    for (const id of ['edit', 'close', 'save']) $(id).hidden = !p;
    for (const id of ['shelf', 'new', 'new-folder']) $(id).hidden = !!p;
    if (!p) return shelf();
    for (const k of ['nombre', 'detalle', 'texto']) $(k).value = p[k];
    $('categoria').replaceChildren(); options($('categoria'), p.categoria);
    $('remove').hidden = p.isNew; for (const k of ['title', 'author', 'source', 'notes']) $(`all-${k}`).value = '';
    scopes('empty');
    scrollTo(0, 0); say(''); draw();
  }
  function edit(p) {
    const refs = p.referencias.map((r) => ({ ...r, url: r.images[0].src, mini: r.thumb }));
    open({ ...p, isNew: false, refs, cover: refs.find((r) => r.url === p.portada?.src) || refs[0], crop: { x: .5, y: .5, zoom: 1, ...p.portada } });
  }
  const create = (nombre) => { open({ id: '', isNew: true, nombre, categoria: '', detalle: '', texto: '', refs: [], cover: null, crop: { x: .5, y: .5, zoom: 1 } }); $('nombre').focus(); };
  $('new').onclick = () => create('');
  $('close').onclick = () => { if (!dirty || confirm('¿Cerrar sin guardar los cambios de este sobre?')) { say(''); open(null); } };
  for (const k of ['nombre', 'categoria', 'detalle', 'texto']) $(k).oninput = () => { pack[k] = $(k).value; touch(); };

  const FIELDS = [['title', 'Título'], ['author', 'Autor'], ['source', 'Enlace a la fuente', 'https://'], ['notes', 'Notas']];
  function draw() {
    const refs = pack.refs, fresh = newBytes();
    $('refs-title').textContent = refs.length ? `Imágenes (${refs.length})${fresh ? ` · ${weight(fresh)} nuevos` : ''}` : ''; $('all').hidden = !refs.length;
    $('refs').replaceChildren(...refs.map((r, i) => {
      const img = el('img', { src: r.mini, alt: '', loading: 'lazy', draggable: true, title: 'Arrastra para cambiar el orden' });
      img.ondragstart = (e) => { dragged = r; e.dataTransfer.effectAllowed = 'move'; }; img.ondragend = () => { dragged = null; };
      const shift = (d) => { refs.splice(i, 1); refs.splice(i + d, 0, r); touch(); draw(); $('refs').children[i + d].querySelector('.row button:not(:disabled)').focus(); };
      const big = el('input', { type: 'checkbox', checked: !!r.grande }); big.onchange = () => { big.checked ? r.grande = true : delete r.grande; touch(); };
      const isCover = r === pack.cover, cover = button(isCover ? 'Portada' : 'Usar de portada', () => { pack.cover = r; pack.crop = { x: .5, y: .5, zoom: 1 }; touch(); draw(); });
      cover.setAttribute('aria-pressed', isCover);
      const card = el('article', {}, img,
        el('div', { className: 'row' }, Object.assign(button('←', () => shift(-1), 'btn', 'Mover antes'), { disabled: !i }), Object.assign(button('→', () => shift(1), 'btn', 'Mover después'), { disabled: i === refs.length - 1 }), cover,
          button('✕', () => { refs.splice(i, 1); if (isCover) { pack.cover = refs[0] || null; pack.crop = { x: .5, y: .5, zoom: 1 }; } touch(); draw(); }, 'btn del', 'Quitar imagen')),
        el('div', { className: 'f' }, ...FIELDS.map(([k, label, hint]) => {
          const f = el('input', { value: r[k] || '', placeholder: hint || '' }), mark = () => f.classList.toggle('miss', k !== 'notes' && !f.value.trim());
          f.oninput = () => { r[k] = f.value; mark(); touch(); }; mark();
          return el('label', { className: 'wide' }, label, f);
        }), el('label', { className: 'wide check' }, big, ' A todo el ancho')));
      card.ondrop = (e) => { if (!dragged || dragged === r) return; e.preventDefault(); refs.splice(refs.indexOf(dragged), 1); refs.splice(i, 0, dragged); dragged = null; touch(); draw(); };
      return card;
    }));
    drawCover();
  }
  $('apply').onclick = () => {
    const scope = $('all-scope').value, some = pack.refs.filter((r) => scope === 'empty' || scope === 'all' || r.folder === scope.slice(2));
    let n = 0;
    for (const k of ['title', 'author', 'source', 'notes']) {
      const v = $(`all-${k}`).value.trim(), to = v ? some.filter((r) => scope !== 'empty' || !r[k]?.trim()) : [];
      to.forEach((r, i) => { r[k] = k === 'title' && $('all-number').checked ? numbered(v, i, to.length) : v; });
      if (to.length) { n = Math.max(n, to.length); touch(); }
    }
    draw(); say(n ? `Cambiado en ${n} ${n === 1 ? 'imagen' : 'imágenes'}. Sin guardar` : 'No había nada que cambiar.');
  };
  // A quién se aplica: las que tienen el dato vacío, todas o solo las de una carpeta recién añadida
  function scopes(value) {
    const names = [...new Set(pack.refs.map((r) => r.folder).filter(Boolean))];
    $('all-scope').replaceChildren(...[['empty', 'Las que no lo tienen'], ['all', 'Todas'], ...names.map((n) => [`f:${n}`, `Las de la carpeta «${n}»`])].map(([v, textContent]) => el('option', { value: v, textContent })));
    $('all-scope').value = value;
  }
  const newBytes = () => pack.refs.reduce((n, r) => n + (r.full ? r.full.blob.size + r.thumbFile.blob.size : 0), 0);

  /* ---------- Portada ---------- */
  async function drawCover() {
    const c = pack.cover, box = $('env');
    $('zoom-box').hidden = !c; $('zoom').value = pack.crop.zoom; box.tabIndex = c ? 0 : -1;
    if (!c) { photo = null; box.innerHTML = Envoltorio.svg('', null, []); return; }
    if (photo?.ref !== c) {
      let img;
      try { img = await loadImg(c.url); } catch (e) { return say(e.message); }
      if (pack?.cover !== c) return;   // se eligió otra mientras cargaba
      photo = { ref: c, img };
      box.innerHTML = Envoltorio.svg(c.url, { left: 0, top: 0, w: 1, h: 1 }, c.colors);
    }
    // Se redondea hacia arriba, al paso del control, para que nunca quede hueco
    $('zoom').min = Math.ceil(Envoltorio.minZoom(photo.img.naturalWidth, photo.img.naturalHeight) * 100) / 100; $('zoom').value = pack.crop.zoom;
    place();
  }
  function place() {
    const b = Envoltorio.frame(photo.img.naturalWidth, photo.img.naturalHeight, pack.crop), i = $('env').querySelector('image');
    Object.assign(pack.crop, { x: b.x, y: b.y });
    for (const [k, v] of [['x', b.left], ['y', b.top], ['width', b.w], ['height', b.h]]) i.setAttribute(k, v);
    return b;
  }
  function pan(dx, dy) {   // en unidades del SVG
    const b = place(); pack.crop.x -= dx / b.w; pack.crop.y -= dy / b.h; pack.reframed = true; touch(); place();
  }
  $('zoom').oninput = () => { if (!photo) return; pack.crop.zoom = +$('zoom').value; pack.reframed = true; touch(); place(); };
  $('env').onpointerdown = (e) => { if (photo && !busy) { e.preventDefault(); $('env').focus({ preventScroll: true }); $('env').setPointerCapture(e.pointerId); } };
  $('env').onpointermove = (e) => { if (!photo || busy || !$('env').hasPointerCapture(e.pointerId)) return; const k = Envoltorio.W / $('env').clientWidth; pan(e.movementX * k, e.movementY * k); };
  $('env').onkeydown = (e) => { const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]; if (d && photo && !busy) { e.preventDefault(); pan(...d); } };

  /* ---------- Imágenes ---------- */
  async function prepare(file) {
    const img = await createImageBitmap(file), fit = (max) => { const k = Math.min(1, max / Math.max(img.width, img.height)); return [Math.round(img.width * k), Math.round(img.height * k)]; };
    const gif = file.type === 'image/gif', [w, h] = gif ? [img.width, img.height] : fit(MAX);
    const full = gif ? { blob: file, ext: 'gif' } : await encode(canvas(img, w, h), .86), thumb = await encode(canvas(img, ...fit(THUMB)), .8);
    const r = { title: titleOf(file.name), author: '', source: '', notes: '', colors: Paleta.extract(img, 8).map((c) => c.hex), w, h, full, thumbFile: thumb, url: URL.createObjectURL(full.blob), mini: URL.createObjectURL(thumb.blob) };
    img.close();
    return r;
  }
  async function add(files, { name = '', skipped = 0 } = {}) {
    files = files.filter((f) => f.type.startsWith('image/'));
    if (busy) return;
    if (!files.length) return name ? say(`La carpeta «${name}» no tiene imágenes.`) : undefined;
    if (!pack && name) create(name);
    if (!pack) return say('Primero abre un sobre o pulsa «Nuevo sobre».');
    lock(true);
    const failed = [];
    for (const [i, f] of files.entries()) {
      say(`Preparando ${i + 1} de ${files.length}…`);
      try { const r = await prepare(f); if (name) r.folder = name; pack.refs.push(r); pack.cover ||= r; touch(); } catch { failed.push(f.name); }
    }
    if (name) scopes(`f:${name}`);
    lock(false); draw();
    say(['Sin guardar', skipped ? `${skipped} ${skipped === 1 ? 'archivo no era una imagen' : 'archivos no eran imágenes'}` : '', failed.length ? `no se pudieron leer: ${failed.join(', ')}` : ''].filter(Boolean).join(' · '));
  }

  /* ---------- Guardar ---------- */
  // Paleta del conjunto: todas las miniaturas en una hoja. El color más vivo va primero porque da el brillo al abrir
  async function palette(refs) {
    const n = Math.ceil(Math.sqrt(refs.length)), c = el('canvas', { width: n * 80, height: Math.ceil(refs.length / n) * 80 }), x = c.getContext('2d');
    for (const [i, r] of refs.entries()) x.drawImage(await loadImg(r.mini), i % n * 80, Math.floor(i / n) * 80, 80, 80);
    const all = Paleta.extract(c, 8).map((k) => k.hex), first = [...all].sort((a, b) => Envoltorio.vivid(b) - Envoltorio.vivid(a))[0];
    return [first, ...all.filter((k) => k !== first)];
  }
  $('save').onclick = async () => {
    if (busy) return;
    const p = pack, name = p.nombre.trim();
    if (!name) { say('Falta el nombre del sobre.'); return $('nombre').focus(); }
    if (!p.categoria) { say('Elige una categoría.'); return $('categoria').focus(); }
    if (!p.refs.length) return say('Añade al menos una imagen.');
    const bad = p.refs.findIndex((r) => r.source?.trim() && !/^https?:\/\//i.test(r.source.trim()));
    if (bad >= 0) { say(`El enlace de la imagen ${bad + 1} debe empezar por https://`); return $('refs').children[bad].querySelectorAll('.f input')[2].focus(); }
    if (newBytes() > LIMIT) return say(`Son ${weight(newBytes())} de imágenes nuevas y de una vez caben ${weight(LIMIT)}. Quita algunas, guarda y añádelas después.`);
    lock(true); say('Guardando…');
    try {
      const id = p.id || (packs.some((q) => q.id === slug(name)) || !slug(name) ? [slug(name), uid()].filter(Boolean).join('-') : slug(name));
      const dir = `sobres/${id}/`, files = {}, refs = [];
      for (const r of p.refs) {
        const { url, mini, full, thumbFile, w, h, folder, ...ref } = r;
        for (const k of ['title', 'author', 'source', 'notes']) ref[k] = (ref[k] || '').trim();
        if (full) {
          r.name ||= uid(); delete ref.name;
          const big = `${r.name}.${full.ext}`, small = `${r.name}-mini.${thumbFile.ext}`;
          files[big] = await b64(full.blob); files[small] = await b64(thumbFile.blob);
          Object.assign(ref, { id: `sobre-${id}-${r.name}`, thumb: dir + small, images: [{ src: dir + big, w, h }] });
        }
        refs.push(ref);
      }
      const src = refs[p.refs.indexOf(p.cover)].images[0].src, old = packs.find((q) => q.id === id);
      let sobre = p.sobre, colors = p.colors;
      if (!old || old.portada?.src !== src || p.reframed) {   // si la portada no cambia, el envoltorio se queda como está
        const img = photo?.ref === p.cover ? photo.img : await loadImg(p.cover.url), file = `sobre-${uid()}.svg`;
        files[file] = await b64(new Blob([Envoltorio.bake(img, p.crop, p.cover.colors)])); sobre = dir + file;
      }
      if (!old || old.referencias.map((r) => r.id).sort().join() !== refs.map((r) => r.id).sort().join()) colors = await palette(p.refs);
      const round = (v) => Math.round(v * 1e4) / 1e4, { x, y, zoom } = p.crop;
      await api('/__sobre-save', { nuevo: p.isNew, files, sobre: { id, nombre: name, categoria: p.categoria, detalle: p.detalle.trim(), texto: p.texto.trim(), sobre, colors, portada: { src, x: round(x), y: round(y), zoom }, referencias: refs } });
      for (const r of p.refs) if (r.full) { URL.revokeObjectURL(r.url); URL.revokeObjectURL(r.mini); }
      lock(false); open(null); await load(); say(`«${name}» guardado en tu PC. Pulsa Publicar para subirlo.`);
    } catch (e) { lock(false); say(`No se ha guardado: ${e.message}`); }
  };
  $('remove').onclick = async () => {
    if (!confirm(`¿Eliminar el sobre «${pack.nombre}» y sus ${pack.refs.length} imágenes de tu PC?`)) return;
    lock(true);
    try { await api('/__sobre-delete', { id: pack.id }); lock(false); open(null); await load(); say('Sobre eliminado de tu PC. Pulsa Publicar para quitarlo de la web.'); } catch (e) { lock(false); say(e.message); }
  };

  /* ---------- Entradas ---------- */
  $('pick').onclick = () => $('files').click();
  $('pick-folder').onclick = $('new-folder').onclick = () => $('folder').click();
  const addFolder = (d) => add(d.files, d);
  $('folder').onchange = (e) => { const f = [...e.target.files]; if (f.length) addFolder(Editor.pickedFolder(f)); e.target.value = ''; };
  $('files').onchange = (e) => { add([...e.target.files]); e.target.value = ''; };
  addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } });
  addEventListener('dragover', (e) => { e.preventDefault(); if (!dragged) document.body.classList.add('over'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', async (e) => {
    document.body.classList.remove('over');
    if (e.defaultPrevented) return;
    e.preventDefault();
    if (dragged || busy) return;
    let got;
    try { got = await Editor.dropped(e.dataTransfer); } catch { return say('No se pudo leer la carpeta. Prueba con «Elegir carpeta».'); }
    const f = got.files;
    for (const d of got.folders) await addFolder(d);
    f.length ? add(f) : got.folders.length || say('Esa web no deja arrastrar la imagen. Usa «Copiar imagen» y pégala aquí con Ctrl+V.');
  });
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  load();
})();
