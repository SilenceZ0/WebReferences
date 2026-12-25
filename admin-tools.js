/* Editor de T00Ls: añade, edita, ordena y borra programas en local a través de serve.py. */
(() => {
  const $ = (id) => document.getElementById(id);
  const { el, slug, uid, api, b64, publisher } = Editor;
  const PAY = { gratis: 'Gratis', condiciones: 'Gratis con condiciones', unico: 'Pago único', suscripcion: 'Suscripción' };
  const LEVEL = { 1: 'Fácil para empezar', 2: 'Nivel medio', 3: 'Exigente' };
  const OS = { windows: 'Windows', mac: 'Mac', linux: 'Linux', ipad: 'iPad', android: 'Android', web: 'Navegador' };
  const TEXTS = ['nombre', 'sigla', 'color', 'web', 'aprende', 'precio'], LISTS = ['bien', 'mal'];
  let phases = [], tools = [], tool = null, dirty = false, busy = false, icon = null, autoSigla = false;   // icon: imagen nueva sin guardar

  const say = (t) => { $('status').textContent = t; };
  const touch = () => { dirty = true; preview(); };
  const checkPublish = publisher({ say, unsaved: () => dirty ? 1 : 0 });
  function lock(v) { busy = v; for (const id of ['save', 'pick', 'new', 'close', 'remove', 'no-icon']) $(id).disabled = v; $('progs').inert = v; }
  const button = (text, onclick, label = '') => { const b = el('button', { type: 'button', className: 'btn', textContent: text, onclick }); if (label) { b.title = label; b.setAttribute('aria-label', label); } return b; };
  const pay = (t) => t.pago.map((p) => PAY[p]).join(' o ').replace(' o S', ' o s');
  const initials = (name) => { const w = name.trim().split(/\s+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '').slice(0, 2)).toUpperCase(); };
  function badge(t, src = t.icono && `iconos/${t.icono}`) {
    const letters = () => { const b = el('i', { className: 'tl-badge', textContent: t.sigla }); b.style.background = t.color; return b; };
    if (!src) return letters();
    const img = el('img', { className: 'tl-badge', alt: '', src }); img.onerror = () => img.replaceWith(letters());
    return img;
  }

  /* ---------- Lista, por fase principal ---------- */
  async function load() {
    try { const r = await fetch('data/herramientas.json', { cache: 'no-store' }); if (!r.ok) throw 0; ({ fases: phases, herramientas: tools } = await r.json()); }
    catch { return say('No se pudieron leer los programas. Abre el editor con editor.bat.'); }
    shelf(); checkPublish();
  }
  function shelf() {
    $('progs').replaceChildren(...phases.flatMap((p) => {
      const mine = tools.filter((t) => Object.keys(t.usos)[0] === p.id);
      return [el('h2', { textContent: p.nombre }), ...mine.length ? mine.map((t, i) => el('article', {}, badge(t),
        el('div', {}, el('strong', { textContent: t.nombre }), el('small', { textContent: pay(t) })),
        el('div', { className: 'row' }, Object.assign(button('←', () => swap(t, mine[i - 1]), `Mover ${t.nombre} antes`), { disabled: !i }), Object.assign(button('→', () => swap(t, mine[i + 1]), `Mover ${t.nombre} después`), { disabled: i === mine.length - 1 }), button('Editar', () => open(t), `Editar ${t.nombre}`)))) : [el('p', { textContent: 'Ningún programa tiene esta fase como principal.' })]];
    }));
  }
  async function swap(a, b) {
    lock(true);
    try { await api('/__tool-order', { ids: tools.map((t) => (t === a ? b : t === b ? a : t).id) }); say('Orden guardado en tu PC.'); } catch (e) { say(e.message); }
    lock(false); await load();
  }

  /* ---------- Programa abierto ---------- */
  function setIcon(next) { if (icon) URL.revokeObjectURL(icon.url); icon = next; }
  function open(t) {
    setIcon(null); dirty = false;
    tool = t && { alternativas: [], bien: [], mal: [], aprende: '', precio: '', ...structuredClone(t) };
    for (const id of ['edit', 'close', 'save']) $(id).hidden = !t;
    for (const id of ['shelf', 'new']) $(id).hidden = !!t;
    if (!t) return shelf();
    tool.main = Object.keys(tool.usos)[0] || ''; autoSigla = !tool.sigla;
    for (const k of TEXTS) $(k).value = tool[k];
    for (const k of LISTS) $(k).value = tool[k].join('\n');
    $('remove').hidden = !tool.id;
    options('pago', Object.entries(PAY)); options('nivel', Object.entries(LEVEL)); options('sistemas', Object.entries(OS)); options('alternativas', tools.filter((x) => x.id !== tool.id).map((x) => [x.id, x.nombre, x]));
    $('usos').replaceChildren(...phases.flatMap((p) => {
      const text = el('input', { type: 'text', value: tool.usos[p.id] || '' }), main = el('input', { type: 'radio', name: 'main', checked: tool.main === p.id, disabled: !text.value.trim() });
      text.setAttribute('aria-label', p.nombre); text.dataset.fase = p.id;
      text.oninput = () => {
        text.value.trim() ? tool.usos[p.id] = text.value : delete tool.usos[p.id];
        main.disabled = !(p.id in tool.usos);
        if (!(tool.main in tool.usos)) { tool.main = phases.find((x) => x.id in tool.usos)?.id || ''; phases.forEach((x, i) => { $('usos').querySelectorAll('[type=radio]')[i].checked = x.id === tool.main; }); }
        touch();
      };
      main.onchange = () => { tool.main = p.id; touch(); };
      return [el('span', { textContent: p.nombre }), text, el('label', { className: 'main-use' }, main, 'Principal')];
    }));
    scrollTo(0, 0); say(''); preview();
  }
  // Botones que se marcan: varios a la vez, salvo el nivel
  function options(key, list) {
    const one = key === 'nivel', has = (v) => one ? tool.nivel === +v : tool[key].includes(v);
    const buttons = list.map(([v, label, t]) => {
      const b = el('button', { type: 'button' }, ...t ? [badge(t)] : [], label);
      b.setAttribute('aria-pressed', has(v));
      b.onclick = () => {
        if (one) tool.nivel = +v; else tool[key] = has(v) ? tool[key].filter((x) => x !== v) : [...tool[key], v];
        buttons.forEach((x, i) => x.setAttribute('aria-pressed', has(list[i][0]))); touch();
      };
      return b;
    });
    $(key).replaceChildren(...buttons);
  }
  // La misma tarjeta que se verá en la web
  function preview() {
    const free = tool.pago.some((p) => p === 'gratis' || p === 'condiciones');
    $('preview').replaceChildren(el('span', { className: 'tl-head' }, badge(tool, icon ? icon.url : undefined), el('strong', { textContent: tool.nombre || 'Nombre' })),
      el('span', { className: 'tl-use', textContent: tool.usos[tool.main] || 'Para qué se usa' }),
      el('span', { className: 'tl-meta' }, el('b', { className: free ? 'free' : '', textContent: pay(tool) }), el('span', { textContent: LEVEL[tool.nivel] })));
    $('no-icon').hidden = !icon && !tool.icono;
  }
  $('new').onclick = () => { open({ id: '', nombre: '', sigla: '', color: '#5b6f8f', pago: [], nivel: 2, sistemas: [], web: '', usos: {} }); $('nombre').focus(); };
  $('close').onclick = () => { if (!dirty || confirm('¿Cerrar sin guardar los cambios de este programa?')) { say(''); open(null); } };
  for (const k of TEXTS) $(k).oninput = () => {
    tool[k] = $(k).value;
    if (k === 'sigla') autoSigla = !tool.sigla;
    if (k === 'nombre' && autoSigla) $('sigla').value = tool.sigla = initials(tool.nombre);
    touch();
  };
  for (const k of LISTS) $(k).oninput = () => { tool[k] = $(k).value.split('\n').map((x) => x.trim()).filter(Boolean); touch(); };

  /* ---------- Icono ---------- */
  async function addIcon(file) {
    if (!file || busy) return;
    if (!tool) return say('Primero abre un programa o pulsa «Nuevo programa».');
    if (!file.type.startsWith('image/')) return say('Ese archivo no es una imagen.');
    const url = URL.createObjectURL(file), target = tool;
    try {
      const img = new Image(); img.src = url; await img.decode();
      const SIZE = 128, iw = img.naturalWidth || SIZE, ih = img.naturalHeight || SIZE, k = SIZE / Math.max(iw, ih), c = el('canvas', { width: SIZE, height: SIZE }), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.drawImage(img, (SIZE - iw * k) / 2, (SIZE - ih * k) / 2, iw * k, ih * k);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (tool !== target) return;   // se cerró mientras cargaba
      setIcon({ blob, url: URL.createObjectURL(blob) }); touch(); say('Sin guardar');
    } catch { say('No se pudo leer esa imagen.'); } finally { URL.revokeObjectURL(url); }
  }
  $('no-icon').onclick = () => { setIcon(null); delete tool.icono; touch(); };
  $('pick').onclick = () => $('files').click();
  $('files').onchange = (e) => { addIcon(e.target.files[0]); e.target.value = ''; };
  addEventListener('paste', (e) => { const f = e.clipboardData.files[0]; if (f) { e.preventDefault(); addIcon(f); } });
  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('over'); e.dataTransfer.files.length ? addIcon(e.dataTransfer.files[0]) : say('Esa web no deja arrastrar la imagen. Usa «Copiar imagen» y pégala aquí con Ctrl+V.'); });

  /* ---------- Guardar ---------- */
  $('save').onclick = async () => {
    if (busy) return;
    const t = tool, name = t.nombre.trim(), url = (v) => /^https?:\/\/\S+$/i.test(v.trim());
    const first = (key) => $(key).querySelector('button,input');
    for (const [ok, text, field] of [
      [name, 'Falta el nombre.', $('nombre')], [t.sigla.trim(), 'Faltan las siglas.', $('sigla')],
      [url(t.web), 'La web oficial debe empezar por https://', $('web')], [!t.aprende.trim() || url(t.aprende), 'El enlace para aprender debe empezar por https://', $('aprende')],
      [t.pago.length, 'Elige cómo se paga.', first('pago')], [t.sistemas.length, 'Elige al menos un sistema.', first('sistemas')],
      [t.main, 'Explica para qué se usa en al menos una fase.', first('usos')],
    ]) if (!ok) { say(text); return field.focus(); }
    lock(true); say('Guardando…');
    try {
      const base = slug(name), id = t.id || (!base || tools.some((x) => x.id === base) ? [base, uid()].filter(Boolean).join('-') : base);
      const order = [t.main, ...phases.map((p) => p.id).filter((p) => p !== t.main && p in t.usos)];   // la principal va primero
      const inOrder = (map, list) => Object.keys(map).filter((k) => list.includes(k));
      const programa = { id, nombre: name, sigla: t.sigla.trim(), color: t.color, pago: inOrder(PAY, t.pago), precio: t.precio.trim(), nivel: t.nivel, sistemas: inOrder(OS, t.sistemas), web: t.web.trim(), aprende: t.aprende.trim(), usos: Object.fromEntries(order.map((p) => [p, t.usos[p].trim()])), bien: t.bien, mal: t.mal, alternativas: t.alternativas };
      if (icon) programa.icono = `${id}-${uid()}.png`; else if (t.icono) programa.icono = t.icono;
      await api('/__tool-save', { nuevo: !t.id, programa, imagen: icon ? await b64(icon.blob) : undefined });
      lock(false); open(null); await load(); say(`«${name}» guardado en tu PC. Pulsa Publicar para subirlo.`);
    } catch (e) { lock(false); say(`No se ha guardado: ${e.message}`); }
  };
  $('remove').onclick = async () => {
    const id = tool.id, name = tools.find((t) => t.id === id).nombre, used = tools.filter((t) => t.alternativas.includes(id)).map((t) => t.nombre);
    if (!confirm(`¿Eliminar «${name}» de T00Ls?${used.length ? `\n\nTambién dejará de salir como alternativa en: ${used.join(', ')}.` : ''}`)) return;
    lock(true);
    try { await api('/__tool-delete', { id }); lock(false); open(null); await load(); say(`«${name}» eliminado de tu PC. Pulsa Publicar para quitarlo de la web.`); } catch (e) { lock(false); say(e.message); }
  };
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  load();
})();
