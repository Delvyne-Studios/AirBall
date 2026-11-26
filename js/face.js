/* ============================================================
   AIRBALL — FACE / HEAD RENDERER
   A tiny software 3D head: parametric skull height-field, per pixel
   lambert + specular + AO shading, then painted features (eyes,
   brows, lips), volumetric beard and layered hair on top.
   ============================================================ */
(function(){
  const AB = window.AB = window.AB || {};
  const U = AB.U;
  const TAU = U.TAU;
  const F = AB.Face = {};

  /* ------------------------------------------------------------------
     colour helpers (accept #hex, rgb() strings and rgb arrays)
     ------------------------------------------------------------------ */
  function hexRGB(c){
    if (Array.isArray(c)) return c;
    if (typeof c !== 'string') return [200, 150, 110];
    if (c[0] === '#'){
      let h = c.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const m = c.match(/-?\d+(\.\d+)?/g);
    if (m) return [+m[0], +m[1], +m[2]];
    return [200, 150, 110];
  }
  const rgba = (hex, a) => {
    const c = hexRGB(hex);
    return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  };
  const srgb = c => `rgb(${clamp(c[0], 0, 255) | 0},${clamp(c[1], 0, 255) | 0},${clamp(c[2], 0, 255) | 0})`;
  const lighten = (hex, p) => {
    const c = hexRGB(hex);
    return srgb([c[0] + (255 - c[0]) * p, c[1] + (255 - c[1]) * p, c[2] + (255 - c[2]) * p]);
  };
  const darken = (hex, p) => {
    const c = hexRGB(hex);
    return srgb([c[0] * (1 - p), c[1] * (1 - p), c[2] * (1 - p)]);
  };
  const mixHex = (a, b, t) => {
    const A = hexRGB(a), B = hexRGB(b);
    return srgb([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
  };

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const g1 = (u, cu, su) => { const x = (u - cu) / su; return Math.exp(-x * x); };
  const g2 = (u, v, cu, cv, su, sv) => {
    const x = (u - cu) / su, y = (v - cv) / sv;
    return Math.exp(-(x * x + y * y));
  };

  function hash2(x, y){
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y){
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi);
    const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, y){
    return vnoise(x, y) * .58 + vnoise(x * 2.13, y * 2.13) * .28 + vnoise(x * 4.7, y * 4.7) * .14;
  }
  function seeded(seed){
    let s = seed >>> 0;
    return function(){
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function strHash(str){
    let h = 2166136261;
    for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mixRGB(a, b, t){
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  /* ------------------------------------------------------------------
     head silhouette — half width as a function of v (0 = brow, 1 = chin)
     ------------------------------------------------------------------ */
  const WKEY = [
    [-1.02, 0.0], [-1.00, 0.18], [-0.975, 0.32], [-0.94, 0.45],
    [-0.895, 0.57], [-0.84, 0.675], [-0.775, 0.762], [-0.70, 0.822],
    [-0.60, 0.858], [-0.46, 0.872], [-0.30, 0.875], [-0.20, 0.873], [0.00, 0.864],
    [0.16, 0.852], [0.32, 0.826], [0.46, 0.786], [0.60, 0.724],
    [0.72, 0.656], [0.82, 0.574], [0.90, 0.478], [0.96, 0.360],
    [1.00, 0.238], [1.03, 0.0]
  ];

  function widthAt(v){
    const n = WKEY.length;
    if (v <= WKEY[0][0] || v >= WKEY[n - 1][0]) return 0;
    let i = 0;
    while (i < n - 2 && v > WKEY[i + 1][0]) i++;
    const p0 = WKEY[Math.max(0, i - 1)], p1 = WKEY[i], p2 = WKEY[i + 1], p3 = WKEY[Math.min(n - 1, i + 2)];
    const t = (v - p1[0]) / (p2[0] - p1[0] || 1);
    const t2 = t * t, t3 = t2 * t;
    /* Catmull-Rom keeps the derivative continuous, so the shading has no
       contour bands where the profile keys meet */
    const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
    return y > 0 ? y : 0;
  }

  /* per-player face proportions (fallbacks keep every model consistent) */
  function faceSpec(d){
    const f = d.face || {};
    const build = (d.body && d.body.build) || 1;
    return {
      w: f.w != null ? f.w : (0.94 + (build - 1) * 0.14),
      jaw: f.jaw != null ? f.jaw : (1 + (build - 1) * 0.30),
      len: f.len != null ? f.len : (0.99 + (build - 1) * 0.10),
      eye: f.eye != null ? f.eye : 1,
      nose: f.nose != null ? f.nose : 1,
      lip: f.lip != null ? f.lip : 1,
      brow: f.brow != null ? f.brow : 1
    };
  }

  /* depth field of the face at (u,v). returns h (z, relative to R) */
  function heightAt(u, v, sp){
    const aw = widthAt(v);
    if (aw <= 0) return -9;
    const jawK = 1 + (sp.jaw - 1) * smooth((v - 0.20) / 0.7);
    const a = aw * sp.w * jawK;
    const q = Math.abs(u) / a;
    let h = Math.pow(Math.max(0, 1 - q * q), 0.50) * 0.52;

    const nz = sp.nose;
    /* brow ridge */
    h += 0.075 * Math.exp(-((((v + 0.315) / 0.105) ** 2))) * Math.exp(-((u / 0.66) * (u / 0.66)));
    /* brow inner ridge (glabella) */
    h += 0.026 * g2(u, v, 0, -0.30, 0.11, 0.09);
    /* nose bridge -> tip */
    const bridge = clamp((v + 0.20) / 0.66, 0, 1);
    if (v > -0.16 && v < 0.46){
      const bw = 0.050 + bridge * 0.050;
      h += 0.130 * nz * Math.exp(-((u / bw) * (u / bw))) * Math.sin(Math.PI * clamp(bridge, 0, 1) * 0.92);
    }
    h += 0.150 * nz * g2(u, v, 0, 0.315, 0.092, 0.066);
    h += 0.058 * nz * g2(u, v, -0.128, 0.335, 0.048, 0.032);
    h += 0.058 * nz * g2(u, v, 0.128, 0.335, 0.048, 0.032);
    /* nostrils carved */
    h -= 0.038 * g2(u, v, -0.100, 0.368, 0.034, 0.022);
    h -= 0.038 * g2(u, v, 0.100, 0.368, 0.034, 0.022);
    /* cheekbones */
    h += 0.055 * g2(u, v, -0.52, 0.12, 0.25, 0.21);
    h += 0.055 * g2(u, v, 0.52, 0.12, 0.25, 0.21);
    /* cheek hollows */
    h -= 0.038 * g2(u, v, -0.48, 0.42, 0.20, 0.18);
    h -= 0.038 * g2(u, v, 0.48, 0.42, 0.20, 0.18);
    /* eye sockets */
    h -= 0.065 * g2(u, v, -0.325, -0.075, 0.185, 0.135);
    h -= 0.065 * g2(u, v, 0.325, -0.075, 0.185, 0.135);
    /* temples */
    h -= 0.032 * g2(u, v, -0.66, -0.46, 0.20, 0.20);
    h -= 0.032 * g2(u, v, 0.66, -0.46, 0.20, 0.20);
    /* mouth: upper + lower lip volume */
    const lp = sp.lip;
    h += 0.040 * lp * g2(u, v, 0, 0.525, 0.175, 0.038);
    h += 0.052 * lp * g2(u, v, 0, 0.608, 0.150, 0.045);
    h -= 0.040 * g2(u, v, 0, 0.568, 0.205, 0.014);
    /* philtrum */
    h -= 0.020 * g2(u, v, 0, 0.462, 0.030, 0.050);
    /* nasolabial folds */
    h -= 0.040 * g2(u, v, -0.275, 0.45, 0.080, 0.145);
    h -= 0.040 * g2(u, v, 0.275, 0.45, 0.080, 0.145);
    /* chin + mental crease */
    h += 0.048 * g2(u, v, 0, 0.865, 0.215, 0.120);
    h -= 0.034 * g2(u, v, 0, 0.735, 0.190, 0.048);
    /* forehead curve */
    h += 0.020 * g2(u, v, 0, -0.56, 0.46, 0.22);
    return h;
  }

  /* ------------------------------------------------------------------
     beard field (0..1) — hugs the jawline instead of a floating blob
     ------------------------------------------------------------------ */
  function beardField(u, v, style, sp){
    if (!style || style === 'none') return 0;
    /* cheap early outs before the gaussian work */
    if (v < -0.30) return 0;
    const au = Math.abs(u);

    /* Moustache sits ABOVE the upper lip and is split by the philtrum. */
    const moust = Math.max(0,
      g2(u, v, 0, 0.462, 0.175, 0.026) - 0.62 * g2(u, v, 0, 0.462, 0.022, 0.022));
    /* Small soul patch under the lower lip. */
    const soul = g2(u, v, 0, 0.700, 0.050, 0.026);
    /* Hard clearance so beard/moustache never paint over the lips. */
    const lipClear = 1 - clamp(g2(u, v, 0, 0.585, 0.150, 0.052) * 1.25, 0, 0.97);

    if (style === 'mj_mustache'){
      return clamp((moust * 1.35 + soul * .35) * lipClear, 0, 1);
    }
    if (style === 'goatee'){
      /* a chin strap that wraps the jaw, not a floating disc */
      const t0 = clamp(au / (0.34 * sp.jaw), 0, 1);
      const jawTop = 0.62 - 0.15 * t0;
      const strap = clamp((v - jawTop) / 0.10, 0, 1) * clamp((1.0 - v) / 0.10, 0, 1)
                  * clamp((0.38 * sp.jaw - au) / 0.08, 0, 1);
      const chin = smooth(strap * 1.4);
      /* sideburn: a narrow strip just in front of the ear, not a cheek band */
      const sideburn = smooth(clamp((au - 0.66) / 0.10, 0, 1)) * smooth(clamp((0.88 - au) / 0.10, 0, 1))
        * smooth(clamp((0.24 - v) / 0.15, 0, 1)) * smooth(clamp((v + 0.08) / 0.16, 0, 1));
      return clamp((chin + sideburn * 0.55 + moust * 1.20 + soul * .85) * lipClear, 0, 1);
    }

    /* Upper edge of the beard: low in the middle (just under the moustache)
       and rising toward the jaw as it goes out, never climbing the cheeks. */
    let top;
    if (style === 'full_beard') top = 0.360 - 0.50 * Math.pow(au, 1.4);
    else if (style === 'short_beard') top = 0.440 - 0.36 * Math.pow(au, 1.4);
    else top = 0.520 - 0.22 * Math.pow(au, 1.4); /* stubble */

    let m = smooth(clamp((v - top) / 0.13, 0, 1));
    if (m > 0){
      /* fade toward the ears so the edge looks natural */
      m *= smooth(clamp((widthAt(v) * sp.w - au) / 0.10, 0, 1));
      /* thin sideburn strip in front of the ear */
      if (style !== 'stubble'){
        const sb = smooth(clamp((au - 0.60) / 0.13, 0, 1))
          * smooth(clamp((0.36 - v) / 0.18, 0, 1))
          * smooth(clamp((v + 0.16) / 0.16, 0, 1));
        m = Math.max(m, sb * 0.9);
      }
    }
    const base = style === 'stubble' ? 0.58 : 1.0;
    return clamp((m * base + moust * (style === 'stubble' ? .55 : .92) + soul * m * .6) * lipClear, 0, 1);
  }

  /* ------------------------------------------------------------------
     lights
     ------------------------------------------------------------------ */
  const LX = -0.78, LY = -0.40, LZ = 0.48;
  const LLEN = Math.hypot(LX, LY, LZ);
  const LNX = LX / LLEN, LNY = LY / LLEN, LNZ = LZ / LLEN;
  const L2X = 0.62, L2Y = 0.12, L2Z = 0.55;
  const L2LEN = Math.sqrt(L2X * L2X + L2Y * L2Y + L2Z * L2Z);
  const L2NX = L2X / L2LEN, L2NY = L2Y / L2LEN, L2NZ = L2Z / L2LEN;

  /* ------------------------------------------------------------------
     raster pass — skin, beard mass, lighting
     ------------------------------------------------------------------ */
  function renderSkin(R, ry, d, sp, opt){
    const padX = Math.ceil(R * 1.20), padY = Math.ceil(ry * 1.20);
    const off = U.mkCanvas(padX * 2, padY * 2);
    const octx = off.getContext('2d');
    const img = octx.createImageData(padX * 2, padY * 2);
    const data = img.data;

    const cv = document.createElement('canvas');
    cv.width = padX * 2; cv.height = padY * 2;
    const cctx = cv.getContext('2d');

    const base = hexRGB(d.skin);
    const shade = hexRGB(d.skinShade);
    const light = hexRGB(d.skinLight);
    const deep = [shade[0] * 0.58, shade[1] * 0.55, shade[2] * 0.54];
    const bc0 = hexRGB(d.beard || (d.hair && d.hair.color) || '#1c1410');
    /* lift the beard tone a touch so it reads as hair, not a shadow */
    const bc = [Math.min(255, bc0[0] * 1.35 + 10), Math.min(255, bc0[1] * 1.30 + 9), Math.min(255, bc0[2] * 1.24 + 8)];
    const bLight = [Math.min(255, bc[0] * 2.4 + 46), Math.min(255, bc[1] * 2.3 + 42), Math.min(255, bc[2] * 2.2 + 38)];
    const beardStyle = d.facial || 'none';
    const hcol = hexRGB((d.hair && d.hair.color) || '#1a120e');
    const hlit = hexRGB((d.hair && d.hair.light) || '#3a2a20');
    const hairStyle = (d.hair && d.hair.style) || 'buzz';
    const step = 1 / R;                 // one pixel in u units
    const stepV = 1 / ry;

    const GW = padX * 2, GH = padY * 2;
    /* evaluate the height field once, then take normals from the grid */
    const hg = new Float32Array(GW * GH);
    for (let py = 0; py < GH; py++){
      const v = (py - padY) * stepV;
      if (widthAt(v) <= 0) continue;
      for (let px = 0; px < GW; px++){
        hg[py * GW + px] = heightAt((px - padX) * step, v, sp);
      }
    }

    for (let py = 0; py < GH; py++){
      const v = (py - padY) * stepV;
      const wOverride = widthAt(v);
      if (wOverride <= 0) continue;
      for (let px = 0; px < GW; px++){
        const u = (px - padX) * step;
        const a = wOverride * sp.w * (1 + (sp.jaw - 1) * smooth((v - 0.20) / 0.7));
        const q = Math.abs(u) / a;
        if (q >= 1.02) continue;

        const idxH = py * GW + px;
        const h = hg[idxH];
        if (h < -1) continue;

        /* normals from neighbouring height samples */
        const hL = px > 0 ? hg[idxH - 1] : h;
        const hR = px < GW - 1 ? hg[idxH + 1] : h;
        const hU = py > 0 ? hg[idxH - GW] : h;
        const hD = py < GH - 1 ? hg[idxH + GW] : h;
        const nx = -(hR - hL) / (2 * step), ny = -((hD - hU) / (2 * stepV)) * (R / ry), nzl = 1;
        const nl = Math.sqrt(nx * nx + ny * ny + 1);
        const NX = nx / nl, NY = ny / nl, NZ = nzl / nl;

        let diff = NX * LNX + NY * LNY + NZ * LNZ;
        diff = diff < 0 ? 0 : (diff > 1 ? 1 : diff);
        const fill = clamp(NX * L2NX + NY * L2NY + NZ * L2NZ, 0, 1);

        /* cavity / ambient occlusion from carved areas */
        const cavity = clamp((0.60 - h) * 2.2, 0, 1);
        const ao = (0.62 + 0.44 * clamp(h / 0.62, 0, 1)) * (1 - 0.40 * cavity);

        /* skin ramp spread across the real range of the diffuse term */
        const t = clamp(((diff - 0.20) / 0.78) * ao, 0, 1);
        let r, g, b;
        if (t < 0.33){
          const k = smooth(t / 0.33);
          r = deep[0] + (shade[0] - deep[0]) * k;
          g = deep[1] + (shade[1] - deep[1]) * k;
          b = deep[2] + (shade[2] - deep[2]) * k;
        } else if (t < 0.74){
          const k = smooth((t - 0.33) / 0.41);
          r = shade[0] + (base[0] - shade[0]) * k;
          g = shade[1] + (base[1] - shade[1]) * k;
          b = shade[2] + (base[2] - shade[2]) * k;
        } else {
          const k = smooth(Math.min(1, (t - 0.74) / 0.26));
          r = base[0] + (light[0] - base[0]) * k * 0.9;
          g = base[1] + (light[1] - base[1]) * k * 0.9;
          b = base[2] + (light[2] - base[2]) * k * 0.9;
        }
        const warm = g2(u, v, 0, 0.32, 0.30, 0.34) * 0.45
                   + g2(u, v, -0.66, 0.05, 0.20, 0.30) * 0.30
                   + g2(u, v, 0.66, 0.05, 0.20, 0.30) * 0.30;

        /* fill light (cool bounce from arena) */
        const fk = fill * 0.16;
        r += (60 - r) * fk * 0.25;
        g += (95 - g) * fk * 0.25;
        b += (130 - b) * fk * 0.25;

        /* subsurface warmth */
        const ss = warm * (0.10 + 0.18 * (1 - diff));
        r += (base[0] + 40) * ss * 0.55;
        g += base[1] * ss * 0.28;
        b += base[2] * ss * 0.18;

        /* broad skin sheen + tight specular */
        const vx = 0, vy = 0, vz = 1;
        let Hx = LNX, Hy = LNY, Hz = LNZ + 1;
        const hl = Math.sqrt(Hx * Hx + Hy * Hy + Hz * Hz);
        Hx /= hl; Hy /= hl; Hz /= hl;
        const nh = clamp(NX * Hx + NY * Hy + NZ * Hz, 0, 1);
        const n2 = nh * nh, n4 = n2 * n2, n8 = n4 * n4;
        const spec = n8 * n8 * n8 * n8 * n4 * n2 * 0.72 + n8 * nh * 0.13;
        r += (light[0] - r) * spec;
        g += (light[1] - g) * spec;
        b += (light[2] - b) * spec;

        /* fine skin grain (only where it can actually be seen) */
        if (R > 70){
          const grain = (vnoise(u * 52 + 3, v * 52 + 7) - 0.5) * 0.08;
          r *= 1 + grain; g *= 1 + grain; b *= 1 + grain;
          if (vnoise(u * 150, v * 150) > 0.88){ r *= 0.965; g *= 0.963; b *= 0.962; }
        }

        /* ---- beard mass ---- */
        const bf = beardField(u, v, beardStyle, sp);
        if (bf > 0.001){
          const strands = 0.62 + 0.38 * (vnoise(u * 110 + 3, v * 110 + 11) * .6 + vnoise(u * 47, v * 53) * .4);
          const bd = clamp(bf * strands * (beardStyle === 'stubble' ? 0.62 : 1.0), 0, 1);
          const hairLit = clamp(0.30 + 0.95 * Math.sqrt(diff), 0, 1.35);
          let br = bc[0] * (0.42 + hairLit * 0.72);
          let bg = bc[1] * (0.42 + hairLit * 0.72);
          let bb = bc[2] * (0.42 + hairLit * 0.72);
          const hiMask = nh * nh * nh * 0.5;
          br += (bLight[0] - br) * hiMask * 0.35;
          bg += (bLight[1] - bg) * hiMask * 0.35;
          bb += (bLight[2] - bb) * hiMask * 0.35;
          const aMix = bd * (beardStyle === 'stubble' ? 0.36 : beardStyle === 'full_beard' ? 0.96 : 0.88);
          /* keep a little of the lit skin in the mix so the beard blends */
          const bl = 0.22;
          br = br * (1 - bl) + r * bl;
          bg = bg * (1 - bl) + g * bl;
          bb = bb * (1 - bl) + b * bl;
          r = r + (br - r) * aMix;
          g = g + (bg - g) * aMix;
          b = b + (bb - b) * aMix;
        }

        /* ---- hair mass (shaded with the same normals) ---- */
        const hf = hairField(u, v, hairStyle, sp);
        if (hf > 0.01){
          const sh = 0.22 + 0.95 * Math.sqrt(diff);
          let hr = hcol[0] * (0.30 + sh * 0.80);
          let hg2 = hcol[1] * (0.30 + sh * 0.80);
          let hb2 = hcol[2] * (0.30 + sh * 0.80);
          const sheen = n8 * n2 * 0.85 + 0.16;
          hr += (hlit[0] - hr) * sheen;
          hg2 += (hlit[1] - hg2) * sheen;
          hb2 += (hlit[2] - hb2) * sheen;
          const mixA = clamp(hf * 1.02, 0, 0.93);
          r += (hr - r) * mixA;
          g += (hg2 - g) * mixA;
          b += (hb2 - b) * mixA;
        }

        /* silhouette falloff / anti-alias */
        const alpha = clamp((1 - q) * a * R * 0.85, 0, 1);
        const idx = idxH * 4;
        data[idx] = clamp(r, 0, 255);
        data[idx + 1] = clamp(g, 0, 255);
        data[idx + 2] = clamp(b, 0, 255);
        data[idx + 3] = alpha * 255;
      }
    }
    cctx.putImageData(img, 0, 0);
    return { canvas: cv, padX, padY };
  }

  /* ------------------------------------------------------------------
     painted features
     ------------------------------------------------------------------ */
  function drawEar(ctx, R, ry, d, s){
    /* sits mostly outside the head silhouette so it reads as an ear */
    const cx = s * 0.925 * R, cy = 0.020 * ry;
    const ew = 0.118 * R, eh = 0.225 * R;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, 1);

    /* outer shell — lit from the top-left like the face */
    ctx.beginPath();
    ctx.moveTo(-ew * .70, -eh * .80);
    ctx.bezierCurveTo(ew * .55, -eh * .92, ew * .95, -eh * .30, ew * .86, eh * .18);
    ctx.bezierCurveTo(ew * .78, eh * .62, ew * .26, eh * .96, -ew * .22, eh * .74);
    ctx.bezierCurveTo(-ew * .48, eh * .52, -ew * .66, -eh * .46, -ew * .70, -eh * .80);
    ctx.closePath();
    const g = ctx.createLinearGradient(-ew * .8, -eh * .8, ew * .5, eh * .8);
    g.addColorStop(0, lighten(d.skin, .04));
    g.addColorStop(.5, d.skin);
    g.addColorStop(1, darken(d.skin, .22));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(d.skinShade, .35);
    ctx.lineWidth = Math.max(.6, R * .009);
    ctx.stroke();

    /* helix rim */
    ctx.beginPath();
    ctx.moveTo(-ew * .34, -eh * .72);
    ctx.bezierCurveTo(ew * .42, -eh * .80, ew * .74, -eh * .22, ew * .66, eh * .16);
    ctx.bezierCurveTo(ew * .58, eh * .50, ew * .20, eh * .74, -ew * .06, eh * .54);
    ctx.strokeStyle = rgba(d.skinShade, .55);
    ctx.lineWidth = Math.max(.8, R * .015);
    ctx.stroke();
    /* antihelix inner ridge */
    ctx.beginPath();
    ctx.moveTo(ew * .02, -eh * .48);
    ctx.bezierCurveTo(ew * .34, -eh * .52, ew * .42, -eh * .02, ew * .34, eh * .20);
    ctx.strokeStyle = rgba(d.skinLight, .34);
    ctx.lineWidth = Math.max(.7, R * .013);
    ctx.stroke();
    /* concha shadow */
    ctx.beginPath();
    ctx.ellipse(ew * .02, eh * .02, ew * .26, eh * .34, .08, 0, TAU);
    ctx.fillStyle = rgba(d.skinShade, .20);
    ctx.fill();
    /* lobe */
    ctx.beginPath();
    ctx.ellipse(ew * .06, eh * .56, ew * .34, eh * .20, .08, 0, TAU);
    ctx.fillStyle = rgba(lighten(d.skin, .04), .95);
    ctx.fill();
    if (d.earring){
      ctx.beginPath();
      ctx.arc(-ew * .04, eh * .84, R * .020, 0, TAU);
      ctx.fillStyle = '#f2d27a';
      ctx.fill();
    }
    /* shadow where the ear meets the skull */
    ctx.beginPath();
    ctx.ellipse(-ew * .72, eh * .02, ew * .28, eh * .55, 0, 0, TAU);
    ctx.fillStyle = rgba(d.skinShade, .22);
    ctx.fill();
    ctx.restore();
  }

  function drawEye(ctx, R, ry, d, sp, s, opt){
    const ex = s * 0.320 * R * (0.98 + (sp.eye - 1) * 0.45), ey = -0.058 * ry;
    const ew = 0.205 * R * (0.96 + (sp.eye - 1) * 0.30), eh = 0.095 * R;
    const skin = d.skin;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(s, 1);

    /* socket shading + tear trough */
    let g = ctx.createRadialGradient(0, 0, ew * .2, 0, eh * .1, ew * 1.55);
    g.addColorStop(0, rgba(d.skinShade, .30));
    g.addColorStop(1, rgba(d.skinShade, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, eh * .05, ew * 1.5, eh * 1.65, 0, 0, TAU);
    ctx.fill();

    /* sclera */
    ctx.beginPath();
    ctx.moveTo(-ew, eh * .06);
    ctx.bezierCurveTo(-ew * .52, -eh * .92, ew * .52, -eh * .98, ew, -eh * .10);
    ctx.bezierCurveTo(ew * .50, eh * .96, -ew * .45, eh * .92, -ew, eh * .06);
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, -eh, 0, eh);
    sg.addColorStop(0, '#e6dccf');
    sg.addColorStop(.5, '#f4ede3');
    sg.addColorStop(1, '#d8c8b8');
    ctx.fillStyle = sg;
    ctx.fill();

    /* iris + pupil, clipped to the eye opening */
    ctx.save();
    ctx.clip();
    const irisR = 0.104 * R;
    const irisX = ew * .02, irisY = -eh * .02;
    const ig = ctx.createRadialGradient(irisX - irisR * .25, irisY - irisR * .3, irisR * .1, irisX, irisY, irisR);
    const eyeCol = d.eyes || '#3a2415';
    ig.addColorStop(0, lighten(eyeCol, .38));
    ig.addColorStop(.55, eyeCol);
    ig.addColorStop(.88, darken(eyeCol, .5));
    ig.addColorStop(1, darken(eyeCol, .72));
    ctx.beginPath();
    ctx.arc(irisX, irisY, irisR, 0, TAU);
    ctx.fillStyle = ig;
    ctx.fill();
    /* limbal ring */
    ctx.beginPath();
    ctx.arc(irisX, irisY, irisR * .97, 0, TAU);
    ctx.strokeStyle = rgba(darken(eyeCol, .8), .55);
    ctx.lineWidth = Math.max(.8, irisR * .16);
    ctx.stroke();
    /* pupil */
    ctx.beginPath();
    ctx.arc(irisX, irisY, irisR * .42, 0, TAU);
    ctx.fillStyle = '#070605';
    ctx.fill();
    /* catchlights */
    ctx.beginPath();
    ctx.arc(irisX - irisR * .34, irisY - irisR * .36, irisR * .26, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(irisX + irisR * .34, irisY + irisR * .30, irisR * .12, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.fill();
    /* shadow cast by the upper lid */
    const lg = ctx.createLinearGradient(0, -eh, 0, eh * .2);
    lg.addColorStop(0, 'rgba(30,14,6,.42)');
    lg.addColorStop(1, 'rgba(30,14,6,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(-ew, -eh, ew * 2, eh * 1.3);
    ctx.restore();

    /* upper lid: skin shelf hooding the eye */
    ctx.beginPath();
    ctx.moveTo(-ew * 1.02, eh * .08);
    ctx.bezierCurveTo(-ew * .52, -eh * 1.00, ew * .52, -eh * 1.06, ew * 1.02, -eh * .12);
    ctx.lineTo(ew * .80, -eh * .46);
    ctx.bezierCurveTo(ew * .40, -eh * .72, -ew * .42, -eh * .68, -ew * .88, -eh * .02);
    ctx.closePath();
    ctx.fillStyle = rgba(darken(skin, .07), .82);
    ctx.fill();

    /* lash line — thin at the inner corner, heavier at the outer */
    ctx.beginPath();
    ctx.moveTo(-ew * .96, eh * .04);
    ctx.bezierCurveTo(-ew * .50, -eh * .88, ew * .50, -eh * .96, ew * .98, -eh * .12);
    ctx.strokeStyle = 'rgba(26,13,7,.78)';
    ctx.lineWidth = Math.max(.8, R * .013);
    ctx.lineCap = 'round';
    ctx.stroke();
    /* inner corner caruncle */
    ctx.beginPath();
    ctx.ellipse(-ew * .96, eh * .02, R * .011, R * .008, 0, 0, TAU);
    ctx.fillStyle = 'rgba(198,120,110,.55)';
    ctx.fill();
    /* lower lid light */
    ctx.beginPath();
    ctx.moveTo(-ew * .88, eh * .20);
    ctx.bezierCurveTo(-ew * .42, eh * .84, ew * .5, eh * .86, ew * .94, eh * .04);
    ctx.strokeStyle = rgba(d.skinLight, .30);
    ctx.lineWidth = Math.max(.7, R * .012);
    ctx.stroke();
    /* eyelid crease */
    ctx.beginPath();
    ctx.moveTo(-ew * .74, -eh * .78);
    ctx.bezierCurveTo(-ew * .26, -eh * 1.48, ew * .54, -eh * 1.30, ew * .94, -eh * .52);
    ctx.strokeStyle = rgba(d.skinShade, .40);
    ctx.lineWidth = Math.max(.7, R * .013);
    ctx.stroke();
    ctx.restore();
  }

  function drawBrow(ctx, R, ry, d, sp, s){
    const bx = s * 0.300 * R, by = -0.174 * ry;
    const bw = 0.168 * R * (0.94 + sp.brow * .12), bh = 0.017 * R;
    const col = d.brows || '#181210';
    const rnd = seeded(strHash((d.id || 'x') + 'brow'));
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(s, 1);
    /* brow shadow on the skin */
    ctx.beginPath();
    ctx.moveTo(-bw, bh * 1.6);
    ctx.quadraticCurveTo(-bw * .1, -bh * .5, bw, bh * 1.3);
    ctx.strokeStyle = rgba(d.skinShade, .24);
    ctx.lineWidth = bh * 2.2;
    ctx.stroke();

    /* brow body: tapered along an arch, thinner at the tail */
    const browY = t => (Math.sin(Math.pow(t, .75) * Math.PI) * bh * .75) - bh * .35 + t * bh * .55;
    ctx.beginPath();
    ctx.moveTo(-bw, bh * .35);
    for (let i = 1; i <= 12; i++){
      const t = i / 12;
      ctx.lineTo(-bw + t * bw * 2, browY(t) - bh * (1 - t * .45) * .55);
    }
    for (let i = 12; i >= 0; i--){
      const t = i / 12;
      ctx.lineTo(-bw + t * bw * 2, browY(t) + bh * (1 - t * .55) * .5);
    }
    ctx.closePath();
    ctx.fillStyle = rgba(col, .70);
    ctx.fill();

    /* individual hairs drawn over the body */
    ctx.lineCap = 'round';
    const n = Math.max(18, Math.round(70 * (R / 200)));
    for (let i = 0; i < n; i++){
      const t = rnd();
      const x = -bw + t * bw * 2;
      const y0 = browY(t) + (rnd() - .5) * bh * .9;
      const len = bh * (.7 + rnd() * 1.1);
      const lean = (rnd() - .3) * bh * .7;
      ctx.beginPath();
      ctx.moveTo(x, y0 - len * .3);
      ctx.quadraticCurveTo(x + lean * .7, y0 + len * .25, x + lean + bw * .06, y0 + len * .6);
      ctx.strokeStyle = rgba(col, .35 + rnd() * .5);
      ctx.lineWidth = Math.max(.5, R * (.004 + rnd() * .006));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMouth(ctx, R, ry, d, sp, opt){
    const my = 0.578 * ry;
    const mw = 0.250 * R * sp.lip;
    const open = opt.mouth || 0;
    const skin = d.skin;
    const lipCol = mixHex(d.skinShade, '#9a4038', .58);
    ctx.save();

    /* shadow under the lower lip */
    let g = ctx.createRadialGradient(0, my + R * .075, R * .01, 0, my + R * .075, R * .12);
    g.addColorStop(0, rgba(d.skinShade, .45));
    g.addColorStop(1, rgba(d.skinShade, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, my + R * .075, R * .17, R * .06, 0, 0, TAU);
    ctx.fill();

    /* mouth cavity */
    if (open > 0.02){
      ctx.beginPath();
      ctx.moveTo(-mw, my);
      ctx.quadraticCurveTo(0, my + R * .012 + open * R * .05, mw, my);
      ctx.quadraticCurveTo(0, my + open * R * .085, -mw, my);
      ctx.fillStyle = '#2a0e0c';
      ctx.fill();
    }

    /* philtrum shadow */
    let pg = ctx.createLinearGradient(0, my - R * .09, 0, my - R * .015);
    pg.addColorStop(0, rgba(d.skinShade, 0));
    pg.addColorStop(1, rgba(d.skinShade, .28));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(0, my - R * .055, R * .045, R * .045, 0, 0, TAU);
    ctx.fill();

    /* upper lip with cupid's bow */
    ctx.beginPath();
    ctx.moveTo(-mw, my);
    ctx.bezierCurveTo(-mw * .70, my - R * .026, -mw * .38, my - R * .022, -mw * .16, my - R * .008);
    ctx.quadraticCurveTo(-mw * .055, my + R * .005, 0, my - R * .003);
    ctx.quadraticCurveTo(mw * .055, my + R * .005, mw * .16, my - R * .008);
    ctx.bezierCurveTo(mw * .38, my - R * .022, mw * .70, my - R * .026, mw, my);
    ctx.quadraticCurveTo(0, my + R * (.010 + open * .05), -mw, my);
    ctx.closePath();
    const ug = ctx.createLinearGradient(0, my - R * .030, 0, my + R * .01);
    ug.addColorStop(0, rgba(lighten(lipCol, .22), .78));
    ug.addColorStop(.55, rgba(lipCol, .75));
    ug.addColorStop(1, rgba(darken(lipCol, .18), .70));
    ctx.fillStyle = ug;
    ctx.fill();

    /* lower lip */
    ctx.beginPath();
    ctx.moveTo(-mw * .96, my + R * .004);
    ctx.quadraticCurveTo(0, my + R * (.020 + open * .06), mw * .96, my + R * .004);
    ctx.bezierCurveTo(mw * .74, my + R * .062, mw * .30, my + R * .076, 0, my + R * .076);
    ctx.bezierCurveTo(-mw * .30, my + R * .076, -mw * .74, my + R * .062, -mw * .96, my + R * .004);
    ctx.closePath();
    const lg = ctx.createLinearGradient(0, my, 0, my + R * .08);
    lg.addColorStop(0, rgba(darken(lipCol, .1), .72));
    lg.addColorStop(.55, rgba(lighten(lipCol, .16), .78));
    lg.addColorStop(1, rgba(darken(lipCol, .25), .62));
    ctx.fillStyle = lg;
    ctx.fill();

    /* lip line */
    ctx.beginPath();
    ctx.moveTo(-mw * .98, my);
    ctx.quadraticCurveTo(-mw * .22, my - R * .008, 0, my - R * .006);
    ctx.quadraticCurveTo(mw * .22, my - R * .008, mw * .98, my);
    ctx.strokeStyle = 'rgba(48,20,14,.62)';
    ctx.lineWidth = Math.max(.9, R * .014);
    ctx.stroke();

    /* wet highlight */
    ctx.beginPath();
    ctx.ellipse(-mw * .18, my + R * .030, mw * .30, R * .010, -.05, 0, TAU);
    ctx.fillStyle = rgba(d.skinLight, .30);
    ctx.fill();
    /* corners */
    for (const s of [-1, 1]){
      ctx.beginPath();
      ctx.ellipse(s * mw * .98, my + R * .002, R * .011, R * .010, 0, 0, TAU);
      ctx.fillStyle = rgba(d.skinShade, .40);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------
     beard strand overlay
     ------------------------------------------------------------------ */
  function beardStrands(ctx, R, ry, d, sp, style){
    if (!style || style === 'none') return;
    const bc = d.beard || '#1c1410';
    const dark = darken(bc, .55);
    const lite = lighten(bc, .90);
    const rnd = seeded(strHash((d.id || 'x') + 'beard-strands'));
    const count = style === 'stubble' ? 900 : (R > 120 ? 3200 : R > 60 ? 1400 : 440);

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++){
      const u = (rnd() * 2 - 1) * 1.0;
      const v = -0.16 + rnd() * 1.24;
      const f = beardField(u, v, style, sp);
      if (f < 0.05) continue;
      const x = u * R, y = v * ry;
      const len = (R * (0.005 + rnd() * 0.011)) * (0.6 + f * 1.0);
      const dir = (u > 0 ? -1 : 1) * (0.20 + rnd() * 0.55);
      const ang = Math.PI * .5 + dir * (0.50 + Math.abs(u) * 0.5);
      const c1x = x + Math.cos(ang) * len * .5 + (rnd() - .5) * len * .35;
      const c1y = y + Math.sin(ang) * len * .5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(c1x, c1y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      const a = (0.06 + rnd() * 0.28) * Math.min(1, f * 1.9) * (style === 'stubble' ? .55 : 1);
      ctx.strokeStyle = rnd() < .30 ? rgba(lite, a * 0.75) : rgba(dark, a);
      ctx.lineWidth = Math.max(.35, R * (0.0018 + rnd() * 0.0026));
      ctx.stroke();
    }
    /* stray hairs past the jaw for a soft silhouette */
    if (R > 70 && style !== 'stubble'){
      for (let i = 0; i < 60; i++){
        const v = 0.35 + rnd() * 0.60;
        const a = widthAt(v) * sp.w * (1 + (sp.jaw - 1) * smooth((v - 0.2) / 0.7));
        const sgn = rnd() < .5 ? -1 : 1;
        const x = sgn * a * R * (0.985 + rnd() * 0.02);
        const y = v * ry;
        const len = R * (0.008 + rnd() * 0.018);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + sgn * len * .6, y + len * .85);
        ctx.strokeStyle = rgba(lite, .10 + rnd() * .14);
        ctx.lineWidth = Math.max(.4, R * .0035);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------
     hair
     ------------------------------------------------------------------ */
  function hairlineV(u, style){
    let peak = -0.630, temple = -0.470;
    if (style === 'wavy'){ peak = -0.600; temple = -0.44; }
    else if (style === 'curly_fade' || style === 'curly'){ peak = -0.620; temple = -0.48; }
    else if (style === 'cornrows' || style === 'braids'){ peak = -0.610; temple = -0.46; }
    else if (style === 'fade' || style === 'buzz_taper'){ peak = -0.645; temple = -0.50; }
    else if (style === 'crew'){ peak = -0.630; temple = -0.470; }
    const t = Math.min(1, Math.abs(u) / 0.80);
    return peak + (temple - peak) * Math.pow(t, 2.4);
  }

  function hairlineY(u, ry, style){ return hairlineV(u, style) * ry; }

  /* hair coverage field: 0 = bare skin, 1 = solid hair. Soft at the hairline
     and at the temples so it never looks like a cap. */
  function hairField(u, v, style, sp){
    if (!style || style === 'bald') return 0;
    const wv = widthAt(v) * (sp ? sp.w : 0.92);
    if (wv <= 0) return 0;
    const edge = clamp((wv - Math.abs(u)) / 0.055, 0, 1);
    if (edge <= 0) return 0;
    const line = hairlineV(u, style);
    const below = clamp((line - v) / 0.16, 0, 1);
    if (below <= 0) return 0;
    /* the sides fade shorter (fade / taper) */
    const sideK = clamp(1.05 - Math.abs(u) / (wv + 0.001) * 0.45, 0.5, 1);
    return clamp(edge * below * sideK, 0, 1);
  }

  function hairPath(ctx, R, ry, style, sp){
    /* The hair mass is generated from the skull silhouette itself, so it
       always hugs the head instead of sitting on it like a helmet. */
    let lift = 0.014;
    let peak = -0.630;
    let templeV = -0.540;
    if (style === 'wavy'){ lift = 0.038; peak = -0.605; templeV = -0.51; }
    else if (style === 'curly_fade' || style === 'curly'){ lift = 0.020; peak = -0.620; templeV = -0.55; }
    else if (style === 'cornrows' || style === 'braids'){ lift = 0.026; peak = -0.610; templeV = -0.53; }
    else if (style === 'fade' || style === 'buzz_taper'){ lift = 0.010; peak = -0.645; templeV = -0.565; }
    else if (style === 'crew'){ lift = 0.018; peak = -0.630; templeV = -0.540; }

    const w = sp ? sp.w : 0.92;
    const skullX = v => Math.max(0, widthAt(v) * w);
    const pts = [];
    const stepV = 0.035;
    /* left edge from the temple up over the crown */
    for (let v = templeV; v >= -1.03; v -= stepV){
      pts.push([-skullX(v) * R * 1.02 - lift * R * 0.25, v * ry]);
    }
    /* crown (slightly above the skull for volume) */
    pts.push([0, (-1.06 - lift) * ry]);
    /* right edge back down to the temple */
    for (let v = -1.03; v <= templeV + 0.001; v += stepV){
      pts.push([skullX(v) * R * 1.02 + lift * R * 0.25, v * ry]);
    }
    const sideX = skullX(templeV) * 1.02;
    /* hairline from the right temple across the forehead to the left */
    const N = 30;
    for (let i = 1; i < N; i++){
      const u = sideX - (i / N) * sideX * 2;
      const t = Math.abs(u) / (sideX || 1);
      const y = peak * ry + (templeV * ry - peak * ry) * Math.pow(t, 2.6);
      pts.push([u * R, y]);
    }
    /* smooth closed outline */
    ctx.beginPath();
    const n = pts.length;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++){
      const p = pts[i], q = pts[(i + 1) % n];
      const m = mid(p, q);
      ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
    }
    ctx.closePath();
  }

  function drawHair(ctx, R, ry, d){
    const style = d.hair.style;
    const col = d.hair.color, hi = d.hair.light;
    const rnd = seeded(strHash((d.id || 'x') + 'hair'));
    const sp = faceSpec(d);
    if (style === 'bald'){
      ctx.save();
      const g = ctx.createRadialGradient(-R * .28, -ry * .74, R * .02, 0, -ry * .55, R * 1.1);
      g.addColorStop(0, 'rgba(255,255,255,.26)');
      g.addColorStop(.5, 'rgba(255,255,255,.06)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -ry * .58, R * 1.0, ry * .55, 0, 0, TAU);
      ctx.fill();
      const hl = ctx.createLinearGradient(0, -ry * .42, 0, -ry * .24);
      hl.addColorStop(0, rgba(d.skinShade, .22));
      hl.addColorStop(1, rgba(d.skinShade, 0));
      ctx.fillStyle = hl;
      ctx.beginPath();
      ctx.ellipse(0, -ry * .34, R * .90, ry * .14, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    /* everything below is strand texture painted over the raster hair */
    /* soft shadow under the hairline */
    ctx.save();
    const sh = ctx.createLinearGradient(0, -ry * .76, 0, -ry * .28);
    sh.addColorStop(0, 'rgba(18,7,3,0)');
    sh.addColorStop(.65, 'rgba(18,7,3,.22)');
    sh.addColorStop(1, 'rgba(18,7,3,.42)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(0, -ry * .50, R * .92, ry * .30, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();

    if (style === 'cornrows' || style === 'braids'){
      /* braided rows follow the hair field so they never leave the scalp */
      for (let i = -7; i <= 7; i++){
        const u = i / 7 * 0.86;
        const hf0 = hairField(u, -0.72, style, sp);
        if (hf0 < 0.3) continue;
        ctx.beginPath();
        ctx.moveTo(u * R, -ry * .98);
        ctx.quadraticCurveTo(u * R * 1.02, -ry * .8, u * R * .82, hairlineY(u * 1.2, ry, style));
        ctx.strokeStyle = rgba(hi, .22);
        ctx.lineWidth = R * .014;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(u * R + R * .014, -ry * .96);
        ctx.quadraticCurveTo(u * R * 1.0, -ry * .8, u * R * .82 + R * .012, hairlineY(u * 1.2, ry, style));
        ctx.strokeStyle = rgba(darken(col, .55), .45);
        ctx.lineWidth = R * .007;
        ctx.stroke();
      }
    }
    ctx.restore();

    /* strand texture built from short clipper strokes — no hard cap edge */
    const strandCount = R > 140 ? 4200 : R > 80 ? 2200 : R > 45 ? 1000 : 380;
    const short = style === 'buzz' || style === 'fade' || style === 'buzz_taper' || style === 'crew';
    for (let i = 0; i < strandCount; i++){
      const u = (rnd() * 2 - 1) * 0.98;
      const v = -1.16 + rnd() * 0.92;
      const hfld = hairField(u, v, style, sp);
      if (hfld < 0.05) continue;
      const fade = hfld;
      if (rnd() > 0.15 + fade * 0.85) continue;
      const x = u * R, y = v * ry;
      const len = R * ((short ? 0.006 : 0.014) + rnd() * (short ? 0.012 : 0.026));
      /* flow: crown falls outward and forward */
      const flow = Math.atan2(y + ry * 0.55, x * 0.85) + Math.PI * 0.5;
      const ang = flow + (rnd() - 0.5) * (short ? 1.6 : 0.9);
      const light = rnd() < 0.42;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(ang) * len * 0.55 + (rnd() - 0.5) * len * 0.4,
        y + Math.sin(ang) * len * 0.55,
        x + Math.cos(ang) * len,
        y + Math.sin(ang) * len
      );
      ctx.strokeStyle = light
        ? rgba(lighten(hi, .18), (0.10 + rnd() * 0.30) * (0.5 + fade * 0.6))
        : rgba(darken(col, .55), (0.12 + rnd() * 0.34) * (0.5 + fade * 0.6));
      ctx.lineWidth = Math.max(.4, R * (short ? 0.0035 : 0.0045) * (0.7 + rnd() * 0.8));
      ctx.stroke();
    }

    /* soft, irregular hairline — short hairs poking onto the forehead */
    const fringeN = R > 120 ? 600 : R > 60 ? 280 : 110;
    for (let i = 0; i < fringeN; i++){
      const ux = (rnd() * 2 - 1) * 0.86;
      const x = ux * R;
      const edge = hairlineY(ux, ry, style);
      if (edge > -ry * 0.02) continue;
      const y = edge + (rnd() * 1.1 - 0.35) * ry * 0.075;
      const len = R * (0.004 + rnd() * 0.012);
      ctx.beginPath();
      ctx.moveTo(x, y - len);
      ctx.lineTo(x + (rnd() - .5) * len * 1.2, y + len * 0.5);
      ctx.strokeStyle = rgba(rnd() < .30 ? hi : col, .16 + rnd() * .28);
      ctx.lineWidth = Math.max(.35, R * .0028);
      ctx.stroke();
    }

    /* flyaway strands + soft outer edge */
    if (R > 45){
      ctx.save();
      const n = style === 'buzz' || style === 'fade' || style === 'buzz_taper' || style === 'crew' ? 26 : 60;
      for (let i = 0; i < n; i++){
        const t = rnd();
        const side = rnd() < .5 ? -1 : 1;
        const x = side * R * (0.70 + rnd() * .30);
        const y = -ry * (0.15 + rnd() * .82);
        const len = R * (.02 + rnd() * .05);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + side * len * .5, y - len * .4, x + side * len, y - len * .2);
        ctx.strokeStyle = rgba(hi, .10 + rnd() * .16);
        ctx.lineWidth = Math.max(.5, R * .004);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawHeadband(ctx, R, ry, d){
    if (!d.headband) return;
    const sp = faceSpec(d);
    const vTop = -0.545, vBot = -0.432;
    const w = widthAt((vTop + vBot) * 0.5) * sp.w * 0.995;
    ctx.save();
    ctx.beginPath();
    /* top edge bows up in the middle, bottom edge follows the brow curve */
    ctx.moveTo(-w * R, vTop * ry);
    ctx.quadraticCurveTo(0, (vTop - 0.075) * ry, w * R, vTop * ry);
    ctx.lineTo(w * R * 0.985, vBot * ry);
    ctx.quadraticCurveTo(0, (vBot - 0.055) * ry, -w * R * 0.985, vBot * ry);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, vTop * ry, 0, vBot * ry);
    g.addColorStop(0, lighten(d.headband, .22));
    g.addColorStop(.35, d.headband);
    g.addColorStop(1, darken(d.headband, .45));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(darken(d.headband, .55), .7);
    ctx.lineWidth = Math.max(.6, R * .008);
    ctx.stroke();
    /* top stitch highlight + bottom shadow */
    ctx.beginPath();
    ctx.moveTo(-w * R * .98, vTop * ry + ry * .012);
    ctx.quadraticCurveTo(0, (vTop - 0.062) * ry, w * R * .98, vTop * ry + ry * .012);
    ctx.strokeStyle = 'rgba(255,255,255,.20)';
    ctx.lineWidth = Math.max(.7, R * .010);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w * R * .97, vBot * ry);
    ctx.quadraticCurveTo(0, (vBot - 0.048) * ry, w * R * .97, vBot * ry);
    ctx.strokeStyle = rgba('#000000', .22);
    ctx.lineWidth = Math.max(1, R * .02);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------------
     painted form shadows — the sculpting cues a camera would give us
     ------------------------------------------------------------------ */
  function drawForm(ctx, R, ry, d, sp){
    const sh = d.skinShade;
    /* nose shadow thrown to the shaded side of the face */
    let g = ctx.createRadialGradient(R * .09, ry * .26, R * .01, R * .12, ry * .30, R * .22);
    g.addColorStop(0, rgba(sh, .28));
    g.addColorStop(.45, rgba(sh, .13));
    g.addColorStop(1, rgba(sh, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(R * .13, ry * .29, R * .12, ry * .18, .22, 0, TAU);
    ctx.fill();

    /* brow ridge shadow across the eye sockets */
    for (const s of [-1, 1]){
      g = ctx.createLinearGradient(0, -ry * .30, 0, -ry * .04);
      g.addColorStop(0, rgba(sh, .30));
      g.addColorStop(1, rgba(sh, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(s * R * .34, -ry * .16, R * .26, ry * .10, 0, 0, TAU);
      ctx.fill();
    }

    /* cheekbone light + hollow shade */
    for (const s of [-1, 1]){
      g = ctx.createRadialGradient(s * R * .52, ry * .10, R * .01, s * R * .52, ry * .10, R * .30);
      g.addColorStop(0, rgba(d.skinLight, s < 0 ? .30 : .12));
      g.addColorStop(1, rgba(d.skinLight, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(s * R * .52, ry * .10, R * .30, ry * .22, 0, 0, TAU);
      ctx.fill();
      g = ctx.createRadialGradient(s * R * .44, ry * .44, R * .01, s * R * .44, ry * .44, R * .22);
      g.addColorStop(0, rgba(sh, .22));
      g.addColorStop(1, rgba(sh, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(s * R * .44, ry * .44, R * .20, ry * .18, 0, 0, TAU);
      ctx.fill();
    }

    /* jaw / chin shadow onto the neck */
    g = ctx.createLinearGradient(0, ry * .86, 0, ry * 1.12);
    g.addColorStop(0, rgba(sh, .55));
    g.addColorStop(1, rgba(sh, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, ry * 1.0, R * .58, ry * .20, 0, 0, TAU);
    ctx.fill();

    /* soft left-side rim light on the silhouette */
    g = ctx.createLinearGradient(-R * .96, 0, -R * .55, 0);
    g.addColorStop(0, 'rgba(150,205,255,.20)');
    g.addColorStop(1, 'rgba(150,205,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-R, -ry, R * .45, ry * 2.1);
  }

  /* ------------------------------------------------------------------
     main entry
     ------------------------------------------------------------------ */
  const headCache = new Map();
  F.SHOW_EARS = true;

  F.drawHead = function(ctx, cx, cy, R, d, opt){
    opt = opt || {};
    const sp = faceSpec(d);
    const ry = R * 1.15 * sp.len;
    const key = [d.id || d.name, Math.round(R * 4), opt.mouth ? Math.round(opt.mouth * 10) : 0].join('|');

    let buf = headCache.get(key);
    if (!buf){
      const sk = renderSkin(R, ry, d, sp, opt);
      const comp = U.mkCanvas(sk.padX * 2, sk.padY * 2);
      const fctx = comp.getContext('2d');

      /* shaded head raster */
      fctx.drawImage(sk.canvas, 0, 0);

      /* sculpting shadows painted over the shaded raster */
      fctx.save();
      fctx.translate(sk.padX, sk.padY);
      drawForm(fctx, R, ry, d, sp);
      fctx.restore();

      /* ears overlap the outer silhouette so they read as real ears */
      if (F.SHOW_EARS !== false){
        fctx.save();
        fctx.translate(sk.padX, sk.padY);
        drawEar(fctx, R, ry, d, -1);
        drawEar(fctx, R, ry, d, 1);
        fctx.restore();
      }

      /* painted features, beard strands, hair */
      fctx.save();
      fctx.translate(sk.padX, sk.padY);
      drawBrow(fctx, R, ry, d, sp, -1);
      drawBrow(fctx, R, ry, d, sp, 1);
      drawEye(fctx, R, ry, d, sp, -1, opt);
      drawEye(fctx, R, ry, d, sp, 1, opt);
      drawNostrils(fctx, R, ry, d, sp);
      beardStrands(fctx, R, ry, d, sp, d.facial);
      /* lips sit on top of the beard so the mouth always reads */
      drawMouth(fctx, R, ry, d, sp, opt);
      drawHair(fctx, R, ry, d);
      drawHeadband(fctx, R, ry, d);
      fctx.restore();

      buf = { canvas: comp, padX: sk.padX, padY: sk.padY, R, ry, d, sp, opt };
      headCache.set(key, buf);
    }

    ctx.drawImage(buf.canvas, cx - buf.padX, cy - buf.padY);
  };

  function drawNostrils(ctx, R, ry, d, sp){
    const ny = 0.362 * ry;
    for (const s of [-1, 1]){
      const nx = s * 0.080 * R;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(nx, ny, R * .030, R * .018, s * .35, 0, TAU);
      ctx.fillStyle = 'rgba(38,16,10,.55)';
      ctx.fill();
      /* alar crease */
      ctx.beginPath();
      ctx.moveTo(nx + s * R * .028, ny - R * .014);
      ctx.quadraticCurveTo(nx + s * R * .055, ny + R * .012, nx + s * R * .030, ny + R * .038);
      ctx.strokeStyle = rgba(d.skinShade, .55);
      ctx.lineWidth = Math.max(.7, R * .011);
      ctx.stroke();
      /* tip highlight */
      ctx.beginPath();
      ctx.ellipse(nx - s * R * .010, ny - R * .050, R * .020, R * .012, 0, 0, TAU);
      ctx.fillStyle = rgba(d.skinLight, .28);
      ctx.fill();
      ctx.restore();
    }
    /* nose bridge + tip highlight */
    const g = ctx.createLinearGradient(0, -ry * .18, 0, ry * .34);
    g.addColorStop(0, rgba(d.skinLight, .06));
    g.addColorStop(.7, rgba(d.skinLight, .30));
    g.addColorStop(1, rgba(d.skinLight, .12));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, ry * .10, R * .026, ry * .22, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-R * .012, ry * .30, R * .038, R * .026, -.15, 0, TAU);
    ctx.fillStyle = rgba(d.skinLight, .30);
    ctx.fill();
  }

  /* warm the cache for a full roster at card resolution */
  F._dbg = { heightAt, faceSpec, renderSkin, widthAt, rgba, lighten, darken, hexRGB };

  F.warm = function(list, R){
    for (const d of list){
      try { F.drawHead(U.mkCanvas(4, 4).getContext('2d'), 0, 0, R, d, {}); } catch (e){}
    }
  };
})();
