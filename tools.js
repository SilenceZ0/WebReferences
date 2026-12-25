/* T00Ls: programas para artistas por fase del proyecto. Datos en data/herramientas.json; el estado vive en la URL. */
window.Tools = (() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const PAY = { gratis: 'Gratis', condiciones: 'Gratis con condiciones', unico: 'Pago único', suscripcion: 'Suscripción' };
  const LEVEL = ['', 'Fácil para empezar', 'Nivel medio', 'Exigente'];
  const OS = { windows: 'Windows', mac: 'Mac', linux: 'Linux', ipad: 'iPad', android: 'Android', web: 'Navegador' };
  const FILTERS = { gratis: 'Gratis', facil: 'Fácil para empezar', ...OS };
  const dialog = $('tool');
  let app = null, data = null, loading = null, lastKey = null, current = null;

  const free = (t) => t.pago.some((p) => p === 'gratis' || p === 'condiciones');
  const pay = (t) => t.pago.map((p) => PAY[p]).join(' o ').replace(' o S', ' o s');
  const byId = (id) => data.herramientas.find((t) => t.id === id);
  const picked = () => app.get('f').split(',').filter((f) => Object.hasOwn(FILTERS, f));
  const passes = (t, f) => f === 'gratis' ? free(t) : f === 'facil' ? t.nivel === 1 : t.sistemas.includes(f);
  // Varios sistemas a la vez suman (Windows o iPad); lo demás tiene que cumplirse todo
  function fits(t, fs) { const os = fs.filter((f) => f in OS); return fs.every((f) => f in OS || passes(t, f)) && (!os.length || os.some((f) => passes(t, f))); }
  // Icono oficial; si falta o no carga, las iniciales sobre su color
  function badge(t) {
    const letters = () => { const b = el('i', { className: 'tl-badge', textContent: t.sigla }); b.style.background = t.color; b.setAttribute('aria-hidden', 'true'); return b; };
    if (!t.icono) return letters();
    const img = el('img', { className: 'tl-badge', alt: '', width: 40, height: 40 });
    img.onerror = () => img.replaceWith(letters());
    img.src = 'iconos/' + t.icono;
    return img;
  }

  function card(t, phase) {
    const alt = free(t) ? null : t.alternativas.map(byId).find(free);
    const a = el('a', { className: 'tl-card', href: app.url({ t: t.id }) }, el('span', { className: 'tl-head' }, badge(t), el('strong', { textContent: t.nombre })),
      el('span', { className: 'tl-use', textContent: t.usos[phase] }),
      el('span', { className: 'tl-meta' }, el('b', { className: free(t) ? 'free' : '', textContent: pay(t) }), el('span', { textContent: LEVEL[t.nivel] })));
    if (alt) a.append(el('span', { className: 'tl-alt', textContent: `Alternativa gratis: ${alt.nombre}` }));
    a.onclick = (e) => { if (app.plain(e)) { e.preventDefault(); app.go({ t: t.id }); } };
    return a;
  }
  // BOARD hace lo mismo que PureRef en esta fase, sin instalar nada
  function boardCard() {
    const a = el('a', { className: 'tl-card', href: '?ver=board' }, el('span', { className: 'tl-head' }, badge({ sigla: 'BO', color: '#3d7565' }), el('strong', { textContent: 'BOARD' })),
      el('span', { className: 'tl-use', textContent: 'El lienzo de esta web: junta imágenes de la biblioteca y tuyas sin instalar nada.' }),
      el('span', { className: 'tl-meta' }, el('b', { className: 'free', textContent: 'Gratis' }), el('span', { textContent: 'En esta web' })));
    a.onclick = (e) => { if (app.plain(e)) { e.preventDefault(); app.go({ ver: 'board' }); scrollTo(0, 0); } };
    return a;
  }
  function toggle(label, on, change, id) {
    const b = el('button', { type: 'button', textContent: label }); b.setAttribute('aria-pressed', on); b.dataset.k = id; b.onclick = () => app.go(change); return b;
  }
  function draw() {
    const fs = picked(), phase = data.fases.some((p) => p.id === app.get('fase')) ? app.get('fase') : '', key = fs.join() + '|' + phase;
    if (key === lastKey) return;
    lastKey = key;
    const had = $('tools-page').contains(document.activeElement) && document.activeElement.dataset.k;
    $('tl-phases').replaceChildren(...data.fases.map((p, i) => { const b = toggle('', phase === p.id, { fase: phase === p.id ? '' : p.id }, 'fase-' + p.id); b.append(el('small', { textContent: i + 1 }), p.nombre); return b; }));
    $('tl-filters').replaceChildren(...Object.entries(FILTERS).filter(([f]) => fs.includes(f) || data.herramientas.some((t) => passes(t, f))).map(([f, label]) => toggle(label, fs.includes(f), { f: (fs.includes(f) ? fs.filter((x) => x !== f) : [...fs, f]).join(',') }, f)));
    const some = data.herramientas.filter((t) => fits(t, fs)), seen = some.filter((t) => !phase || phase in t.usos);
    $('tl-list').replaceChildren(...data.fases.filter((p) => !phase || p.id === phase).map((p) => {
      // Primero las que son sobre todo de esta fase; después, las que también sirven
      const main = (t) => Object.keys(t.usos)[0] === p.id, list = some.filter((t) => p.id in t.usos).sort((a, b) => main(b) - main(a));
      if (!list.length) return '';
      return el('section', {}, el('h2', { textContent: p.nombre }), el('p', { textContent: p.texto }), el('div', { className: 'tl-grid' }, ...list.map((t) => card(t, p.id)), ...(p.id === 'ideas' ? [boardCard()] : [])));
    }));
    $('tl-count').textContent = seen.length === 1 ? '1 programa' : `${seen.length} programas`;
    $('tl-reset').hidden = !fs.length && !phase; $('tl-none').hidden = seen.length > 0;
    if (had) $('tools-page').querySelector(`[data-k="${had}"]`)?.focus();
  }

  function detail(t) {
    if (!t) { current = null; if (dialog.open) dialog.close(); return; }
    if (current !== t) {
      current = t;
      const link = (text, href, main) => el('a', { className: main ? 'source' : 'tl-link', href, target: '_blank', rel: 'noopener noreferrer', textContent: text });
      const points = (title, items, cls) => el('section', { className: cls }, el('h3', { textContent: title }), el('ul', {}, ...items.map((x) => el('li', { textContent: x }))));
      const uses = el('dl', {}, ...Object.entries(t.usos).flatMap(([p, text]) => [el('dt', { textContent: data.fases.find((x) => x.id === p).nombre }), el('dd', { textContent: text })]));
      const alts = el('div', { className: 'tl-alts' }, ...t.alternativas.map(byId).map((x) => {
        const b = el('button', { type: 'button' }, badge(x), el('span', {}, x.nombre, el('small', { textContent: pay(x) }))); b.onclick = () => app.go({ t: x.id }, true); return b;
      }));
      const mine = app.refs.filter((r) => r._tags.has(app.norm(t.nombre))).slice(0, 6);
      const body = [
        el('p', { className: 'tl-links' }, link('Web oficial', t.web, true), ...(t.aprende && t.aprende !== t.web ? [link('Aprender a usarlo', t.aprende)] : [])),
        el('div', { className: 'tl-two' }, ...t.bien.length ? [points('Destaca en', t.bien, 'good')] : [], ...t.mal.length ? [points('Ten en cuenta', t.mal, 'bad')] : []),
        el('section', {}, el('h3', { textContent: 'Para qué se usa' }), uses),
        el('section', { className: 'tl-facts' }, el('h3', { textContent: 'Precio, nivel y sistemas' }), el('p', { textContent: t.precio || pay(t) }), el('p', { textContent: `${LEVEL[t.nivel]} · ${t.sistemas.map((s) => OS[s]).join(', ')}` })),
      ];
      if (t.alternativas.length) body.push(el('section', {}, el('h3', { textContent: 'Alternativas' }), alts));
      if (mine.length) body.push(el('section', {}, el('h3', { textContent: 'En la biblioteca' }), el('div', { className: 'mini' }, ...mine.map((r) => app.tile(r)))));
      $('tl-name').replaceChildren(badge(t), t.nombre); $('tl-body').replaceChildren(...body);
      dialog.scrollTop = $('tl-body').scrollTop = 0;
    }
    if (!dialog.open) dialog.showModal();
  }
  const close = () => app.go({ t: '' });
  $('tl-close').onclick = close;
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('close', () => { if (app.get('ver') === 'tools' && app.get('t') && !app.get('r')) close(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  $('tl-reset').onclick = $('tl-reset2').onclick = () => { app.go({ f: '', fase: '' }); $('tl-filters').querySelector('button').focus(); };

  function show(on, a) {
    app = a; $('tools-page').hidden = !on;
    if (!on) { if (dialog.open) dialog.close(); current = null; return; }
    if (!data) {
      loading ||= fetch('data/herramientas.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((j) => { data = j; if (app.get('ver') === 'tools') show(true, app); }, (e) => { console.error(e); loading = null; $('tl-count').textContent = 'No se han podido cargar las herramientas. Recarga la página.'; });
      return;
    }
    draw();
    detail(app.get('r') ? null : byId(app.get('t')));
  }
  return { show };
})();
