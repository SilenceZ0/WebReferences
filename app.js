/* Muro y ficha. Todo el estado (canal, búsqueda, color, orden, ficha abierta) vive en la URL. */
(() => {
  const $ = (id) => document.getElementById(id);
  const COLORS = { rojo: '#c93a34', naranja: '#e0822f', amarillo: '#e6c53c', verde: '#4f9a4c', turquesa: '#3fb0a8', azul: '#3c6fc0', violeta: '#7d55b8', rosa: '#dd7fa8', marron: '#7a5236', negro: '#141414', gris: '#858585', blanco: '#f2f2f2' };
  const PAGE = 120;
  let refs = [], shown = [], drawn = 0, shuffle = new Map(), loaded = false;

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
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
    const canal = get('canal'), q = get('q'), color = get('color'), orden = get('orden');
    if ($('q').value.trim() !== q) $('q').value = q;
    const key = [canal, q, color, orden].join('\n');
    if (key !== lastKey) {
      lastKey = key;
      const words = norm(q).split(/\s+/).filter(Boolean);
      shown = refs.filter((r) => (!canal || r.channel === canal) && (!color || r._colors.has(color)) && words.every((w) => r._text.includes(w)));
      if (orden === 'azar') shown.sort((a, b) => shuffle.get(a.id) - shuffle.get(b.id));
      for (const b of $('channels').children) b.setAttribute('aria-pressed', b.dataset.c === canal);
      for (const b of $('colors').children) b.setAttribute('aria-pressed', b.dataset.c === color);
      for (const b of document.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', b.dataset.sort === orden);
      $('count').textContent = shown.length === 1 ? '1 referencia' : `${shown.length} referencias`;
      $('wall').textContent = ''; drawn = 0; draw();
      const none = !shown.length;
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
    if (!r) { if (view.open) view.close(); document.documentElement.style.overflow = ''; document.title = wallTitle; current = null; return; }
    if (current !== r) {
      current = r;
      const name = r.title || 'Sin título';
      document.title = `${name} · ${wallTitle}`;
      $('v-stage').className = 'stage' + (r.images.length > 1 ? ' many' : '');
      $('v-stage').replaceChildren(...r.images.map((m, i) => el('a', { href: m.src, target: '_blank', title: 'Abrir a tamaño completo' }, el('img', { src: m.src, width: m.w, height: m.h, alt: r.images.length > 1 ? `${name}, imagen ${i + 1}` : name }))));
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
      $('v-tags').querySelector('div').replaceChildren(...r.tags.map((t) => { const b = el('button', { type: 'button', textContent: t }); b.onclick = () => go({ r: '', q: t, canal: '', color: '' }); return b; }));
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
  view.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  view.addEventListener('close', () => { if (get('r')) close(); });
  $('v-stage').onclick = (e) => { if (e.target === $('v-stage')) close(); };
  addEventListener('keydown', (e) => { if (view.open && !e.altKey && !e.ctrlKey && !e.metaKey) { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); } });

  /* ---------- Controles ---------- */
  $('q').oninput = () => go({ q: $('q').value.trim() }, true);
  $('home').onclick = (e) => { if (plain(e)) { e.preventDefault(); history.pushState(null, '', location.pathname); render(); scrollTo(0, 0); } };
  $('clear').onclick = () => go({ q: '', canal: '', color: '' });
  for (const b of document.querySelectorAll('[data-sort]')) b.onclick = () => {
    if (b.dataset.sort) { mix(); lastKey = null; }
    go({ orden: b.dataset.sort });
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
