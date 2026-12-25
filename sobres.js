/* C0LLECTIONs: packs temáticos que se abren. Datos en sobres/sobres.json; la categoría (cat) y el sobre abierto (s) viven en la URL. */
window.Sobres = (() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const GAP = 6, calm = matchMedia('(prefers-reduced-motion:reduce)');
  let app = null, packs = null, cats = [], loading = null, lastKey = null, tiles = [], width = 0, stop = null;

  const byId = (id) => packs?.find((p) => p.id === id);
  const list = (id) => byId(id)?.referencias || [];
  const find = (id) => packs?.flatMap((p) => p.referencias).find((r) => r.id === id);
  const count = (p) => p.referencias.length === 1 ? '1 imagen' : `${p.referencias.length} imágenes`;

  const about = (p, sep = ' · ') => [p.detalle, count(p)].filter(Boolean).join(sep);

  /* El dibujo es un solo SVG. Al rasgarse se ve dos veces, recortado por la misma línea dentada */
  function envelope(p) {
    const e = el('span', { className: 'pk-env' }, el('i', { className: 'pk-glow' }), el('span', { className: 'pk-tilt' }, el('i', { className: 'pk-body' }), el('i', { className: 'pk-strip' }), el('i', { className: 'pk-sheen' })));
    e.style.setProperty('--art', `url("${new URL(p.sobre, document.baseURI)}")`);
    e.style.setProperty('--glow', p.colors[0] || '#fff');
    e.setAttribute('aria-hidden', 'true');
    return e;
  }
  function card(p) {
    const env = envelope(p), a = el('a', { className: 'pk-card', href: app.url({ s: p.id }) }, env, el('strong', { textContent: p.nombre }), el('small', { textContent: about(p) }));
    a.dataset.s = p.id;
    a.setAttribute('aria-label', `Abrir el sobre ${p.nombre}. ${about(p, ', ')}`);
    // Las imágenes se piden al acercarse, para que estén listas al abrir
    a.onpointerenter = a.onfocus = () => { for (const r of p.referencias) new Image().src = r.thumb; a.onpointerenter = a.onfocus = null; };
    a.onpointermove = (e) => {
      if (e.pointerType === 'touch' || calm.matches) return;
      const r = a.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      env.style.setProperty('--ry', `${x * 22}deg`); env.style.setProperty('--rx', `${y * -14}deg`); env.style.setProperty('--shine', `${50 - x * 90}%`);
    };
    a.onpointerleave = () => { for (const k of ['--rx', '--ry', '--shine']) env.style.removeProperty(k); };
    a.onclick = (e) => {
      if (!app.plain(e)) return;
      e.preventDefault();
      const from = env.getBoundingClientRect();
      app.go({ s: p.id }); scrollTo(0, 0);
      $('pk-title').focus({ preventScroll: true });
      if (!calm.matches) open(p, from);
    };
    return a;
  }

  /* Apertura: el sobre va al centro, se rasga y las imágenes salen de él hasta su sitio. Un clic o una tecla la salta */
  function open(p, from) {
    stop?.();
    const env = envelope(p), back = el('i', { className: 'pk-back' }), layer = el('div', { className: 'pk-open' }, back, env), all = [];
    const k = Math.min(1.25, innerHeight * .72 / from.height), cx = innerWidth / 2, cy = innerHeight / 2;
    Object.assign(env.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    env.classList.add('torn'); document.body.append(layer);
    const run = (node, frames, delay, duration, easing = 'ease-out') => { const a = node.animate(frames, { delay, duration, easing, fill: 'both' }); all.push(a); return a; };
    const mid = `translate(${cx - from.left - from.width / 2}px,${cy - from.top - from.height / 2}px) scale(${k})`;
    run(env, [{ transform: 'none' }, { transform: mid }], 0, 380, 'cubic-bezier(.3,1.3,.5,1)');
    run(env.querySelector('.pk-tilt'), [0, -2, 2, -1.5, 0].map((d) => ({ transform: `rotate(${d}deg)` })), 330, 240, 'linear');
    run(env.querySelector('.pk-strip'), [{ transform: 'none', opacity: 1 }, { transform: 'translate(12%,-3%) rotate(9deg)', opacity: 1, offset: .4 }, { transform: 'translate(75%,-24%) rotate(42deg)', opacity: 0 }], 540, 480, 'cubic-bezier(.4,0,.7,1)');
    run(env.querySelector('.pk-glow'), [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.5)' }], 540, 380);
    run(back, [{ opacity: 1 }, { opacity: 0 }], 780, 380);
    run(env, [{ transform: mid, opacity: 1 }, { transform: `translateY(${innerHeight * .45}px) ${mid}`, opacity: 0 }], 860, 460, 'cubic-bezier(.5,0,.8,.5)').effect.updateTiming({ fill: 'forwards' });
    const mouth = cy - from.height * k * .38;
    let n = 0;
    for (const t of tiles) {
      const r = t.getBoundingClientRect();
      if (r.top > innerHeight) break;
      run(t, [{ opacity: 0, transform: `translate(${cx - r.left - r.width / 2}px,${mouth - r.top - r.height / 2}px) scale(.12)` }, { opacity: 1, offset: .3 }, { opacity: 1, transform: 'none' }], 760 + n++ * 45, 640, 'cubic-bezier(.2,.8,.2,1)');
    }
    const end = () => { if (stop !== end) return; stop = null; for (const a of all) a.cancel(); layer.remove(); removeEventListener('keydown', end); removeEventListener('wheel', end); };
    stop = end;
    layer.onclick = end; addEventListener('keydown', end); addEventListener('wheel', end, { passive: true });
    Promise.all(all.map((a) => a.finished)).then(end, () => {});
  }

  /* Filas justificadas: cada imagen entera, sin recortes. Elige los cortes de fila que dejan alturas más parecidas */
  function layout() {
    const grid = $('pk-grid'), W = grid.clientWidth, refs = list(app?.get('s'));
    if (!W || !tiles.length) return;
    const goal = W < 600 ? W / 2.3 : Math.min(300, Math.max(200, W / 5)), ratio = refs.map((r) => r.images[0].w / r.images[0].h), best = [{ cost: 0 }];
    for (let j = 1; j <= refs.length; j++) {
      best[j] = { cost: Infinity };
      for (let i = j - 1, sum = 0; i >= 0; i--) {
        sum += ratio[i];
        const n = j - i, big = refs.slice(i, j).some((r) => r.grande), h = (W - GAP * (n - 1)) / sum;
        if (big && n > 1) break;
        const cost = best[i].cost + (big ? 0 : ((h - goal) / goal) ** 2);
        if (cost < best[j].cost) best[j] = { cost, i, h };
      }
    }
    const rows = [];
    for (let j = refs.length; j > 0; j = best[j].i) {
      const row = el('div', {}, ...tiles.slice(best[j].i, j)); row.style.height = `${best[j].h}px`; rows.unshift(row);
    }
    tiles.forEach((t, i) => { t.style.flex = `${ratio[i]} 1 0`; });
    grid.replaceChildren(...rows);
  }
  new ResizeObserver(() => { const w = $('pk-grid').clientWidth; if (w && w !== width) { width = w; stop?.(); layout(); } }).observe($('pk-grid'));

  /* De la caja al estante: cada sobre sale de donde asomaba en la caja */
  function enter(c, box) {
    const from = new Map([...box.querySelectorAll('[data-pack]')].map((e) => [e.dataset.pack, e.getBoundingClientRect()]));
    app.go({ cat: c.id }); scrollTo(0, 0);
    $('pk-cat').focus({ preventScroll: true });
    if (calm.matches) return;
    [...$('pk-list').querySelectorAll('.pk-card')].forEach((a, i) => {
      const env = a.querySelector('.pk-env'), r = env.getBoundingClientRect(), f = from.get(a.dataset.s), timing = { delay: i * 60, duration: 560, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'backwards' };
      env.animate(f ? [{ transform: `translate(${f.left + f.width / 2 - r.left - r.width / 2}px,${f.top + f.height / 2 - r.top - r.height / 2}px) scale(${f.height / r.height})` }, { transform: 'none' }] : [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], timing);
      for (const t of a.querySelectorAll('strong,small')) t.animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, delay: 260 + i * 60, duration: 300 });
    });
  }

  function draw() {
    const p = byId(app.get('s')), cat = cats.find((c) => c.id === (p ? p.categoria : app.get('cat'))), key = p ? `s:${p.id}` : cat ? `c:${cat.id}` : '';
    if (key === lastKey) return;
    const before = lastKey; lastKey = key; stop?.();
    $('pk-home').hidden = !!(p || cat); $('pk-shelf').hidden = !!p || !cat; $('pk-in').hidden = !p;
    if (!p) {
      tiles = []; $('pk-grid').replaceChildren();
      if (!cat) {
        $('bx-list').replaceChildren(...cats.map((c) => Cajas.box(c, packs.filter((q) => q.categoria === c.id), { calm, href: app.url({ cat: c.id }), enter: (e, box) => { if (!app.plain(e)) return; e.preventDefault(); enter(c, box); } })));
        if (before?.startsWith('c:')) $('bx-list').querySelector(`[data-cat="${before.slice(2)}"]`)?.focus();
        return;
      }
      const mine = packs.filter((q) => q.categoria === cat.id);
      $('pk-cat').textContent = cat.nombre;
      $('pk-list').replaceChildren(...mine.length ? mine.map(card) : [el('p', { textContent: 'Todavía no hay sobres en esta categoría.' })]);
      if (before?.startsWith('s:')) $('pk-list').querySelector(`[data-s="${before.slice(2)}"]`)?.focus();
      return;
    }
    $('pk-all-name').textContent = cat ? cat.nombre : 'Todas las categorías';
    $('pk-title').textContent = p.nombre; $('pk-text').textContent = p.texto; $('pk-count').textContent = about(p);
    const hint = $('pk-hint'); hint.textContent = '';
    $('pk-pal').replaceChildren(...p.colors.map((c) => {
      const b = el('button', { type: 'button', title: `Copiar ${c}` }); b.style.background = c; b.setAttribute('aria-label', `Copiar ${c}`);
      b.onclick = () => navigator.clipboard.writeText(c).then(() => { hint.textContent = `${c} copiado`; }, () => { hint.textContent = c; });
      return b;
    }));
    tiles = p.referencias.map((r) => { const t = app.tile(r, true); t.firstChild.loading = 'eager'; if (r.grande) t.firstChild.src = r.images[0].src; t.style.backgroundColor = r.colors[0] || ''; return t; });
    layout(); width = $('pk-grid').clientWidth; layout();   // la segunda, ya con la barra de scroll puesta
  }
  $('pk-all').onclick = () => { app.go({ cat: byId(app.get('s'))?.categoria || '', s: '' }); scrollTo(0, 0); };
  $('pk-cats').onclick = () => { app.go({ cat: '' }); scrollTo(0, 0); };

  function show(on, a) {
    app = a; $('packs').hidden = !on;
    if (!on) { stop?.(); lastKey = null; return; }
    if (!packs) {
      loading ||= fetch('sobres/sobres.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((j) => { cats = j.categorias; packs = j.sobres.map((p) => ({ ...p, referencias: p.referencias.map(app.ready) })); app.refresh(); }, (e) => { console.error(e); loading = null; $('pk-msg').textContent = 'No se han podido cargar los sobres. Recarga la página.'; });
      return;
    }
    draw();
  }
  return { show, list, find };
})();
