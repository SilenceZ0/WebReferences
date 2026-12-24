/* Editor local: prepara las imágenes en el navegador y las guarda a través de serve.py. */
(() => {
  const $ = (id) => document.getElementById(id);
  const { el, slug, uid, api, b64, canvas, encode, titleOf } = Editor;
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
    const m = { w: gif ? img.width : w, h: gif ? img.height : h, full, thumb, colors: Paleta.extract(img, 8).map((c) => c.hex), url: URL.createObjectURL(full.blob) };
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
  const summary = () => queue.length ? `${queue.length} ${queue.length === 1 ? 'ficha' : 'fichas'} sin guardar` : '';
  function lock(v) { busy = v; for (const id of ['save', 'pick', 'apply']) $(id).disabled = v; $('queue').inert = $('lib').inert = v; }

  const FIELDS = [['title', 'Título'], ['author', 'Autor'], ['channel', 'Canal', 'elige o escribe uno nuevo'], ['source', 'Enlace a la fuente', 'https://'], ['tags', 'Etiquetas', 'separadas, por, comas'], ['notes', 'Notas', 'qué te interesa de esta referencia']];
  function draw() {
    $('save').hidden = !queue.length; $('all').hidden = queue.length < 2;
    $('queue').replaceChildren(...queue.map((c) => {
      const pics = el('div', { className: 'pics' }, ...c.images.map((m, i) => {
        const d = el('div', {}, el('img', { src: m.url || m.src, alt: '' }));
        if (c.images.length > 1) { const x = el('button', { type: 'button', textContent: '✕', title: 'Quitar imagen' }); x.setAttribute('aria-label', 'Quitar imagen'); x.onclick = () => { c.images.splice(i, 1); draw(); }; d.append(x); }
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
      const drop = el('button', { type: 'button', className: 'btn', textContent: c.isNew ? 'Descartar' : 'Cerrar sin guardar' });
      drop.onclick = () => { queue.splice(queue.indexOf(c), 1); draw(); say(summary()); };
      const acts = el('div', { className: 'acts wide' }, drop);
      if (!c.isNew) { const x = el('button', { type: 'button', className: 'btn del', textContent: 'Eliminar de la biblioteca' }); x.onclick = () => remove(c); acts.append(x); }
      f.append(acts);
      return el('article', { className: 'card' }, pics, f);
    }));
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
    let n = 0, error = '';
    for (const c of [...queue]) {
      say(`Guardando ${n + 1}…`);
      try { await saveOne(c); queue.splice(queue.indexOf(c), 1); n++; for (const m of c.images) if (m.url) URL.revokeObjectURL(m.url); }
      catch (e) { error = `${c.title || 'Sin título'}: ${e.message}`; break; }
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
  const checkPublish = Editor.publisher({ say, unsaved: () => queue.length });

  /* ---------- Entradas ---------- */
  let into = null;
  const choose = (card) => { into = card; $('files').click(); };
  $('pick').onclick = () => choose(null);
  $('files').onchange = (e) => { add([...e.target.files], into); e.target.value = ''; };
  addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } });
  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', (e) => {
    e.preventDefault(); document.body.classList.remove('over');
    const f = [...e.dataTransfer.files];
    f.length ? add(f) : say('Esa web no deja arrastrar la imagen. Usa «Copiar imagen» y pégala aquí con Ctrl+V.');
  });
  addEventListener('beforeunload', (e) => { if (queue.length) e.preventDefault(); });
  load();
})();
