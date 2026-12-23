/* Paletas: lo usan la web (BUiLD y parecidos) y el editor. */
window.Paleta = (() => {
  // OKLab: distancias parecidas a las que percibe el ojo
  function oklab(r, g, b) {
    [r, g, b] = [r, g, b].map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // Espacio de comparación: el tono pesa más que la luz, y los casi negros cuentan como un mismo color
  function space([L, a, b]) {
    const k = 1.206 / 1.03, t = k * L - .206, l = (t + Math.sqrt(t * t + .12 * k * L)) / 2, c = 1.5 * Math.min(1, Math.max(.25, l / .3));
    return [l * .75, a * c, b * c];
  }
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  /* Devuelve hasta n colores reales de la imagen, del más al menos importante. */
  function extract(img, n) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.min(1, 320 / Math.max(iw, ih)), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
    const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = cv.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, bins = new Map();
    const gap = (i, j) => Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]);
    let total = 0;
    for (let y = 0; y < h; y++) for (let u = 0; u < w; u++) {
      const i = (y * w + u) * 4;
      if (d[i + 3] < 128) continue;
      // En los bordes los colores se mezclan y salen tonos que no existen: cuentan mucho menos
      const edge = Math.max(gap(i - (u ? 4 : 0), i + (u < w - 1 ? 4 : 0)), gap(i - (y ? w * 4 : 0), i + (y < h - 1 ? w * 4 : 0)));
      const q = Math.max(.05, 1 / (1 + (edge / 60) ** 2)), key = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3, b = bins.get(key) || [0, 0, 0, 0];
      b[0] += d[i] * q; b[1] += d[i + 1] * q; b[2] += d[i + 2] * q; b[3] += q; total += q; bins.set(key, b);
    }
    const pts = [...bins.values()].map((b) => { const rgb = b.slice(0, 3).map((v) => Math.round(v / b[3])), lab = oklab(...rgb); return { rgb, lab, p: space(lab), n: b[3], near: Infinity }; });
    if (!pts.length) return [];
    // 1. Muchos grupos pequeños, para que un acento no se diluya en el color de al lado
    const seeds = [pts.reduce((a, b) => b.n > a.n ? b : a).p];
    while (seeds.length < Math.min(48, pts.length)) {
      let best = null, top = 0;
      for (const p of pts) { p.near = Math.min(p.near, dist(p.p, seeds.at(-1))); const s = p.near * p.n ** .4; if (s > top) { top = s; best = p; } }
      if (!best) break;
      seeds.push(best.p);
    }
    let groups;
    for (let turn = 0; turn < 8; turn++) {
      groups = seeds.map(() => []);
      for (const p of pts) { let g = 0, m = Infinity; for (let i = 0; i < seeds.length; i++) { const v = dist(p.p, seeds[i]); if (v < m) { m = v; g = i; } } groups[g].push(p); }
      groups.forEach((g, i) => { const t = g.reduce((s, p) => s + p.n, 0); if (t) seeds[i] = [0, 1, 2].map((c) => g.reduce((s, p) => s + p.p[c] * p.n, 0) / t); });
    }
    // 2. De cada grupo, su color más repetido (no la media, que sale apagada). Importa por superficie y por viveza
    const all = groups.filter((g) => g.length).map((g) => {
      const share = g.reduce((s, p) => s + p.n, 0) / total;
      let best = g[0], top = -1;
      for (const p of g) { let s = 0; for (const o of g) if (dist(p.p, o.p) < .025) s += o.n; s *= 1 + 3 * Math.hypot(p.lab[1], p.lab[2]); if (s > top) { top = s; best = p; } }
      return { ...best, share, score: share ** .4 * (.35 + 4 * Math.hypot(best.p[1], best.p[2]) / 1.5) };
    });
    // 3. Se eligen de uno en uno: importantes y distintos de los que ya están
    const out = [];
    for (let sep = n > 10 ? .07 : .1, min = .0005; out.length < n && sep > .012; sep *= .75, min /= 2) {
      for (;;) {
        let best = null, top = 0;
        for (const c of all) {
          if (c.share < min || out.includes(c)) continue;
          const far = Math.min(.3, ...out.map((o) => dist(o.p, c.p))), s = c.score * far;
          if (far >= sep && s > top) { top = s; best = c; }
        }
        if (!best || out.length >= n) break;
        out.push(best);
      }
    }
    return out.map((c) => ({ hex: '#' + c.rgb.map((v) => v.toString(16).padStart(2, '0')).join(''), light: c.lab[0] > .62, L: c.lab[0] }));
  }
  return { oklab, rgbOf, space, dist, extract };
})();
