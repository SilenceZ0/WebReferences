/* Editor local: prepara las imágenes en el navegador y las guarda a través de serve.py. */
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const CHANNELS = ['Anatomía', 'Animales', 'Armaduras', 'Armas', 'Arquitectura', 'Cine', 'Color', 'Composición', 'Concept art', 'Criaturas', 'Diseño', 'Entornos', 'Escultura', 'Fotografía', 'Iluminación', 'Ilustración', 'Interfaces', 'Interiores', 'Materiales', 'Mechas y robots', 'Naturaleza', 'Personajes', 'Poses', 'Props', 'Ropa y telas', 'Tipografía', 'Vehículos', 'VFX', 'Videojuegos'];
  const MAX = 2400, THUMB = 480;
  let refs = [], queue = [], busy = false;

  const say = (t) => { $('status').textContent = t; };
  const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-|-$/g, '');
  const list = (s) => [...new Set(s.split(',').map((t) => t.trim()).filter(Boolean))];
  const uid = () => crypto.randomUUID().slice(0, 8);

  async function api(path, body) {
    let r;
    try { r = await fetch(path, { method: 'POST', headers: { 'X-Editor': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); }
    catch { throw new Error('El servidor local no responde. Abre editor.bat.'); }
    const j = await r.json().catch(() => ({ error: 'Abre el editor con editor.bat.' }));
    if (!r.ok) throw new Error(j.error);
  }

  /* ---------- Imágenes ---------- */
  const b64 = (blob) => new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = () => ko(f.error); f.readAsDataURL(blob); });
  function canvas(img, w, h, crop) {
    const c = el('canvas', { width: w, height: h }), x = c.getContext('2d'), iw = img.width, ih = img.height;
    x.imageSmoothingQuality = 'high';
    if (crop) { const s = Math.min(iw, ih); x.drawImage(img, (iw - s) / 2, (ih - s) / 2, s, s, 0, 0, w, h); } else x.drawImage(img, 0, 0, w, h);
    return c;
  }
  async function encode(c, q) {
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', q));
    if (!blob) throw new Error('no se pudo convertir');
    return { blob, ext: blob.type === 'image/webp' ? 'webp' : 'png' };   // Safari no codifica WebP
  }
  function palette(img) {
    const k = 72 / Math.max(img.width, img.height), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const d = canvas(img, w, h).getContext('2d').getImageData(0, 0, w, h).data, bins = new Map();
    let total = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      total++;
      const key = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | d[i + 2] >> 5, b = bins.get(key) || [0, 0, 0, 0];
      b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; bins.set(key, b);
    }
    // Los colores vivos pesan más: un acento pequeño también define la imagen
    const all = [...bins.values()].filter((b) => b[3] > total * .008).map((b) => {
      const c = b.slice(0, 3).map((v) => v / b[3]);
      return { c, score: b[3] * (1 + 2 * (Math.max(...c) - Math.min(...c)) / 255) };
    }).sort((a, b) => b.score - a.score);
    const out = [];
    for (const { c } of all) if (out.length < 6 && out.every((o) => Math.hypot(...o.map((v, i) => v - c[i])) > 48)) out.push(c);
    return out.map((c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''));
  }
  async function prepare(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, MAX / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
    const gif = file.type === 'image/gif';   // se copia tal cual para no perder la animación
    const full = gif ? { blob: file, ext: 'gif' } : await encode(canvas(img, w, h), .88);
    const side = Math.min(THUMB, img.width, img.height);
    const thumb = await encode(canvas(img, side, side, true), .8);
    const m = { w: gif ? img.width : w, h: gif ? img.height : h, full, thumb, colors: palette(img), url: URL.createObjectURL(full.blob) };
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
          const raw = f.name.replace(/\.[^.]+$/, '');
          const generic = /^(image|imagen|descarga|download|unnamed|screenshot|captura)\b/i.test(raw) || !/[a-z]{3}/i.test(raw);
          const c = { isNew: true, id: '', title: generic ? '' : raw.replace(/[-_]+/g, ' ').trim(), author: '', source: '', channel: '', tags: '', notes: '', images: [m] };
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
  let changes = [];
  function showSpace(s) {
    if (!s) return;   // servidor abierto antes de actualizar
    const mb = (b) => b / 1e6, txt = (b) => mb(b) >= 1000 ? `${(b / 1e9).toLocaleString('es', { maximumFractionDigits: 2 })} GB` : `${mb(b).toLocaleString('es', { maximumFractionDigits: mb(b) < 10 ? 1 : 0 })} MB`;
    const top = Math.max(s.web, s.history), warn = mb(top) >= 500, box = $('space');
    box.hidden = false; box.classList.toggle('warn', warn);
    box.firstChild.textContent = `${txt(top)} de 1 GB${warn ? ' · toca mudar las imágenes' : ''}`;
    box.querySelector('meter').value = mb(top); box.querySelector('meter').setAttribute('aria-label', 'Espacio usado');
    box.title = `Web: ${txt(s.web)}\nHistorial de GitHub: ${txt(s.history)}\nCada uno tiene un límite de 1 GB; se muestra el mayor.`;
  }
  async function checkPublish() {
    const b = $('publish');
    try {
      const j = await (await fetch('/__publish')).json();
      changes = j.changes; showSpace(j.space);
      const ready = changes.length || j.unpushed;
      b.disabled = !ready; b.classList.toggle('main', !!ready);
      b.textContent = !j.git ? 'Sin conectar a GitHub' : changes.length ? `Publicar (${changes.length})` : j.unpushed ? 'Publicar' : 'Web al día';
    } catch { b.disabled = true; b.textContent = 'Servidor apagado'; }
  }
  $('publish').onclick = async () => {
    const extra = queue.length ? `\n\nOjo: hay ${queue.length} sin guardar que no se subirán.` : '';
    if (!confirm(`Se subirá a la web pública:\n${changes.slice(0, 15).join('\n')}${changes.length > 15 ? `\n… y ${changes.length - 15} más` : ''}${extra}`)) return;
    $('publish').disabled = true; say('Publicando…');
    try { await api('/__publish'); say('Publicado. En 1 o 2 minutos se verá en la web.'); } catch (e) { say(e.message); }
    checkPublish();
  };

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
