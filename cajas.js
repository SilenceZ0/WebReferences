/* Cajas en 3D de C0LLECTIONs: una por categoría, con sus sobres dentro. El 3D es CSS (estilo.css, .bx); aquí van las piezas y el rótulo troquelado. */
window.Cajas = (() => {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const DEPTH = 5;   // capas del rótulo: le dan el grosor del cartón

  const PAD = ['..####....####..', '.##############.', '###.######..####', '##...#####..####', '###.####..######', '########..######', '################', '#####......#####', '####........####', '.##..........##.'];
  const pixels = PAD.flatMap((row, y) => [...row].map((c, x) => c === '#' ? `M${20 + x * 10} ${26 + y * 10}h10.3v10.3h-10.3z` : '')).join('');
  const burst = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, k = i % 2 ? .74 : i % 4 ? .92 : 1; return `${(100 + Math.cos(a) * 98 * k).toFixed(1)},${(70 + Math.sin(a) * 68 * k).toFixed(1)}`; }).join(' ');
  const stripes = [0, 1, 2, 3, 4].map((i) => `<path fill="#f4efe6" d="M${28 + i * 36} 28h18l-14 24h-18z"/>`).join('');

  /* Dibujos de 200×140 */
  const LOOK = {
    cine: { c: '#c8503c', t: '#fff8ee', size: 25, print: 'repeating-linear-gradient(90deg,#0000 0 2.4cqw,#1a0f0dcc 2.4cqw 5.4cqw,#0000 5.4cqw 7cqw) 0 2.6cqw/100% 3.4cqw no-repeat',
      art: `<path fill="#f4efe6" d="M14 54h172v82H14z"/><path stroke="#1f1d1d" stroke-width="3" fill="none" d="M26 82h148M78 82v42M126 82v42"/><g class="arm"><path fill="#1f1d1d" d="M14 28h172v24H14z"/>${stripes}<path fill="none" stroke="#f4efe6" stroke-width="3" d="M14 28h172v24H14z"/></g>` },
    comic: { c: '#e9e6df', t: '#161616', size: 15.5, text: 'Cómic/\nManga', print: 'linear-gradient(115deg,#e9e6df 62%,#e9e6df00 100%),radial-gradient(circle,#161616 34%,#0000 38%) 0 0/2.6cqw 2.6cqw',
      art: `<polygon fill="#161616" points="${burst}"/><polygon fill="#ffd23f" transform="translate(100 70) scale(.88) translate(-100 -70)" points="${burst}"/><path fill="#c8503c" stroke="#161616" stroke-width="4" stroke-linejoin="round" d="M88 28h30l-5 50H93zM91 88h24l-3 22H93z"/>` },
    videojuegos: { c: '#3f6fb5', t: '#fff', size: 10.6, print: 'conic-gradient(#ffffff2e 25%,#0000 0 50%,#ffffff2e 0 75%,#0000 0) 100% 0/7cqw 7cqw repeat-x',
      art: `<path fill="#f2f0ea" d="${pixels}"/><path fill="#1c2c47" d="M50 46h10v10h10v10h-10v10h-10v-10h-10v-10h10z"/><path fill="#c8503c" d="M120 46h20v20h-20z"/><path fill="#8fd3bd" d="M100 66h20v20h-20z"/>` },
    artistas: { c: '#8fd3bd', t: '#10231d', size: 16.5, print: 'linear-gradient(90deg,#c8503c 0 14cqw,#ffd23f 0 28cqw,#e9e6df 0 42cqw,#3f6fb5 0 56cqw,#1f1d1d 0) 0 0/100% 5cqw no-repeat',
      art: `<path fill="#d9a566" fill-rule="evenodd" d="M100 6C44 6 6 38 6 76c0 36 34 60 76 60 22 0 26-12 20-24-7-14 4-26 22-26h34c24 0 36-12 36-30C194 26 152 6 100 6ZM58 92a13 10 0 1 0 .1 0Z"/><circle cx="44" cy="62" r="13" fill="#c8503c"/><circle cx="78" cy="36" r="13" fill="#ffd23f"/><circle cx="120" cy="32" r="13" fill="#f4f1ea"/><circle cx="158" cy="54" r="13" fill="#3f6fb5"/>` },
  };
  const PLAIN = { c: '#8a8a8e', t: '#111', size: 11, print: 'none', art: '' };

  function box(cat, packs, { calm, href, enter }) {
    const look = LOOK[cat.id] || PLAIN, seen = packs.slice(0, 4), n = seen.length, gap = n > 1 ? 1 / (n - 1) : 0, width = n > 2 ? 34 : 28;
    const count = !packs.length ? 'Sin sobres todavía' : packs.length === 1 ? '1 sobre' : `${packs.length} sobres`;
    const face = (name, ...kids) => el('span', { className: name }, ...kids);
    const sign = face('bx-sign');
    if (look.art) sign.innerHTML = Array.from({ length: DEPTH }, (_, k) => `<svg viewBox="0 0 200 140" style="--k:${k}">${look.art}</svg>`).join('');
    const inside = seen.map((p, i) => {
      const s = face('bx-pack', el('i')), at = i * gap;   // el primero, delante y a la izquierda
      s.dataset.pack = p.id;
      const x = n > 1 ? (at - .5) * width : 0;
      for (const [k, v] of Object.entries({ '--art': `url("${new URL(p.sobre, document.baseURI)}")`, '--x': x, '--z': n > 1 ? 8 - at * 16 : 0, '--r': `${x * .22}deg`, '--i': i, '--wait': `${i * 40}ms` })) s.style.setProperty(k, v);
      return s;
    });
    const stage = face('bx-stage', face('bx-box', face('bx-floor'), face('bx-back'), sign, face('bx-side bx-l'), ...inside, face('bx-side bx-r'), face('bx-front', el('b', { textContent: look.text || cat.nombre }))));
    stage.setAttribute('aria-hidden', 'true');
    for (const [k, v] of Object.entries({ '--c': look.c, '--t': look.t, '--size': look.size, '--print': look.print })) stage.style.setProperty(k, v);
    const a = el('a', { className: `bx bx-${cat.id}`, href }, stage, el('small', { textContent: count }));
    a.dataset.cat = cat.id; a.setAttribute('aria-label', `${cat.nombre}. ${count}`);
    a.onpointermove = (e) => {
      if (e.pointerType === 'touch' || calm.matches) return;
      const r = a.getBoundingClientRect();
      stage.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 26}deg`); stage.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - .5) * -12}deg`);
    };
    a.onpointerleave = () => { for (const k of ['--rx', '--ry']) stage.style.removeProperty(k); };
    a.onclick = (e) => enter(e, a);
    return a;
  }
  return { box };
})();
