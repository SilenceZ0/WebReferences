/* Dibuja el envoltorio de un sobre (SVG de 400×600) alrededor de una foto, con los colores de esa foto. */
window.Envoltorio = (() => {
  const W = 400, H = 600;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
  const light = (h) => { const [r, g, b] = rgb(h); return .3 * r + .59 * g + .11 * b; };
  const vivid = (h) => { const c = rgb(h); return (Math.max(...c) - Math.min(...c)) * Math.min(1, light(h) / 70); };
  const range = (from, to, step) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

  // Lo más que se puede alejar: la foto llega hasta debajo de las dos bandas metalizadas (46 px cada una)
  const minZoom = (iw, ih) => Math.max(W / iw, (H - 90) / ih) / Math.max(W / iw, H / ih);

  /* Encuadre: x, y son el centro (0 a 1) y zoom 1 es la foto cubriendo justo el sobre */
  function frame(iw, ih, { x, y, zoom }) {
    const k = Math.max(W / iw, H / ih) * zoom, w = iw * k, h = ih * k;
    const cx = Math.min(w - W / 2, Math.max(W / 2, x * w)), cy = h < H ? h / 2 : Math.min(h - H / 2, Math.max(H / 2, y * h));
    return { left: W / 2 - cx, top: H / 2 - cy, w, h, x: cx / w, y: cy / h };
  }

  function svg(href, box, colors) {
    const list = colors.length ? colors : ['#888888'], main = [...list].sort((a, b) => vivid(b) - vivid(a))[0];
    const edge = mix(main, '#ffffff', .75), dark = mix(main, '#000000', .8), top = mix(main, '#000000', .5), bottom = mix(main, '#000000', .7);
    let seed = 7;   // siempre las mismas arrugas, para que la vista previa sea igual que el resultado
    const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };
    const teeth = range(8, 388, 10).map((x) => `L${x + 5} 2L${x + 10} 9`).join(''), teeth2 = range(8, 388, 10).map((x) => `L${395 - x} 598L${390 - x} 591`).join('');
    const shape = `M8 9${teeth}L392 9L392 46C386 120 389 200 388 300C389 400 386 480 392 554L392 591${teeth2}L8 591L8 554C14 480 11 400 12 300C11 200 14 120 8 46Z`;
    const ridge = range(8, 396, 7).map((x) => `<path d="M${x} 0V600" stroke="${edge}" stroke-opacity=".3"/><path d="M${x + 3} 0V600" stroke="${dark}" stroke-opacity=".42" stroke-width="1.6"/>`).join('');
    const folds = range(0, 28, 1).map((i) => { const up = i % 2, x = rnd(20, 380), y = up ? 48 : 552, l = rnd(18, 60) * (up ? 1 : -1); return `<path d="M${(x - 5).toFixed(1)} ${y}h10L${(x + rnd(-9, 9)).toFixed(1)} ${(y + l).toFixed(1)}Z" fill="${i % 3 ? edge : dark}" fill-opacity="${i % 3 ? .1 : .2}"/>`; }).join('');
    const stops = [[0, '#000', .55], [.05, edge, .42], [.11, '#fff', 0], [.27, edge, .1], [.38, '#fff', 0], [.85, '#fff', 0], [.95, edge, .28], [1, '#000', .6]].map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="800" height="1200">
<defs><clipPath id="c"><path d="${shape}"/></clipPath><linearGradient id="foil">${stops}</linearGradient><filter id="b"><feGaussianBlur stdDeviation="2.2"/></filter></defs>
<g clip-path="url(#c)"><rect width="400" height="600" fill="${bottom}"/>${href ? `<image x="${box.left}" y="${box.top}" width="${box.w}" height="${box.h}" preserveAspectRatio="none" href="${href}"/>` : ''}
<g filter="url(#b)">${folds}</g>
<svg width="400" height="46" viewBox="0 0 400 46"><rect width="400" height="46" fill="${top}" opacity=".6"/>${ridge}</svg>
<svg y="554" width="400" height="46" viewBox="0 554 400 46"><rect y="554" width="400" height="46" fill="${bottom}" opacity=".5"/>${ridge}</svg>
<path d="M0 47H400M0 553H400" stroke="${edge}" stroke-opacity=".5"/><path d="M0 49H400M0 551H400" stroke="${dark}" stroke-opacity=".5" stroke-width="2"/>
<rect width="400" height="600" fill="url(#foil)"/></g></svg>`;
  }

  /* SVG final: la foto va recortada y dentro del archivo, porque un SVG usado como imagen no puede cargar otras */
  function bake(img, crop, colors) {
    const b = frame(img.naturalWidth, img.naturalHeight, crop), c = Object.assign(document.createElement('canvas'), { width: 720, height: 1080 }), x = c.getContext('2d'), k = 720 / W;
    x.imageSmoothingQuality = 'high'; x.drawImage(img, b.left * k, b.top * k, b.w * k, b.h * k);
    return svg(c.toDataURL('image/jpeg', .87), { left: 0, top: 0, w: W, h: H }, colors);
  }
  return { W, H, minZoom, frame, svg, bake, vivid };
})();
