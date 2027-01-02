/* Editor local: prepara las imágenes en el navegador y las guarda a través de serve.py. */
(() => {
  const $ = (id) => document.getElementById(id);
  const { el, slug, uid, api, b64, canvas, encode, titleOf, numbered, weight } = Editor;
  const CHANNELS = ['Anatomía', 'Animales', 'Armaduras', 'Armas', 'Arquitectura', 'Cine', 'Color', 'Composición', 'Concept art', 'Criaturas', 'Diseño', 'Entornos', 'Escultura', 'Fotografía', 'Iluminación', 'Ilustración', 'Interfaces', 'Interiores', 'Materiales', 'Mechas y robots', 'Naturaleza', 'Personajes', 'Poses', 'Props', 'Ropa y telas', 'Tipografía', 'Vehículos', 'VFX', 'Videojuegos'];
  const MAX = 2400, THUMB = 480;
  let refs = [], queue = [], busy = false;

  const say = (t) => { $('status').textContent = t; };
  const list = (s) => [...new Set(s.split(',').map((t) => t.trim()).filter(Boolean))];

  /* ---------- Imágenes ---------- */
  async function prepare(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, MAX / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
    const gif = file.type === 'image/gif';   // se copia tal cual para no perder la animación
    const full = gif ? { blob: file, ext: 'gif' } : await encode(canvas(img, w, h), .88);
    const side = Math.min(THUMB, img.width, img.height);
    const thumb = await encode(canvas(img, side, side, true), .8);
    const m = { w: gif ? img.width : w, h: gif ? img.height : h, full, thumb, colors: Paleta.extract(img, 8).map((c) => c.hex), url: URL.createObjectURL(full.blob), mini: URL.createObjectURL(thumb.blob), file: titleOf(file.name || '') };
    img.close();
    return m;
  }

  /* ---------- Cola de fichas ---------- */
  async function add(files, card) {
    files = files.filter((f) => f.type.startsWith('image/'));
    if (!files.length || busy) return;
    lock(true);
    const failed = [];
    let target = card || null;
    for (const [i, f] of files.entries()) {
      say(`Preparando ${i + 1} de ${files.length}…`);
      try {
        const m = await prepare(f);
        if (target) target.images.push(m);
        else {
          const c = { isNew: true, id: '', title: titleOf(f.name), author: '', source: '', channel: '', tags: '', notes: '', images: [m] };
          queue.push(c);
          if ($('group').checked) target = c;
        }
      } catch { failed.push(f.name); }
    }
    lock(false); draw();
    say(failed.length ? `No se pudieron leer: ${failed.join(', ')}` : summary());
  }
  // Una carpeta es una sola tarjeta: lo que se escribe en ella vale para todas sus imágenes
  async function addFolder({ name, files, skipped }) {
    if (busy) return;
    if (!files.length) return say(`La carpeta «${name}» no tiene imágenes.`);
    lock(true);
    const failed = [], images = [];
    for (const [i, f] of files.entries()) {
      say(`«${name}»: preparando ${i + 1} de ${files.length}…`);
      try { images.push(await prepare(f)); } catch { failed.push(f.name); }
    }
    if (images.length) queue.push({ isNew: true, folder: name, each: !$('group').checked, naming: 'num', saved: 0, id: '', title: name, author: '', source: '', channel: '', tags: '', notes: '', images });
    lock(false); draw();
    say([summary(), skipped ? `${skipped} ${skipped === 1 ? 'archivo no era una imagen' : 'archivos no eran imágenes'}` : '', failed.length ? `no se pudieron leer: ${failed.join(', ')}` : ''].filter(Boolean).join(' · '));
  }
  const many = (c) => !!c.folder && c.each;
  const nameIn = (c, i) => c.naming === 'same' ? c.title.trim() : c.naming === 'file' ? c.images[i].file || c.title.trim() : numbered(c.title.trim(), c.saved + i, c.saved + c.images.length);
  // Ficha de una sola imagen de la carpeta. Las fechas van hacia atrás para que la primera salga antes en «Recientes»
  function single(c, i) {
    const m = c.images[i], title = nameIn(c, i);
    c.start ||= Date.now();
    m.card ||= [slug(title), uid()].filter(Boolean).join('-');
    return { isNew: true, id: m.card, title, author: c.author, source: c.source, channel: c.channel, tags: c.tags, notes: c.notes, images: [m], date: new Date(c.start - c.saved - i).toISOString() };
  }
  const forget = (c) => { for (const m of c.images) for (const u of [m.url, m.mini]) if (u) URL.revokeObjectURL(u); };
  const count = () => queue.reduce((n, c) => n + (many(c) ? c.images.length : 1), 0);
  const summary = () => queue.length ? `${count()} ${count() === 1 ? 'ficha' : 'fichas'} sin guardar` : '';
  function lock(v) { busy = v; for (const id of ['save', 'pick', 'pick-folder', 'apply']) $(id).disabled = v; $('queue').inert = $('lib').inert = v; }

  const FIELDS = [['title', 'Título'], ['author', 'Autor'], ['channel', 'Canal', 'elige o escribe uno nuevo'], ['source', 'Enlace a la fuente', 'https://'], ['tags', 'Etiquetas', 'separadas, por, comas'], ['notes', 'Notas', 'qué te interesa de esta referencia']];
  function draw() {
    $('save').hidden = !queue.length; $('all').hidden = queue.length < 2;
    $('queue').replaceChildren(...queue.map((c) => {
      const pics = el('div', { className: 'pics' }, ...c.images.map((m, i) => {
        const d = el('div', {}, el('img', { src: (c.folder && m.mini) || m.url || m.src, alt: '' }));
        if (c.images.length > 1) { const x = el('button', { type: 'button', textContent: '✕', title: 'Quitar imagen' }); x.setAttribute('aria-label', 'Quitar imagen'); x.onclick = () => { c.images.splice(i, 1); draw(); say(summary()); }; d.append(x); }
        return d;
      }));
      const plus = el('button', { type: 'button', className: 'btn', textContent: 'Añadir imagen' });
      plus.onclick = () => choose(c); pics.append(plus);
      const f = el('div', { className: 'f' }, ...FIELDS.map(([k, label, hint]) => {
        const i = el(k === 'notes' ? 'textarea' : 'input', { value: c[k], placeholder: hint || '' });
        if (k === 'channel') i.setAttribute('list', 'channels');
        // En las ya guardadas se señala lo que falta por rellenar
        const mark = () => i.classList.toggle('miss', !c.isNew && k in GAPS && !c[k].trim());
        i.oninput = () => { c[k] = i.value; mark(); }; mark();
        return el('label', { className: k === 'tags' || k === 'notes' ? 'wide' : '' }, label, i);
      }));
      if (c.folder) folderHead(c, f);
      const drop = el('button', { type: 'button', className: 'btn', textContent: c.folder ? 'Descartar carpeta' : c.isNew ? 'Descartar' : 'Cerrar sin guardar' });
      drop.onclick = () => { if (c.folder && !confirm(`¿Descartar las ${c.images.length} imágenes sin guardar de «${c.folder}»?`)) return; queue.splice(queue.indexOf(c), 1); draw(); say(summary()); };
      const acts = el('div', { className: 'acts wide' }, drop);
      if (many(c)) { const s = el('button', { type: 'button', className: 'btn', textContent: 'Separar para editarlas una a una' }); s.onclick = () => { queue.splice(queue.indexOf(c), 1, ...c.images.map((_, i) => single(c, i))); draw(); say(summary()); }; acts.append(s); }
      if (!c.isNew) { const x = el('button', { type: 'button', className: 'btn del', textContent: 'Eliminar de la biblioteca' }); x.onclick = () => remove(c); acts.append(x); }
      f.append(acts);
      return el('article', { className: c.folder ? 'card batch' : 'card' }, pics, f);
    }));
  }
  function folderHead(c, f) {
    const pick = (key, label, options) => {
      const s = el('select', {}, ...options.map(([value, textContent]) => el('option', { value, textContent }))); s.value = String(c[key]);
      s.onchange = () => { c[key] = key === 'each' ? s.value === 'true' : s.value; draw(); say(summary()); };
      return el('label', {}, label, s);
    };
    const eg = el('p', { className: 'wide hint' }), show = () => {
      const names = c.images.slice(0, 2).map((_, i) => nameIn(c, i) || 'Sin título');
      eg.textContent = many(c) ? `Títulos: ${names.join(', ')}${c.images.length > 2 ? '…' : ''}` : 'Una sola ficha: la primera imagen será la portada.';
    };
    const size = c.images.reduce((n, m) => n + m.full.blob.size + m.thumb.blob.size, 0);
    f.prepend(el('div', { className: 'wide' }, el('strong', { textContent: `Carpeta «${c.folder}»` }), el('p', { className: 'hint', textContent: `${c.images.length} ${c.images.length === 1 ? 'imagen' : 'imágenes'}, ${weight(size)}. Lo que escribas aquí se pone en todas.` })),
      pick('each', 'Guardar como', [['true', 'Una ficha por imagen'], ['false', 'Una sola ficha con todas']]), ...many(c) ? [pick('naming', 'Título de cada una', [['num', 'El título y un número'], ['same', 'El mismo título'], ['file', 'El nombre de su archivo']])] : [el('span')]);
    f.insertBefore(eg, f.children[f.children.length - FIELDS.length + 2]);
    f.addEventListener('input', show); show();
  }

  async function saveOne(c) {
    if (c.source.trim() && !/^https?:\/\//i.test(c.source.trim())) throw new Error('el enlace debe empezar por https://');
    if (!c.id) c.id = [slug(c.title), uid()].filter(Boolean).join('-');
    const dir = `imagenes/${c.id}/`, files = {}, images = [];
    let thumb = c.thumb, colors = c.colors;
    for (const [i, m] of c.images.entries()) {
      if (m.full) {
        m.name ||= uid();
        const name = `${m.name}.${m.full.ext}`;
        files[name] = await b64(m.full.blob);
        images.push({ src: dir + name, w: m.w, h: m.h });
      } else images.push({ src: m.src, w: m.w, h: m.h });
      if (i === 0 && images[0].src !== c.cover) {   // portada nueva: miniatura y paleta nuevas
        const p = m.full ? m : await prepare(await (await fetch(m.src)).blob());
        const name = `mini-${uid()}.${p.thumb.ext}`;
        files[name] = await b64(p.thumb.blob); thumb = dir + name; colors = p.colors;
      }
    }
    const ref = { id: c.id, title: c.title.trim(), author: c.author.trim(), source: c.source.trim(), channel: c.channel.trim(), tags: list(c.tags), notes: c.notes.trim(), date: c.date || new Date().toISOString(), colors, thumb, images };
    await api('/__save', { ref, files });
  }
  $('save').onclick = async () => {
    if (busy) return;
    lock(true);
    const total = count();
    let n = 0, error = '';
    for (const c of [...queue]) {
      try {
        while (many(c) && c.images.length) {   // cada imagen guardada sale de la tarjeta: si algo falla, se sigue por donde iba
          say(`Guardando ${n + 1} de ${total}…`);
          const one = single(c, 0);
          await saveOne(one); c.images.shift(); c.saved++; n++; forget(one);
        }
        if (!many(c)) { say(`Guardando ${n + 1} de ${total}…`); await saveOne(c); n++; forget(c); }
        queue.splice(queue.indexOf(c), 1);
      } catch (e) { error = `${c.title || 'Sin título'}: ${e.message}`; break; }
    }
    lock(false); draw(); await load();
    say(error ? `${n} guardadas. Error en «${error}»` : `${n} ${n === 1 ? 'ficha guardada' : 'fichas guardadas'} en tu PC. Pulsa Publicar para subirlas.`);
  };
  async function remove(c) {
    if (!confirm(`¿Eliminar «${c.title || 'Sin título'}» y sus imágenes de tu PC?`)) return;
    try { await api('/__delete', { id: c.id }); queue.splice(queue.indexOf(c), 1); draw(); await load(); say('Ficha eliminada.'); } catch (e) { say(e.message); }
  }
  $('apply').onclick = () => {
    for (const c of queue) {
      if ($('all-channel').value.trim()) c.channel = $('all-channel').value.trim();
      if ($('all-author').value.trim()) c.author = $('all-author').value.trim();
      c.tags = list(`${c.tags},${$('all-tags').value}`).join(', ');
    }
    draw();
  };

  /* ---------- Biblioteca ---------- */
  // Datos que debería tener toda ficha; las notas son opcionales y no cuentan
  const GAPS = { title: 'Sin título', author: 'Sin autor', source: 'Sin enlace', channel: 'Sin canal', tags: 'Sin etiquetas' }, BATCH = 10;
  let gap = '';   // '' todas, 'any' incompletas o el nombre del dato que falta
  const lacks = (r, k) => k === 'any' ? Object.keys(GAPS).some((g) => lacks(r, g)) : !k || !r[k]?.length;
  const isOpen = (r) => queue.some((c) => c.id === r.id);
  const toCard = (r) => ({ ...r, isNew: false, tags: r.tags.join(', '), cover: r.images[0].src, images: r.images.map((m) => ({ ...m })) });
  function drawLib() {
    const options = [['', 'Todas'], ['any', 'Incompletas'], ...Object.entries(GAPS)].map(([k, label]) => [k, label, refs.filter((r) => lacks(r, k)).length]);
    if (gap && !options.some(([k, , n]) => k === gap && n)) gap = '';   // ya no queda ninguna así
    $('filter').hidden = !refs.length;
    $('gaps').replaceChildren(...options.filter(([k, , n]) => !k || n).map(([k, label, n]) => {
      const b = el('button', { type: 'button', className: 'btn', textContent: `${label} (${n})` });
      b.setAttribute('aria-pressed', gap === k);
      b.onclick = () => { gap = k; drawLib(); $('gaps').querySelector('[aria-pressed=true]').focus(); };
      return b;
    }));
    const some = refs.filter((r) => lacks(r, gap));
    $('next').hidden = !gap; $('next').textContent = some.length > 1 ? `Rellenar ${Math.min(BATCH, some.length)} seguidas` : 'Rellenar';
    $('lib').replaceChildren(...some.map((r) => {
      const b = el('button', { type: 'button', title: `Editar ${r.title || 'sin título'}` }, el('img', { src: r.thumb, alt: r.title || 'Sin título', loading: 'lazy' }));
      b.onclick = () => { if (!isOpen(r)) queue.unshift(toCard(r)); draw(); say(summary()); scrollTo(0, 0); };
      return b;
    }));
  }
  $('next').onclick = () => {
    const more = refs.filter((r) => lacks(r, gap) && !isOpen(r)).slice(0, BATCH);
    queue.push(...more.map(toCard)); draw();
    say(more.length ? summary() : 'Ya están todas abiertas aquí arriba.');
    const first = more.length && $('queue').children[queue.length - more.length];
    if (first) { first.scrollIntoView(); (first.querySelector('.miss') || first.querySelector('input')).focus({ preventScroll: true }); } else scrollTo(0, 0);
  };
  async function load() {
    try { const r = await fetch('data/referencias.json', { cache: 'no-store' }); if (!r.ok) throw 0; refs = (await r.json()).referencias; }
    catch { return say('No se pudo leer la biblioteca. Abre el editor con editor.bat.'); }
    refs.sort((a, b) => b.date.localeCompare(a.date));
    $('lib-title').textContent = refs.length ? `Guardadas (${refs.length})` : 'Aún no has guardado ninguna';
    drawLib();
    $('channels').replaceChildren(...[...new Set([...CHANNELS, ...refs.map((r) => r.channel).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'es')).map((c) => el('option', { value: c })));
    checkPublish();
  }

  /* ---------- Publicar ---------- */
  const checkPublish = Editor.publisher({ say, unsaved: count });

  /* ---------- Entradas ---------- */
  let into = null;
  const choose = (card) => { into = card; $('files').click(); };
  $('pick').onclick = () => choose(null);
  $('pick-folder').onclick = () => $('folder').click();
  $('folder').onchange = (e) => { const f = [...e.target.files]; if (f.length) addFolder(Editor.pickedFolder(f)); e.target.value = ''; };
  $('files').onchange = (e) => { add([...e.target.files], into); e.target.value = ''; };
  addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } });
  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', async (e) => {
    e.preventDefault(); document.body.classList.remove('over');
    if (busy) return;
    let got;
    try { got = await Editor.dropped(e.dataTransfer); } catch { return say('No se pudo leer la carpeta. Prueba con «Elegir carpeta».'); }
    const f = got.files;
    for (const d of got.folders) await addFolder(d);
    f.length ? add(f) : got.folders.length || say('Esa web no deja arrastrar la imagen. Usa «Copiar imagen» y pégala aquí con Ctrl+V.');
  });
  addEventListener('beforeunload', (e) => { if (queue.length) e.preventDefault(); });
  load();
})();
