/* Lo que comparten las dos páginas del editor: imágenes, servidor local y botón Publicar. */
window.Editor = (() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-|-$/g, '');
  const uid = () => crypto.randomUUID().slice(0, 8);
  // Título a partir del nombre del archivo, salvo que sea genérico
  function titleOf(name) {
    const raw = name.replace(/\.[^.]+$/, '');
    return /^(image|imagen|descarga|download|unnamed|screenshot|captura)\b/i.test(raw) || !/[a-z]{3}/i.test(raw) ? '' : raw.replace(/[-_]+/g, ' ').trim();
  }

  async function api(path, body) {
    let r;
    try { r = await fetch(path, { method: 'POST', headers: { 'X-Editor': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); }
    catch { throw new Error('El servidor local no responde. Abre editor.bat.'); }
    const j = await r.json().catch(() => ({ error: 'Abre el editor con editor.bat.' }));
    if (!r.ok) throw new Error(j.error);
  }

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

  /* Botón Publicar y espacio usado. Devuelve la función que los pone al día */
  function publisher({ say, unsaved }) {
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
      const n = unsaved(), extra = n ? `\n\nOjo: hay ${n} sin guardar que no se subirán.` : '';
      if (!confirm(`Se subirá a la web pública:\n${changes.slice(0, 15).join('\n')}${changes.length > 15 ? `\n… y ${changes.length - 15} más` : ''}${extra}`)) return;
      $('publish').disabled = true; say('Publicando…');
      try { await api('/__publish'); say('Publicado. En 1 o 2 minutos se verá en la web.'); } catch (e) { say(e.message); }
      checkPublish();
    };
    return checkPublish;
  }
  return { el, slug, uid, titleOf, api, b64, canvas, encode, publisher };
})();
