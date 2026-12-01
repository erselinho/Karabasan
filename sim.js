/* Karabasan — paylaşılan oyun mantığı (tarayıcı + Node.js sunucu)
   Dünya üretimi, çarpışma, görüş hattı, Karabasan yapay zekâsı ve oda kuralları burada. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KB = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function rngf(s) {
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const hf = (x, z) => 0.9 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.038 - 0.4) + 0.45 * Math.sin(x * 0.11 + z * 0.07) + 0.22 * Math.cos(z * 0.16 - x * 0.05);
  const BOUND = 86.5;
  const START = { x: 0, z: 84 };
  const EYE = 1.62;

  const PATHS = [[[0, 86], [5, 70]], [[5, 70], [-20, 30]], [[-20, 30], [-25, -20]], [[-25, -20], [-55, -50]], [[-20, 30], [28, 18]], [[28, 18], [35, -15]], [[35, -15], [10, -65]], [[28, 18], [70, 10]], [[70, 10], [60, -45]], [[5, 70], [55, 60]], [[-20, 30], [-50, 62]], [[-25, -20], [-72, 5]]];
  function segD(px, pz, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    let t = ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
  }
  function pathD(x, z) {
    const qx = x + Math.sin(z * 0.15) * 1.2, qz = z + Math.cos(x * 0.13) * 1.2;
    let m = 1e9;
    for (const s of PATHS) { const d = segD(qx, qz, s[0], s[1]); if (d < m) m = d; }
    return m;
  }

  const C = {
    stone: [.34, .33, .31], stoneD: [.23, .22, .21], marble: [.47, .46, .43], wood: [.28, .2, .13], woodD: [.18, .13, .09],
    bark: [.2, .15, .11], cut: [.5, .4, .27], dead: [.25, .23, .21], dead2: [.21, .19, .17], pine: [.055, .1, .065], bush: [.06, .09, .05],
    rock: [.3, .3, .29], van: [.44, .43, .39], vanD: [.36, .35, .32], glass: [.03, .04, .05], metal: [.3, .31, .31], tire: [.04, .04, .04],
    rust: [.36, .19, .1], rustD: [.25, .14, .08], tank: [.33, .24, .17], black: [.015, .015, .015], cloth: [.22, .26, .17], clothD: [.17, .2, .13],
    clothR: [.35, .12, .08], char: [.06, .05, .05], cer: [.55, .55, .5], warn: [.55, .45, .1], water: [.02, .03, .03], ember: [2.65, 2.13, 2.03]
  };
  const vary = (c, r, a) => c.map(v => v * (1 - a + r() * a * 2));

  const LM = [
    { n: 'eski kuyu', x: -55, z: -50, r: 4, f: 'well' },
    { n: 'minibüs', x: 10, z: -65, r: 5.5, f: 'van' },
    { n: 'yıkık ev', x: 60, z: -45, r: 6.5, f: 'hut' },
    { n: 'çeşme', x: 70, z: 10, r: 4.5, f: 'fountain' },
    { n: 'kütük yığını', x: 55, z: 60, r: 5, f: 'logs' },
    { n: 'su deposu', x: 5, z: 70, r: 6.5, f: 'tank' },
    { n: 'mezarlık', x: -50, z: 62, r: 6, f: 'graves' },
    { n: 'trafo', x: -72, z: 5, r: 4.5, f: 'pole' },
    { n: 'kayalık', x: -25, z: -20, r: 6.5, f: 'rocks' },
    { n: 'gözetleme kulesi', x: 28, z: 18, r: 5, f: 'tower' },
    { n: 'kamp yeri', x: 35, z: -15, r: 6.5, f: 'camp' },
    { n: 'ulu ağaç', x: -20, z: 30, r: 6, f: 'bigtree' }
  ];

  const NULLGEO = new Proxy({}, { get: () => () => {} });

  /* ---------------- Dünya ---------------- */
  function World(geo) {
    const g = geo || NULLGEO;
    const grid = (this.grid = new Map());
    this.anchors = [];
    const add = c => {
      const b = c.t === 0 ? [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r] : [c.x0, c.z0, c.x1, c.z1];
      for (let i = Math.floor(b[0] / 5); i <= Math.floor(b[2] / 5); i++)
        for (let j = Math.floor(b[1] / 5); j <= Math.floor(b[3] / 5); j++) {
          const k = i * 1000 + j; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(c);
        }
    };
    const circ = (x, z, r) => add({ t: 0, x, z, r });
    const rect = (x0, z0, x1, z1) => add({ t: 1, x0, z0, x1, z1 });

    const B = {
      well(x, z, y) {
        const o = Math.PI / 10;
        g.tube([x, y - .4, z], [x, y + .85, z], 1.25, 1.25, C.stone, 10, false, o);
        g.tube([x, y - .4, z], [x, y + .85, z], 1.0, 1.0, C.stoneD, 10, false, o);
        g.ring(x, y + .85, z, 1.0, 1.25, 10, C.stoneD, o);
        g.ring(x, y + .25, z, 0, 1.0, 10, C.black, o);
        g.box(x - 1.35, y + 1.05, z, .18, 2.9, .18, C.wood); g.box(x + 1.35, y + 1.05, z, .18, 2.9, .18, C.wood);
        g.box(x, y + 2.4, z, 3, .14, .14, C.woodD);
        g.tube([x - .9, y + 1.6, z], [x + .9, y + 1.6, z], .08, .08, C.woodD, 5);
        g.tube([x + .2, y + 1.6, z], [x + .2, y + .7, z], .012, .012, C.black, 3);
        g.box(x, y + 2.72, z - .5, 3.3, .07, 1.25, C.woodD, 0, 0, -.6); g.box(x, y + 2.72, z + .5, 3.3, .07, 1.25, C.woodD, 0, 0, .6);
        circ(x, z, 1.4);
        return { p: [x, y + .5, z + 1.25 * Math.cos(o)], a: 0 };
      },
      van(x, z, y) {
        g.box(x, y + 1.35, z, 2.0, 1.7, 4.8, C.van);
        g.box(x, y + 2.25, z + .3, 1.9, .12, 3.6, C.vanD);
        g.box(x + 1.01, y + 1.75, z - .5, .04, .55, 3.0, C.glass); g.box(x - 1.01, y + 1.75, z - .5, .04, .55, 3.0, C.glass);
        g.box(x, y + 1.75, z - 2.41, 1.7, .6, .04, C.glass);
        g.box(x, y + .62, z - 2.45, 2.05, .25, .12, C.metal); g.box(x, y + .62, z + 2.45, 2.05, .25, .12, C.metal);
        for (const [s, dz] of [[-1, -1.6], [1, -1.6], [-1, 1.6], [1, 1.6]]) g.tube([x + s * .78, y + .38, z + dz], [x + s * 1.04, y + .38, z + dz], .4, .4, C.tire, 8, true);
        g.box(x + 1.02, y + .95, z + 1.9, .03, .35, .5, C.rust); g.box(x - 1.02, y + 1.2, z - 1.2, .03, .4, .8, C.rust); g.box(x, y + 2.21, z - 1.6, 1.2, .03, .6, C.rust);
        rect(x - 1.1, z - 2.55, x + 1.1, z + 2.55);
        return { p: [x + 1.0, y + 1.15, z + .9], a: Math.PI / 2 };
      },
      hut(x, z, y, r) {
        g.box(x, y + 1.2, z - 2, 5.3, 2.9, .3, C.stone);
        g.box(x - 2.5, y + 1.2, z, .3, 2.9, 4, C.stone);
        g.box(x + 2.5, y + .7, z - .5, .3, 1.9, 3, C.stone);
        g.box(x - 1.75, y + 1.2, z + 2, 1.8, 2.9, .3, C.stone); g.box(x + 1.85, y + .9, z + 2, 1.6, 2.3, .3, C.stone);
        g.box(x - .6, y + 2.45, z + 2, .9, .4, .3, C.stoneD);
        g.box(x - 1.2, y + 2.85, z - .3, 2.9, .12, 4.6, C.woodD, 0, .28);
        g.box(x + 1.3, y + .9, z - .3, .2, .2, 4, C.woodD, 0, 0, -.45);
        for (let i = 0; i < 6; i++) g.blob(x + 2.9 + r() * 1.2, y + .1, z + .1 + r() * 1.4, .35, .25, .3, C.stoneD, 5, 3, .2, r);
        rect(x - 2.65, z - 2.15, x + 2.65, z - 1.85); rect(x - 2.65, z - 2, x - 2.35, z + 2); rect(x + 2.35, z - 2, x + 2.65, z + 1);
        rect(x - 2.65, z + 1.85, x - .85, z + 2.15); rect(x + 1.05, z + 1.85, x + 2.65, z + 2.15);
        return { p: [x + .9, y + 1.35, z - 1.85], a: 0 };
      },
      fountain(x, z, y) {
        g.box(x, y + 1.15, z, .9, 2.9, 2.6, C.stone);
        g.box(x - .46, y + 1.25, z, .04, 1.3, 1.1, C.stoneD);
        g.box(x - .47, y + 2.05, z, .04, .3, .7, C.stoneD);
        g.box(x - .47, y + 2.35, z, .04, .25, 1.5, C.marble);
        g.box(x, y + 2.65, z, 1.15, .16, 2.85, C.stoneD);
        g.box(x - .85, y + .28, z, .8, .56, 2.1, C.stoneD);
        g.box(x - .85, y + .5, z, .6, .1, 1.9, C.water);
        g.tube([x - .45, y + 1.05, z], [x - .72, y + .98, z], .035, .03, C.metal, 5);
        rect(x - 1.25, z - 1.3, x + .45, z + 1.3);
        return { p: [x - .45, y + 1.3, z + .92], a: -Math.PI / 2 };
      },
      logs(x, z, y) {
        const L = (zz, yy) => g.tube([x - 2, y + yy, z + zz], [x + 2, y + yy, z + zz], .3, .3, C.bark, 7, true, 0, C.cut);
        for (const zz of [-.9, -.3, .3, .9]) L(zz, .3);
        for (const zz of [-.6, 0, .6]) L(zz, .82);
        for (const zz of [-.3, .3]) L(zz, 1.34);
        g.tube([x + 3, y - .2, z + 1.8], [x + 3, y + .55, z + 1.8], .42, .4, C.bark, 8, true, 0, C.cut);
        g.tube([x + 2.95, y + .58, z + 1.75], [x + 3.3, y + 1.25, z + 1.6], .03, .03, C.wood, 4);
        g.box(x + 2.93, y + .62, z + 1.78, .05, .14, .26, C.metal);
        rect(x - 2.1, z - 1.25, x + 2.1, z + 1.25); circ(x + 3, z + 1.8, .5);
        return { p: [x + 2.0, y + .82, z], a: Math.PI / 2 };
      },
      tank(x, z, y) {
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          g.tube([x + a * 1.15, y - .3, z + b * 1.15], [x + a * .95, y + 3.7, z + b * .95], .12, .1, C.rust, 5);
          circ(x + a * 1.1, z + b * 1.1, .3);
        }
        g.tube([x - 1.1, y + .6, z - 1.1], [x + 1.05, y + 2.9, z - 1.05], .05, .05, C.rust, 4);
        g.tube([x + 1.1, y + .6, z + 1.1], [x - 1.05, y + 2.9, z + 1.05], .05, .05, C.rust, 4);
        g.tube([x, y + 3.6, z], [x, y + 6.1, z], 1.6, 1.6, C.tank, 12, true);
        g.cone([x, y + 6.1, z], 1.75, .8, C.rustD, 12, false);
        g.tube([x - .3, y - .1, z + 1.75], [x - .3, y + 6, z + 1.75], .04, .04, C.metal, 4);
        g.tube([x + .3, y - .1, z + 1.75], [x + .3, y + 6, z + 1.75], .04, .04, C.metal, 4);
        for (let k = .3; k < 6; k += .42) g.tube([x - .3, y + k, z + 1.75], [x + .3, y + k, z + 1.75], .025, .025, C.metal, 3);
        g.box(x + 3.2, y + .75, z, 1.6, 1.9, 1.4, C.stone); g.box(x + 3.2, y + 1.75, z, 1.8, .12, 1.6, C.woodD);
        g.box(x + 3.55, y + .62, z + .71, .6, 1.3, .03, C.woodD);
        rect(x + 2.4, z - .7, x + 4, z + .7);
        return { p: [x + 2.75, y + 1.1, z + .7], a: 0 };
      },
      graves(x, z, y, r) {
        g.box(x, y + .75, z, .85, 1.9, .25, C.stone); g.box(x, y + 1.76, z, .55, .14, .28, C.stoneD);
        const pos = [[-2.4, -1.8], [-.8, -2.2], [1.2, -2], [2.6, -1.4], [-2.8, .4], [2.9, .6], [-1.9, 2.2], [.3, 2.6], [2.2, 2.4]];
        for (const [dx, dz] of pos) {
          const h = .5 + r() * .45;
          g.box(x + dx, y + h / 2 - .1, z + dz, .5, h + .2, .12, C.stone, (r() - .5) * .5, (r() - .5) * .35, (r() - .5) * .3);
          circ(x + dx, z + dz, .35);
        }
        for (let i = -4; i <= 4; i++) if (r() > .3) g.box(x + i * .9, y + .2, z - 3.6, .85, .4 + r() * .3, .35, C.stoneD, (r() - .5) * .1);
        rect(x - .45, z - .15, x + .45, z + .15);
        return { p: [x, y + .95, z + .125], a: 0 };
      },
      pole(x, z, y) {
        const P = (px, pz) => {
          const py = hf(px, pz);
          g.tube([px, py - .3, pz], [px, py + 9, pz], .17, .13, C.woodD, 6);
          g.box(px, py + 8.4, pz, .18, .15, 2.6, C.woodD);
          for (const dz of [-1.1, 0, 1.1]) g.tube([px, py + 8.47, pz + dz], [px, py + 8.75, pz + dz], .05, .04, C.cer, 5);
          circ(px, pz, .35);
          return py;
        };
        P(x, z);
        g.tube([x + .35, y + 6.1, z], [x + .35, y + 7.4, z], .36, .36, C.metal, 8, true);
        for (const dir of [-1, 1]) {
          const ez = z + dir * 28, ey = P(x, ez);
          for (const dz of [-1.1, 1.1]) {
            let prev = [x, y + 8.75, z + dz];
            for (let k = 1; k <= 8; k++) {
              const t = k / 8, p = [x, y + 8.75 + (ey - y) * t - Math.sin(t * Math.PI) * 1.3, z + dz + dir * 28 * t];
              g.tube(prev, p, .015, .015, C.black, 3); prev = p;
            }
          }
        }
        g.box(x + 1.5, y + .75, z, .6, 1.7, 1.2, C.metal); g.box(x + 1.81, y + 1.35, z + .3, .02, .3, .3, C.warn);
        rect(x + 1.2, z - .6, x + 1.8, z + .6);
        return { p: [x + 1.8, y + .95, z - .22], a: Math.PI / 2 };
      },
      rocks(x, z, y, r) {
        g.box(x, y + 1.3, z, 2.2, 3.4, .9, C.stone, .15);
        g.blob(x - 3, y + .6, z + 1, 1.8, 1.3, 1.6, C.rock, 8, 5, .15, r);
        g.blob(x + 2.6, y + .4, z - 2, 1.2, 1, 1.1, C.rock, 7, 4, .18, r);
        g.blob(x + 3.4, y + .3, z + 2.2, .9, .7, .9, C.rock, 6, 4, .2, r);
        g.blob(x - 1.5, y + .1, z - 2.4, .7, .5, .6, C.rock, 6, 3, .2, r);
        circ(x, z, 1.2); circ(x - 3, z + 1, 1.7); circ(x + 2.6, z - 2, 1.2); circ(x + 3.4, z + 2.2, .9);
        const a = .15;
        return { p: [x + Math.sin(a) * .45, y + 1.2, z + Math.cos(a) * .45], a };
      },
      tower(x, z, y) {
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          g.box(x + a * 1.2, y + 2.2, z + b * 1.2, .3, 4.9, .3, C.wood);
          g.box(x + a * 1.2, y + 5.55, z + b * 1.2, .14, 1.9, .14, C.wood);
          circ(x + a * 1.2, z + b * 1.2, .3);
        }
        g.box(x, y + 4.55, z, 3, .2, 3, C.woodD);
        g.box(x, y + 5.15, z - 1.45, 3, .08, .08, C.wood); g.box(x, y + 5.15, z + 1.45, 3, .08, .08, C.wood);
        g.box(x - 1.45, y + 5.15, z, .08, .08, 3, C.wood); g.box(x + 1.45, y + 5.15, z, .08, .08, 3, C.wood);
        g.box(x, y + 6.55, z, 3.5, .1, 3.5, C.woodD, 0, 0, .12);
        g.tube([x - 1.2, y + .3, z - 1.2], [x + 1.2, y + 3.8, z - 1.2], .05, .05, C.wood, 4);
        g.tube([x - 1.2, y + .3, z - 1.2], [x - 1.2, y + 3.8, z + 1.2], .05, .05, C.wood, 4);
        g.tube([x - .3, y - .1, z + 2.3], [x - .3, y + 4.5, z + 1.4], .05, .05, C.wood, 4);
        g.tube([x + .3, y - .1, z + 2.3], [x + .3, y + 4.5, z + 1.4], .05, .05, C.wood, 4);
        for (let k = 1; k < 12; k++) { const t = k / 12; g.tube([x - .3, y - .1 + 4.6 * t, z + 2.3 - .9 * t], [x + .3, y - .1 + 4.6 * t, z + 2.3 - .9 * t], .03, .03, C.wood, 3); }
        return { p: [x - 1.2, y + 1.4, z + 1.35], a: 0 };
      },
      camp(x, z, y, r) {
        const A = [x - 1.15, y, z - 1.3], Bq = [x - 1.15, y, z + 1.3], R0 = [x, y + 1.6, z - 1.3], R1 = [x, y + 1.6, z + 1.3], Cc = [x + 1.15, y, z - 1.3], D = [x + 1.15, y, z + 1.3];
        g.quad(A, Bq, R1, R0, C.cloth); g.quad(D, Cc, R0, R1, C.cloth); g.tri(A, R0, Cc, C.clothD); g.tri(Bq, D, R1, C.clothD);
        const fx = x + .6, fz = z + 3.6;
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.blob(fx + Math.cos(a) * .6, y + .08, fz + Math.sin(a) * .6, .17, .12, .15, C.rock, 5, 3, .15, r); }
        g.tube([fx - .4, y + .1, fz - .3], [fx + .4, y + .15, fz + .3], .08, .07, C.char, 5);
        g.tube([fx + .4, y + .1, fz - .4], [fx - .4, y + .18, fz + .4], .08, .07, C.char, 5);
        for (let i = 0; i < 6; i++) g.blob(fx - .2 + r() * .4, y + .12, fz - .2 + r() * .4, .05, .03, .05, C.ember, 4, 2, 0, r);
        g.blob(x - 1.7, y + .3, z + 2.2, .3, .35, .22, C.clothR, 6, 4, .1, r);
        g.box(x - 2.3, y + .25, z + 3, .5, .05, .5, C.metal, .4, .9);
        rect(x - 1.2, z - 1.35, x + 1.2, z + 1.35); circ(fx, fz, .8);
        return { p: [x, y + .62, z + 1.3], a: 0 };
      },
      bigtree(x, z, y, r) {
        g.tube([x, y - .4, z], [x + .3, y + 11, z - .2], 1.0, .35, C.dead, 9, false, 0);
        for (let i = 0; i < 7; i++) {
          const h = 4.5 + i * .9 + r() * .5, a = r() * TAU, L = 3 + r() * 3;
          const p0 = [x + .3 * h / 11, y + h, z - .2 * h / 11];
          const p1 = [p0[0] + Math.cos(a) * L, p0[1] + 1 + r() * 2.5, p0[2] + Math.sin(a) * L];
          g.tube(p0, p1, .32 - i * .03, .08, C.dead, 5);
          const p2 = [p1[0] + Math.cos(a + .8) * 1.6, p1[1] + 1.1, p1[2] + Math.sin(a + .8) * 1.6];
          g.tube(p1, p2, .08, .03, C.dead, 4);
        }
        for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .4; g.tube([x, y + .8, z], [x + Math.cos(a) * 2.2, y - .3, z + Math.sin(a) * 2.2], .35, .1, C.dead, 5); }
        circ(x, z, 1.25);
        return { p: [x + .05, y + 1.6, z + .82], a: 0 };
      }
    };
    LM.forEach((l, i) => {
      const a = B[l.f](l.x, l.z, hf(l.x, l.z), rngf(100 + i));
      this.anchors.push({ p: a.p, a: a.a, name: l.n, lm: i });
    });

    const pine = (x, z, y, r) => {
      const tr = .16 + r() * .12, h = 7 + r() * 6;
      circ(x, z, tr + .15);
      g.tube([x, y - .3, z], [x, y + h, z], tr, tr * .4, vary(C.bark, r, .2), 5);
      const n = 3 + (r() * 2 | 0), col = vary(C.pine, r, .25);
      for (let i = 0; i < n; i++) {
        const t = i / n, by = y + 3.2 + t * (h - 3.6), rad = (2.4 - t * 1.7) * (.8 + r() * .4);
        g.cone([x, by, z], rad, (h - 3) / n * 1.9, col, 7, true, .3, r);
      }
    };
    const dead = (x, z, y, r) => {
      const tr = .15 + r() * .15;
      circ(x, z, tr + .12);
      const h = 6 + r() * 5, lx = (r() - .5) * .8, lz = (r() - .5) * .8, col = vary(C.dead2, r, .2);
      g.tube([x, y - .3, z], [x + lx, y + h, z + lz], tr, tr * .3, col, 5);
      const nb = 3 + (r() * 4 | 0);
      for (let i = 0; i < nb; i++) {
        const t = .35 + r() * .55, a = r() * TAU, L = 1.2 + r() * 2.4;
        const p0 = [x + lx * t, y + h * t, z + lz * t];
        const p1 = [p0[0] + Math.cos(a) * L, p0[1] + .6 + r() * 1.8, p0[2] + Math.sin(a) * L];
        g.tube(p0, p1, tr * .45, .02, col, 4);
        if (r() < .6) g.tube(p1, [p1[0] + Math.cos(a + 1) * .9, p1[1] + .7, p1[2] + Math.sin(a + 1) * .9], .04, .01, col, 3);
      }
    };
    const R = rngf(1337);
    let placed = 0;
    for (let k = 0; k < 14000 && placed < 1050; k++) {
      const x = (R() * 2 - 1) * 100, z = (R() * 2 - 1) * 100, kind = R(), seed = (R() * 1e9) | 0;
      if (Math.hypot(x - START.x, z - START.z) < 7) continue;
      if (pathD(x, z) < 2.4) continue;
      if (LM.some(l => Math.hypot(x - l.x, z - l.z) < l.r)) continue;
      if (!this.free(x, z, 2.2)) continue;
      (kind < .58 ? pine : dead)(x, z, hf(x, z), rngf(seed));
      placed++;
    }

    // Sadece görsel: çalılar, devrik kütükler, taşlar, çit
    const V = rngf(4242);
    for (let k = 0; k < 900; k++) {
      const x = (V() * 2 - 1) * 98, z = (V() * 2 - 1) * 98, kind = V();
      if (pathD(x, z) < 1.8 || LM.some(l => Math.hypot(x - l.x, z - l.z) < l.r) || Math.hypot(x - START.x, z - START.z) < 4) continue;
      const y = hf(x, z);
      if (kind < .55) g.blob(x, y + .2, z, .6 + V() * .6, .4 + V() * .3, .6 + V() * .6, vary(C.bush, V, .3), 5, 3, .25, V);
      else if (kind < .85) g.blob(x, y + .05, z, .2 + V() * .3, .15 + V() * .2, .2 + V() * .3, vary(C.rock, V, .2), 5, 3, .25, V);
      else if (kind < .9) { const a = V() * TAU, L = 2 + V() * 3; g.tube([x, y + .2, z], [x + Math.cos(a) * L, hf(x + Math.cos(a) * L, z + Math.sin(a) * L) + .2, z + Math.sin(a) * L], .25, .18, C.dead2, 6, true, 0, C.cut); }
    }
    const FB = 88;
    const sides = [[-FB, -FB, 1, 0], [FB, -FB, 0, 1], [FB, FB, -1, 0], [-FB, FB, 0, -1]];
    for (const [sx, sz, dx, dz] of sides) for (let k = 0; k < 176; k += 4) {
      const x = sx + dx * k, z = sz + dz * k, nx = x + dx * 4, nz = z + dz * 4, y = hf(x, z), ny = hf(nx, nz);
      g.box(x, y + .7, z, .14, 1.7, .14, C.wood, 0, (V() - .5) * .15);
      for (const hh of [.55, 1.2]) g.tube([x, y + hh, z], [nx, ny + hh, nz], .035, .035, C.woodD, 4);
    }
  }
  World.prototype.near = function (x, z) {
    const out = [], i0 = Math.floor(x / 5), j0 = Math.floor(z / 5);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const a = this.grid.get(i * 1000 + j); if (a) for (const c of a) out.push(c); }
    return out;
  };
  World.prototype.free = function (x, z, m) {
    for (const c of this.near(x, z)) {
      if (c.t === 0) { if (Math.hypot(x - c.x, z - c.z) < c.r + m) return false; }
      else if (x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m) return false;
    }
    return true;
  };
  World.prototype.collide = function (p, r0) {
    for (let it = 0; it < 2; it++) for (const c of this.near(p.x, p.z)) {
      if (c.t === 0) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r0;
        if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
      } else {
        const x0 = c.x0 - r0, x1 = c.x1 + r0, z0 = c.z0 - r0, z1 = c.z1 + r0;
        if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) {
          const a = p.x - x0, b = x1 - p.x, e = p.z - z0, f = z1 - p.z, m = Math.min(a, b, e, f);
          if (m === a) p.x = x0; else if (m === b) p.x = x1; else if (m === e) p.z = z0; else p.z = z1;
        }
      }
    }
    p.x = clamp(p.x, -BOUND, BOUND); p.z = clamp(p.z, -BOUND, BOUND);
  };
  function segRect(ax, az, bx, bz, c) {
    let t0 = 0, t1 = 1;
    const ax_ = [[ax, bx - ax, c.x0, c.x1], [az, bz - az, c.z0, c.z1]];
    for (const [p, d, lo, hi] of ax_) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; }
      else { let u = (lo - p) / d, v = (hi - p) / d; if (u > v) { const t = u; u = v; v = t; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; }
    }
    return true;
  }
  World.prototype.los = function (ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.max(2, Math.ceil(L / 1.5)), seen = new Set();
    for (let s = 0; s <= n; s++) {
      const t = s / n, x = ax + dx * t, z = az + dz * t;
      for (const k of [Math.floor(x / 5) * 1000 + Math.floor(z / 5)]) {
        if (seen.has(k)) continue; seen.add(k);
        const a = this.grid.get(k); if (!a) continue;
        for (const c of a) {
          if (c.t === 0) { if (segD(c.x, c.z, [ax, az], [bx, bz]) < c.r * .9) return false; }
          else if (segRect(ax, az, bx, bz, c)) return false;
        }
      }
    }
    return true;
  };

  /* ---------------- Karabasan ---------------- */
  // Oyuncu Karabasan'ı görüyorsa mesafeyi, görmüyorsa -1 döndürür.
  function sees(world, K, p) {
    const dx = K.x - p.x, dz = K.z - p.z, d = Math.hypot(dx, dz);
    if (d > 30) return -1;
    const ey = hf(p.x, p.z) + EYE, ky = hf(K.x, K.z) + 1.5, dy = ky - ey;
    const cp = Math.cos(p.pitch), fx = Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp;
    const c = (dx * fx + dy * fy + dz * fz) / (Math.hypot(dx, dy, dz) || 1);
    const lit = p.light && c > .86 && d < 27;
    if (c > .78 && d < (lit ? 28 : 12) && world.los(p.x, p.z, K.x, K.z)) return d;
    return -1;
  }
  function place(world, K, T, pages, rand, players) {
    for (let i = 0; i < 80; i++) {
      const amb = rand() < (pages >= 4 ? .25 : .14);
      const th = i >= 40 ? rand() * TAU : amb ? T.yaw + (rand() - .5) * .7 : T.yaw + Math.PI + (rand() - .5) * 2.4;
      const D = amb ? 15 + rand() * 6 : Math.max(9, 22 - 1.9 * pages) + rand() * 6;
      const x = T.x + Math.sin(th) * D, z = T.z - Math.cos(th) * D;
      if (Math.abs(x) > 85 || Math.abs(z) > 85) continue;
      if (!world.free(x, z, .6)) continue;
      if (players.some(p => p.alive && Math.hypot(p.x - x, p.z - z) < 6)) continue;
      K.x = x; K.z = z; K.jump++; return true;
    }
    return false;
  }
  function kStep(world, K, players, pages, t, dt, rand) {
    const alive = players.filter(p => p.alive);
    if (!alive.length) return;
    if (!K.on) { if (pages > 0 || t > 35) { K.on = true; K.timer = 0; } else return; }
    let seenAny = false;
    for (const p of alive) if (sees(world, K, p) >= 0) { seenAny = true; break; }
    K.seen = seenAny;
    let tg = alive[0], best = 1e9;
    for (const p of alive) { const d = Math.hypot(p.x - K.x, p.z - K.z); if (d < best) { best = d; tg = p; } }
    if (!seenAny) {
      const v = .35 + .1 * pages;
      if (best > 2) { K.x += (tg.x - K.x) / best * v * dt; K.z += (tg.z - K.z) / best * v * dt; }
      K.timer -= dt;
      if (K.timer <= 0) {
        const T = alive[Math.floor(rand() * alive.length)];
        place(world, K, T, pages, rand, players);
        K.timer = Math.max(2.5, Math.max(3.5, 9 - .7 * pages) * (.7 + rand() * .6) / Math.sqrt(alive.length));
      }
    }
    K.yaw = Math.atan2(tg.x - K.x, tg.z - K.z);
  }

  /* ---------------- Oda (oyun kuralları) ---------------- */
  const NOTE_COUNT = 8;
  function Room(code) {
    this.code = code; this.players = new Map(); this.mode = 'coop'; this.phase = 'lobby'; this.host = null;
    this.seed = 0; this.notes = []; this.taken = []; this.t = 0; this.result = null; this.round = 0;
    this.K = { on: false, x: 0, z: 0, yaw: 0, timer: 0, seen: false, jump: 0 };
  }
  Room.prototype.autoTeam = function () {
    let a = 0, b = 0; for (const p of this.players.values()) p.team ? b++ : a++;
    return a <= b ? 0 : 1;
  };
  Room.prototype.add = function (id, name) {
    const p = { id, name, team: this.autoTeam(), x: START.x, z: START.z, yaw: 0, pitch: 0, light: true, alive: true, got: 0 };
    this.players.set(id, p);
    if (this.host == null) this.host = id;
    if (this.phase === 'play') this.spawn(p, this.players.size - 1);
    return p;
  };
  Room.prototype.remove = function (id) {
    this.players.delete(id);
    if (this.host === id) { const f = this.players.keys().next(); this.host = f.done ? null : f.value; }
  };
  Room.prototype.spawn = function (p, i) {
    p.x = START.x + ((i % 6) - 2.5) * 1.3; p.z = START.z - Math.floor(i / 6) * 1.3; p.yaw = 0; p.pitch = 0; p.alive = true; p.got = 0; p.light = true;
  };
  Room.prototype.start = function (seed, world) {
    this.seed = seed >>> 0; this.phase = 'play'; this.t = 0; this.result = null; this.round++;
    const r = rngf(this.seed), idx = world.anchors.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    this.notes = idx.slice(0, NOTE_COUNT); this.taken = Array(NOTE_COUNT).fill(null);
    this.K = { on: false, x: 0, z: -40, yaw: 0, timer: 0, seen: false, jump: 0 };
    let i = 0; for (const p of this.players.values()) this.spawn(p, i++);
  };
  Room.prototype.pages = function () { return this.taken.filter(Boolean).length; };
  Room.prototype.take = function (id, i, world) {
    const p = this.players.get(id);
    if (this.phase !== 'play' || !p || !p.alive || !(i >= 0 && i < NOTE_COUNT) || this.taken[i]) return null;
    const a = world.anchors[this.notes[i]];
    if (Math.hypot(p.x - a.p[0], p.z - a.p[2]) > 4.5) return null;
    this.taken[i] = { by: id, team: p.team }; p.got++;
    return this.taken[i];
  };
  Room.prototype.kill = function (id) { const p = this.players.get(id); if (p && this.phase === 'play') p.alive = false; };
  Room.prototype.tick = function (dt, world, rand) {
    if (this.phase !== 'play') return;
    this.t += dt;
    const ps = [...this.players.values()];
    kStep(world, this.K, ps, this.pages(), this.t, dt, rand);
    this.checkEnd(ps);
  };
  Room.prototype.scores = function () {
    const s = [0, 0]; for (const t of this.taken) if (t) s[t.team]++; return s;
  };
  Room.prototype.checkEnd = function (ps) {
    if (!ps.length) return;
    const pages = this.pages(), alive = [0, 0], cnt = [0, 0];
    for (const p of ps) { cnt[p.team]++; if (p.alive) alive[p.team]++; }
    let res = null;
    if (this.mode === 'teams' && cnt[0] && cnt[1]) {
      const sc = this.scores();
      if (pages === NOTE_COUNT) {
        const w = sc[0] > sc[1] ? 0 : sc[1] > sc[0] ? 1 : alive[0] > alive[1] ? 0 : alive[1] > alive[0] ? 1 : -1;
        res = { kind: 'teams', winner: w, why: w < 0 ? 'tie' : sc[w] > sc[1 - w] ? 'pages' : 'alive', scores: sc };
      } else if (!alive[0] && !alive[1]) res = { kind: 'teams', winner: -2, why: 'all', scores: sc };
      else if (!alive[0]) res = { kind: 'teams', winner: 1, why: 'elim', scores: sc };
      else if (!alive[1]) res = { kind: 'teams', winner: 0, why: 'elim', scores: sc };
    } else {
      if (pages === NOTE_COUNT) res = { kind: 'coop', win: true };
      else if (!alive[0] && !alive[1]) res = { kind: 'coop', win: false };
    }
    if (res) { res.t = Math.round(this.t); res.pages = pages; this.result = res; this.phase = 'end'; }
  };

  return { TAU, clamp, rngf, hf, BOUND, START, EYE, PATHS, pathD, C, LM, World, sees, kStep, Room, NOTE_COUNT };
});
