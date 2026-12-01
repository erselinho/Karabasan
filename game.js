/* Karabasan — istemci: WebGL çizim, ses, kontroller, menü, lobi ve ağ */
(() => {
  'use strict';
  const KB = window.KB;
  const { TAU, clamp, hf, EYE } = KB;
  const $ = id => document.getElementById(id);
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = $('wrap'), cv = $('gl'), fx = $('fx'), fxc = fx.getContext('2d');
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  /* ---------- başlık sahnesi ---------- */
  {
    const r = KB.rngf(11); let s = '';
    for (let x = -30; x < 840; x += 16 + r() * 14) { const h = 60 + r() * 80, w = 26 + r() * 18, b = 236; s += `<path d="M${(x - w / 2).toFixed(1)} ${b}L${x.toFixed(1)} ${(b - h).toFixed(1)}L${(x + w / 2).toFixed(1)} ${b}Z"/>`; }
    $('far').innerHTML = s; s = '';
    for (let x = -10; x < 820; x += 34 + r() * 40) { if (x > 405 && x < 520) continue; const w = 5 + r() * 8; s += `<rect x="${x.toFixed(1)}" y="30" width="${w.toFixed(1)}" height="272"/>`; }
    $('mid').innerHTML = s;
  }

  const gl = cv.getContext('webgl', { antialias: true, alpha: false }) || cv.getContext('experimental-webgl');
  if (!gl) { $('solo').textContent = 'WebGL yok'; $('merr').textContent = 'Bu tarayıcı WebGL desteklemiyor, oyun açılamıyor.'; return; }

  /* ---------- matematik ---------- */
  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  };
  const persp = (f, a, n, fa) => { const t = 1 / Math.tan(f / 2), nf = 1 / (n - fa); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) * nf, -1, 0, 0, 2 * fa * n * nf, 0]; };
  const lookAt = (e, c, u) => { const z = V.norm(V.sub(e, c)), x = V.norm(V.cross(u, z)), y = V.cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]; };
  const mmul = (a, b) => { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const Tm = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const Ry = t => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
  const Rx = t => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
  const Rz = t => { const c = Math.cos(t), s = Math.sin(t); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };

  /* ---------- geometri ---------- */
  class Geo {
    constructor() { this.a = []; }
    v(p, n, c, u = 0, w = 0) { this.a.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], u, w); }
    tri(p, q, r, c) { const n = V.norm(V.cross(V.sub(q, p), V.sub(r, p))); this.v(p, n, c); this.v(q, n, c); this.v(r, n, c); }
    quad(p, q, r, s, c) { this.tri(p, q, r, c); this.tri(p, r, s, c); }
    triOut(p, q, r, c, o) {
      let n = V.norm(V.cross(V.sub(q, p), V.sub(r, p)));
      const m = [(p[0] + q[0] + r[0]) / 3 - o[0], (p[1] + q[1] + r[1]) / 3 - o[1], (p[2] + q[2] + r[2]) / 3 - o[2]];
      if (V.dot(n, m) < 0) n = V.mul(n, -1);
      this.v(p, n, c); this.v(q, n, c); this.v(r, n, c);
    }
    tube(p0, p1, r0, r1, c, s = 6, cap = false, off = 0, c2) {
      const d = V.norm(V.sub(p1, p0)), u = V.norm(V.cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), w = V.cross(d, u);
      const dir = a => V.add(V.mul(u, Math.cos(a)), V.mul(w, Math.sin(a)));
      for (let i = 0; i < s; i++) {
        const a = i / s * TAU + off, b = (i + 1) / s * TAU + off, na = dir(a), nb = dir(b);
        const A = V.add(p0, V.mul(na, r0)), B = V.add(p0, V.mul(nb, r0)), Cq = V.add(p1, V.mul(nb, r1)), D = V.add(p1, V.mul(na, r1));
        this.v(A, na, c); this.v(B, nb, c); this.v(Cq, nb, c); this.v(A, na, c); this.v(Cq, nb, c); this.v(D, na, c);
        if (cap) { const cc = c2 || c; this.tri(p1, D, Cq, cc); this.tri(p0, B, A, cc); }
      }
    }
    cone(b, r, h, c, s = 7, bottom = true, jit = 0, rnd = Math.random) {
      const t = [b[0], b[1] + h, b[2]], P = [];
      for (let i = 0; i < s; i++) { const a = i / s * TAU; P.push([b[0] + Math.cos(a) * r * (1 + (rnd() - .5) * jit), b[1] + (rnd() - .5) * jit, b[2] + Math.sin(a) * r * (1 + (rnd() - .5) * jit)]); }
      for (let i = 0; i < s; i++) { const A = P[i], Bq = P[(i + 1) % s]; this.tri(A, t, Bq, c); if (bottom) this.tri(A, Bq, b, c); }
    }
    box(cx, cy, cz, sx, sy, sz, c, ry = 0, rz = 0, rx = 0) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2, cY = Math.cos(ry), sY = Math.sin(ry), cZ = Math.cos(rz), sZ = Math.sin(rz), cX = Math.cos(rx), sX = Math.sin(rx);
      const T = (x, y, z) => { let y1 = y * cX - z * sX, z1 = y * sX + z * cX; y = y1; z = z1; let x1 = x * cZ - y * sZ; y1 = x * sZ + y * cZ; x = x1; y = y1; x1 = x * cY + z * sY; z1 = -x * sY + z * cY; return [cx + x1, cy + y, cz + z1]; };
      const P = [T(-hx, -hy, -hz), T(hx, -hy, -hz), T(hx, hy, -hz), T(-hx, hy, -hz), T(-hx, -hy, hz), T(hx, -hy, hz), T(hx, hy, hz), T(-hx, hy, hz)];
      this.quad(P[4], P[5], P[6], P[7], c); this.quad(P[1], P[0], P[3], P[2], c); this.quad(P[5], P[1], P[2], P[6], c);
      this.quad(P[0], P[4], P[7], P[3], c); this.quad(P[7], P[6], P[2], P[3], c); this.quad(P[0], P[1], P[5], P[4], c);
    }
    blob(cx, cy, cz, rx, ry, rz, c, seg = 8, rings = 5, jit = 0, rnd = Math.random) {
      const P = [];
      for (let i = 0; i <= rings; i++) {
        const th = i / rings * Math.PI, row = [];
        for (let j = 0; j < seg; j++) { const ph = j / seg * TAU, k = i > 0 && i < rings ? 1 + (rnd() - .5) * 2 * jit : 1; row.push([cx + Math.sin(th) * Math.cos(ph) * rx * k, cy + Math.cos(th) * ry * k, cz + Math.sin(th) * Math.sin(ph) * rz * k]); }
        P.push(row);
      }
      const o = [cx, cy, cz];
      for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
        const a = P[i][j], b = P[i][(j + 1) % seg], d = P[i + 1][(j + 1) % seg], e = P[i + 1][j];
        if (i > 0) this.triOut(a, b, d, c, o);
        if (i < rings - 1) this.triOut(a, d, e, c, o);
      }
    }
    ring(x, y, z, r0, r1, s, c, off = 0) {
      const p = (r, t) => [x - Math.sin(t) * r, y, z - Math.cos(t) * r];
      for (let i = 0; i < s; i++) { const a = i / s * TAU + off, b = (i + 1) / s * TAU + off; this.quad(p(r0, a), p(r0, b), p(r1, b), p(r1, a), c); }
    }
  }

  /* ---------- gölgelendirici ---------- */
  const VS = `attribute vec3 aP,aN,aC;attribute vec2 aT;uniform mat4 uVP,uM;varying vec3 vW,vN,vC;varying vec2 vT;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vN=(uM*vec4(aN,0.)).xyz;vC=aC;vT=aT;gl_Position=uVP*w;}`;
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uCam,uDir,uFog;uniform float uLight,uFogD,uTex,uTime,uBeam;uniform sampler2D uS;
uniform vec3 uSP[4];uniform vec3 uSD[4];uniform float uSO[4];
varying vec3 vW,vN,vC;varying vec2 vT;
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float spot(float c){return smoothstep(.86,.975,c)+.22*smoothstep(.7,.86,c);}
void main(){
 vec3 Vv=uCam-vW;float d=length(Vv);vec3 L=Vv/max(d,.001);
 float f=1.-exp(-d*uFogD);
 if(uBeam>.5){gl_FragColor=vec4(vec3(1.,.9,.72)*vC.r*(1.-f),1.);return;}
 if(vC.r>1.5){gl_FragColor=vec4(mix(vC-2.,uFog,f*f),1.);return;}
 vec3 b=vC;if(uTex>.5)b=texture2D(uS,vT).rgb;
 vec3 N=normalize(vN);
 float moon=max(dot(N,vec3(.39,.82,.42)),0.);
 vec3 li=vec3(.012,.015,.024)+vec3(.035,.045,.075)*moon+vec3(.5,.45,.4)*(.25+.75*uLight)*(.8/(1.+.35*d*d));
 li+=vec3(1.,.9,.72)*uLight*spot(dot(-L,uDir))/(1.+.012*d*d)*(abs(dot(N,L))*.75+.25)*2.8;
 for(int i=0;i<4;i++){vec3 Lv=uSP[i]-vW;float dd=length(Lv);vec3 Ld=Lv/max(dd,.001);
  li+=vec3(1.,.9,.72)*uSO[i]*spot(dot(-Ld,uSD[i]))/(1.+.018*dd*dd)*(abs(dot(N,Ld))*.75+.25)*2.2;}
 vec3 col=mix(b*li,uFog,f);
 col+=(hs(gl_FragCoord.xy+uTime)-.5)/128.;
 gl_FragColor=vec4(pow(max(col,0.),vec3(.85)),1.);
}`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const A = { P: gl.getAttribLocation(prog, 'aP'), N: gl.getAttribLocation(prog, 'aN'), C: gl.getAttribLocation(prog, 'aC'), T: gl.getAttribLocation(prog, 'aT') };
  for (const k in A) if (A[k] >= 0) gl.enableVertexAttribArray(A[k]);
  const U = {}; for (const n of ['uVP', 'uM', 'uCam', 'uDir', 'uFog', 'uLight', 'uFogD', 'uTex', 'uTime', 'uBeam', 'uS']) U[n] = gl.getUniformLocation(prog, n);
  for (const n of ['uSP', 'uSD', 'uSO']) U[n] = gl.getUniformLocation(prog, n + '[0]');
  const mkBuf = arr => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b, n: arr.length / 11 }; };
  const bind = B => {
    gl.bindBuffer(gl.ARRAY_BUFFER, B.b);
    gl.vertexAttribPointer(A.P, 3, gl.FLOAT, false, 44, 0); gl.vertexAttribPointer(A.N, 3, gl.FLOAT, false, 44, 12);
    gl.vertexAttribPointer(A.C, 3, gl.FLOAT, false, 44, 24); if (A.T >= 0) gl.vertexAttribPointer(A.T, 2, gl.FLOAT, false, 44, 36);
  };
  const FOG = [.008, .011, .018];
  gl.clearColor(FOG[0], FOG[1], FOG[2], 1); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  /* ---------- sayfa dokusu ---------- */
  const TEXTS = ['UYUMA', 'Göğsüme oturuyor.\nNefes alamıyorum.', 'Kırmızı külahını\ngördüm', 'Ona uzun bakma', 'ARKANA\nBAKMA', 'Köpekler bile\nsustu', 'Her gece biraz\ndaha yakın', 'Külahını çalan\nkurtulur'];
  const atlas = document.createElement('canvas'); atlas.width = atlas.height = 1024;
  function drawAtlas() {
    const c = atlas.getContext('2d'), r = KB.rngf(5);
    c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 1024);
    TEXTS.forEach((t, k) => {
      const x0 = (k % 4) * 256, y0 = (k / 4 | 0) * 320;
      c.save(); c.translate(x0, y0);
      c.fillStyle = '#d6ccb6'; c.beginPath(); c.moveTo(6, 6);
      for (let i = 0; i <= 10; i++) c.lineTo(6 + i * 24.4, 4 + r() * 6);
      for (let i = 0; i <= 12; i++) c.lineTo(248 - r() * 5, 6 + i * 25.6);
      for (let i = 10; i >= 0; i--) c.lineTo(6 + i * 24.4, 314 - r() * 7);
      c.closePath(); c.fill();
      c.strokeStyle = 'rgba(70,90,130,.22)'; c.lineWidth = 2;
      for (let y = 60; y < 300; y += 26) { c.beginPath(); c.moveTo(14, y); c.lineTo(242, y); c.stroke(); }
      for (let i = 0; i < 4; i++) { const gx = r() * 256, gy = r() * 320, gr = 30 + r() * 70, g = c.createRadialGradient(gx, gy, 0, gx, gy, gr); g.addColorStop(0, 'rgba(110,80,40,.28)'); g.addColorStop(1, 'rgba(110,80,40,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 320); }
      c.fillStyle = '#2b2b2b'; c.beginPath(); c.arc(128, 20, 5, 0, TAU); c.fill();
      c.strokeStyle = '#2a1d14'; c.fillStyle = '#2a1d14'; c.lineWidth = 3; c.lineCap = 'round';
      const dd = k % 4;
      if (dd === 0) { for (const ex of [92, 164]) { c.beginPath(); c.ellipse(ex, 230, 30, 14, 0, 0, TAU); c.stroke(); c.beginPath(); c.arc(ex, 230, 6, 0, TAU); c.fill(); } }
      else if (dd === 1) { for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(70 + i * 22, 205); c.lineTo(66 + i * 22, 270); c.stroke(); } c.beginPath(); c.moveTo(56, 260); c.lineTo(150, 214); c.stroke(); }
      else if (dd === 2) { c.fillStyle = '#16110d'; c.beginPath(); c.ellipse(128, 262, 34, 30, 0, 0, TAU); c.fill(); c.fillStyle = '#7a1d14'; c.beginPath(); c.moveTo(104, 240); c.quadraticCurveTo(122, 200, 150, 184); c.quadraticCurveTo(140, 214, 152, 240); c.fill(); c.fillStyle = '#e0b060'; c.beginPath(); c.arc(118, 262, 4, 0, TAU); c.arc(138, 262, 4, 0, TAU); c.fill(); }
      else { c.beginPath(); for (let i = 0; i < 40; i++) { const a = i * .5, rr = 4 + i * 1.3; c.lineTo(128 + Math.cos(a) * rr, 240 + Math.sin(a) * rr * .8); } c.stroke(); }
      const lines = t.split('\n'), big = t === t.toLocaleUpperCase('tr-TR');
      let fs = big ? 60 : 42;
      const setF = () => { c.font = `700 ${fs}px Caveat, 'Comic Sans MS', cursive`; };
      setF(); while (Math.max(...lines.map(l => c.measureText(l).width)) > 222 && fs > 18) { fs -= 2; setF(); }
      c.fillStyle = k === 4 ? '#5a0d08' : '#1a1410'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.translate(128, 115 - (lines.length - 1) * fs * .45); c.rotate((r() - .5) * .1);
      lines.forEach((ln, i) => c.fillText(ln, 0, i * fs * .95));
      c.restore();
    });
  }
  const tex = gl.createTexture();
  function upTex() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  drawAtlas(); upTex(); gl.uniform1i(U.uS, 0);
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('700 40px Caveat'), document.fonts.ready]).then(() => { drawAtlas(); upTex(); }).catch(() => {});

  /* ---------- karakter modelleri ---------- */
  const kbBuf = (() => {
    const g = new Geo(), r = KB.rngf(99), sk = [.07, .06, .06], dk = [.035, .03, .035], pale = [.36, .33, .31], cap = [.55, .06, .045];
    for (const s of [-1, 1]) {
      g.tube([s * .2, 1.05, -.05], [s * .3, .55, .2], .08, .06, dk, 5); g.tube([s * .3, .55, .2], [s * .32, .02, .02], .06, .045, dk, 5);
      g.blob(s * .32, .03, .1, .07, .04, .16, dk, 5, 3, 0, r);
    }
    g.tube([0, .95, -.05], [0, 1.78, .24], .24, .36, sk, 8, true);
    g.tube([0, 1.75, .24], [0, 1.98, .42], .12, .09, sk, 6);
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, top = 1.25 + r() * .5, rad = .26 + (top - .95) * .14, out = rad + .12 + r() * .15;
      g.tube([Math.cos(a) * rad, top, Math.sin(a) * rad + (top - .95) * .3], [Math.cos(a) * out, .55 + r() * .35, Math.sin(a) * out + .05], .06, .008, i % 3 ? dk : sk, 3);
    }
    for (const s of [-1, 1]) {
      const sh = [s * .36, 1.72, .24], el = [s * .52, 1.22, .38], wr = [s * .5, .62, .44];
      g.tube(sh, el, .07, .055, pale, 5); g.tube(el, wr, .055, .04, pale, 5);
      for (let f = 0; f < 4; f++) {
        const sp = (f - 1.5) * .05, tip = [wr[0] + sp + s * .03 * f, .18 + r() * .06, wr[2] + .04 + (f % 2) * .03], mid = [wr[0] + sp * .6, (wr[1] + tip[1]) / 2, wr[2] + .06];
        g.tube(wr, mid, .022, .016, pale, 4); g.tube(mid, tip, .016, .005, pale, 4);
      }
    }
    g.blob(0, 2.04, .46, .24, .29, .25, [.11, .095, .09], 9, 6, .04, r);
    for (const s of [-1, 1]) g.blob(s * .085, 2.09, .68, .038, .03, .03, [3.0, 2.78, 2.3], 6, 4, 0, r);
    const zf = x => .46 + .25 * Math.sqrt(Math.max(0, 1 - (x / .24) ** 2 - .1)) + .008, tc = [.75, .72, .62];
    for (let i = 0; i < 7; i++) {
      const xa = -.12 + i * .04, xb = xa + .04, xm = (xa + xb) / 2;
      g.tri([xa, 1.975, zf(xa)], [xb, 1.975, zf(xb)], [xm, 1.935, zf(xm)], tc);
      g.tri([xa, 1.905, zf(xa)], [xb, 1.905, zf(xb)], [xm, 1.945, zf(xm)], tc);
    }
    g.tube([0, 2.2, .43], [0, 2.27, .42], .27, .26, [.3, .03, .02], 9);
    g.tube([0, 2.22, .42], [-.02, 2.62, .3], .25, .14, cap, 9, true);
    g.tube([-.02, 2.62, .3], [.06, 2.98, .48], .14, .012, cap, 8);
    return mkBuf(g.a);
  })();
  const TEAMC = [[.55, .08, .06], [.08, .18, .5], [.22, .3, .18]];
  const avBufs = TEAMC.map(jc => {
    const g = new Geo(), pants = [.12, .12, .14], skin = [.55, .42, .33];
    g.box(-.11, .45, 0, .14, .9, .16, pants); g.box(.11, .45, 0, .14, .9, .16, pants);
    g.box(0, 1.17, 0, .46, .64, .28, jc);
    g.box(-.3, 1.12, 0, .12, .58, .14, jc, 0, -.08);
    g.box(.27, 1.3, .2, .12, .12, .5, jc);
    g.tube([.27, 1.3, .44], [.27, 1.32, .66], .045, .055, [.05, .05, .05], 6, true);
    g.blob(0, 1.62, 0, .13, .15, .13, skin, 7, 5, 0);
    g.blob(0, 1.68, -.01, .145, .12, .145, jc, 7, 4, 0);
    return mkBuf(g.a);
  });
  const beamBuf = (() => {
    const g = new Geo(), s = 14, L = 13, R = 3.4;
    for (let i = 0; i < s; i++) {
      const a = i / s * TAU, b = (i + 1) / s * TAU;
      g.v([0, 0, 0], [0, 0, 1], [.085, 0, 0]); g.v([Math.cos(a) * R, Math.sin(a) * R, L], [0, 0, 1], [0, 0, 0]); g.v([Math.cos(b) * R, Math.sin(b) * R, L], [0, 0, 1], [0, 0, 0]);
    }
    return mkBuf(g.a);
  })();

  /* ---------- dünya ---------- */
  let world = null, worldBuf = null;
  function buildWorld() {
    const g = new Geo();
    world = new KB.World(g);
    const S = 2.5, N = 88, O = -110, hsh = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
    const pts = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = O + i * S, z = O + j * S, y = hf(x, z), e = .5;
      const n = V.norm([hf(x - e, z) - hf(x + e, z), 2 * e, hf(x, z - e) - hf(x, z + e)]);
      const k = .5 + .25 * Math.sin(x * .21 + z * .13) * Math.cos(z * .17 - x * .07) + .25 * hsh(x, z);
      const t = clamp((2.8 - KB.pathD(x, z)) / 1.6, 0, 1);
      pts.push([[x, y, z], n, [lerp(lerp(.07, .11, k), .19, t), lerp(lerp(.08, .12, k), .15, t), lerp(lerp(.045, .06, k), .1, t)]]);
    }
    const at = (i, j) => pts[i * (N + 1) + j];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      for (const q of [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j)]) g.v(q[0], q[1], q[2]);
    }
    worldBuf = mkBuf(g.a);
  }

  /* ---------- sayfalar ---------- */
  let notesBuf = null;
  function buildNotes(idx) {
    const g = new Geo();
    idx.forEach((ai, k) => {
      const an = world.anchors[ai], a = an.a, nx = Math.sin(a), nz = Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a);
      const c = [an.p[0] + nx * .03, an.p[1], an.p[2] + nz * .03], w = .18, h = .23, col = k % 4, row = k / 4 | 0;
      const u0 = col * .25 + .004, u1 = u0 + .242, v0 = row * .3125 + .004, v1 = v0 + .3045, N = [nx, 0, nz], C = [1, 1, 1];
      const TL = [c[0] - rx * w, c[1] + h, c[2] - rz * w], TR = [c[0] + rx * w, c[1] + h, c[2] + rz * w], BR = [c[0] + rx * w, c[1] - h, c[2] + rz * w], BL = [c[0] - rx * w, c[1] - h, c[2] - rz * w];
      g.v(TL, N, C, u0, v0); g.v(BL, N, C, u0, v1); g.v(BR, N, C, u1, v1); g.v(TL, N, C, u0, v0); g.v(BR, N, C, u1, v1); g.v(TR, N, C, u1, v0);
    });
    if (notesBuf) gl.deleteBuffer(notesBuf.b);
    notesBuf = mkBuf(g.a);
  }

  /* ---------- ses ---------- */
  let AC = null, M = null, NB = null; const aud = {};
  function initAudio() {
    if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; return; }
    M = AC.createGain(); M.gain.value = .8; M.connect(AC.destination);
    NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loopN = () => { const s = AC.createBufferSource(); s.buffer = NB; s.loop = true; s.start(); return s; };
    { const s = loopN(), f = AC.createBiquadFilter(), g = AC.createGain(), l = AC.createOscillator(), lg = AC.createGain(); f.type = 'lowpass'; f.frequency.value = 380; g.gain.value = .16; l.frequency.value = .07; lg.gain.value = 220; l.connect(lg); lg.connect(f.frequency); l.start(); s.connect(f); f.connect(g); g.connect(M); aud.wind = g; }
    { const s = loopN(), f = AC.createBiquadFilter(), g = AC.createGain(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = .6; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(M); aud.stat = g; }
    { const g = AC.createGain(), f = AC.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 260; for (const fr of [49, 49.6, 73.4]) { const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(); } f.connect(g); g.connect(M); aud.drone = g; }
    { const o = AC.createOscillator(), t = AC.createOscillator(), tg = AC.createGain(), g = AC.createGain(); o.frequency.value = 1180; t.frequency.value = 5.5; tg.gain.value = 14; t.connect(tg); tg.connect(o.frequency); t.start(); g.gain.value = 0; o.connect(g); g.connect(M); o.start(); aud.whine = g; }
    aud.next = AC.currentTime + .5;
  }
  const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dec); };
  const panTo = v => { if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = v; p.connect(M); return p; } return M; };
  function burst(dur, type, freq, q, peak, pv) {
    if (!AC) return; const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = NB; f.type = type; f.frequency.value = freq; f.Q.value = q; env(g, t, .004, peak, dur);
    s.connect(f); f.connect(g); g.connect(pv ? panTo(pv) : M); s.start(t, Math.random() * 1.5, dur + .05);
  }
  function thump(t, v) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + .25); env(g, t, .005, v, .45); o.connect(g); g.connect(M); o.start(t); o.stop(t + .6); }
  function chirp() { const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 4300 + Math.random() * 500; g.gain.value = 0; for (let k = 0; k < 4; k++) { g.gain.setValueAtTime(0, t + k * .06); g.gain.linearRampToValueAtTime(.016, t + k * .06 + .015); g.gain.linearRampToValueAtTime(0, t + k * .06 + .04); } o.connect(g); g.connect(panTo(Math.random() * 2 - 1)); o.start(t); o.stop(t + .3); }
  function sting() { if (!AC) return; const t = AC.currentTime, f = AC.createBiquadFilter(), g = AC.createGain(); f.type = 'lowpass'; f.frequency.value = 1800; env(g, t, .01, .22, 1.6); f.connect(g); g.connect(M); for (const fr of [233, 247, 311, 466]) { const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + 1.8); } burst(.5, 'bandpass', 900, .7, .2); }
  function scream() {
    if (!AC) return; const t = AC.currentTime, g = AC.createGain(), l = AC.createOscillator(), lg = AC.createGain();
    env(g, t, .02, .5, 1.4); l.frequency.value = 18; lg.gain.value = 40; l.connect(lg); l.start(t); l.stop(t + 1.6);
    for (const det of [0, 7]) { const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(280 + det, t); o.frequency.exponentialRampToValueAtTime(760 + det, t + .25); o.frequency.exponentialRampToValueAtTime(420, t + 1.4); lg.connect(o.frequency); o.connect(g); o.start(t); o.stop(t + 1.6); }
    g.connect(M); burst(1.3, 'bandpass', 1500, .4, .5); thump(t, .9);
  }
  function birds() { if (!AC) return; for (let k = 0; k < 6; k++) { const t = AC.currentTime + k * .35 + Math.random() * .2, o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(3600, t + .12); env(g, t, .01, .05, .15); o.connect(g); g.connect(panTo(Math.random() * 2 - 1)); o.start(t); o.stop(t + .3); } }
  function audioLevels(dt) {
    if (!AC) return; const t = AC.currentTime, pages = pagesTaken(), playing = st === 'play' || st === 'spec';
    aud.stat.gain.setTargetAtTime(playing || st === 'caught' ? Math.pow(S, 1.6) * .55 : 0, t, .05);
    aud.drone.gain.setTargetAtTime(playing && pages >= 4 ? .07 + .01 * (pages - 4) : 0, t, .3);
    aud.whine.gain.setTargetAtTime(playing && pages >= 6 ? .012 : 0, t, .3);
    aud.wind.gain.setTargetAtTime(st === 'menu' || st === 'lobby' ? .06 : .16, t, .5);
    if (playing && pages >= 2) { const iv = pages >= 6 ? .72 : pages >= 4 ? .92 : 1.2; if (aud.next < t) aud.next = t + .05; if (aud.next < t + .1) { thump(aud.next, .35 + .04 * pages); aud.next += iv; } }
    if (playing && pages === 0 && Math.random() < dt * 1.1) chirp();
  }

  /* ---------- durum ---------- */
  let st = 'menu', last = performance.now(), T = 0;
  const P = { x: KB.START.x, z: KB.START.z, yaw: 0, pitch: 0, bob: 0, bobA: 0, ey: 0, step: 0 };
  let light = true, bat = 1, sta = 1, tired = false, run = false, S = 0, LD = [0, 0, -1];
  const G = { online: false, mode: 'coop', notes: [], taken: [], me: 0, others: new Map(), K: { on: false, x: 0, z: -40, yaw: 0, jump: 0 }, room: null, alive: true, t0: 0, result: null, pendingEnd: null, specIdx: 0, myGot: 0 };
  let ct = 0, wt = 0, kSeenPrev = false, lastSting = -99, cand = -1, msgT = 0, lastJump = -1;
  const pagesTaken = () => G.taken.filter(Boolean).length;
  const lightOn = () => light && bat > 0;

  function resetLocal(i) {
    P.x = KB.START.x + ((i % 6) - 2.5) * 1.3 * (G.online ? 1 : 0); P.z = KB.START.z - Math.floor(i / 6) * 1.3; P.yaw = 0; P.pitch = 0; P.bob = 0;
    light = true; bat = 1; sta = 1; tired = false; S = 0; G.alive = true; G.myGot = 0; G.result = null; G.pendingEnd = null; kSeenPrev = false;
    $('fade').style.transition = 'none'; $('fade').style.opacity = 0; $('red').style.opacity = 0;
    requestAnimationFrame(() => { $('fade').style.transition = ''; });
  }
  function beginRound(o) {
    G.mode = o.mode; G.notes = o.notes; G.taken = o.taken.map(t => t || null); G.t0 = performance.now();
    G.K = { on: false, x: 0, z: -40, yaw: 0, jump: -1 };
    buildNotes(G.notes);
    resetLocal(o.slot || 0);
    for (const sc of ['menu', 'lobby', 'end', 'pause']) $(sc).hidden = true;
    wrap.classList.add('on', 'g'); st = 'play'; T = 0;
    $('spec').style.display = 'none';
    initAudio(); lockReq();
    showMsg(G.mode === 'teams' ? 'Sayfalar için yarış. Karabasan herkesi avlıyor.' : 'Ormanda sekiz sayfa var. Hepsini bul.', coarse ? 'Toprak yolları izle · Sayfaya yaklaşınca Al düğmesi yanar' : 'Toprak yolları izle · F: fener · Shift: koş · E: sayfayı al', 6);
    updHud();
  }

  /* ---------- tek oyunculu ---------- */
  function startSolo() {
    G.online = false; G.me = 1; G.others.clear(); clearTags();
    const r = new KB.Room('SOLO'); r.add(1, myName()); r.start((Math.random() * 4294967295) >>> 0, world); G.room = r;
    beginRound({ mode: 'coop', notes: r.notes, taken: r.taken, slot: 0 });
  }
  function soloTick(dt) {
    const r = G.room, me = r.players.get(1);
    Object.assign(me, { x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch, light: lightOn(), alive: G.alive });
    r.tick(dt, world, Math.random);
    const K = r.K; G.K.on = K.on; G.K.yaw = K.yaw;
    if (K.jump !== G.K.jump || !G.K.on) { G.K.x = K.x; G.K.z = K.z; G.K.jump = K.jump; } else { G.K.x = K.x; G.K.z = K.z; }
    if (r.phase === 'end') onEnd(r.result);
  }

  /* ---------- çevrimiçi ---------- */
  const Net = { ws: null, ok: false, code: null, name: '', lobby: null, tries: 0, sendT: 0, leaving: false };
  const wsURL = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  function setOnline(ok) {
    Net.ok = ok; $('create').disabled = !ok || !world; $('join').disabled = !ok || !world;
    $('netnote').textContent = ok ? 'Sunucu hazır.' : 'Çok oyunculu mod, oyun kendi sunucusunda (ör. Render) açıldığında çalışır. Burada tek başına oynayabilirsin.';
  }
  function probe() {
    if (!/^https?:$/.test(location.protocol)) return setOnline(false);
    let done = false; const fin = ok => { if (!done) { done = true; setOnline(ok); } };
    try {
      const ws = new WebSocket(wsURL()), to = setTimeout(() => { try { ws.close(); } catch (e) {} fin(false); }, 6000);
      ws.onopen = () => { clearTimeout(to); ws.close(); fin(true); };
      ws.onerror = () => { clearTimeout(to); fin(false); };
    } catch (e) { fin(false); }
  }
  function send(o) { if (Net.ws && Net.ws.readyState === 1) Net.ws.send(JSON.stringify(o)); }
  function connect(first) {
    return new Promise((res, rej) => {
      let ws; try { ws = new WebSocket(wsURL()); } catch (e) { rej(e); return; }
      const to = setTimeout(() => { try { ws.close(); } catch (e) {} rej(new Error('timeout')); }, 8000);
      ws.onopen = () => { clearTimeout(to); Net.ws = ws; Net.tries = 0; ws.send(JSON.stringify(first)); res(); };
      ws.onerror = () => { clearTimeout(to); rej(new Error('ws')); };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } onNet(m); };
      ws.onclose = () => { if (Net.ws === ws) { Net.ws = null; onDrop(); } };
    });
  }
  function onDrop() {
    if (Net.leaving || !G.online) return;
    if (Net.tries++ > 5) { leaveOnline('Sunucuyla bağlantı koptu.'); return; }
    feed('Bağlantı koptu, yeniden bağlanılıyor…');
    setTimeout(() => connect({ t: 'join', code: Net.code, name: Net.name }).catch(() => onDrop()), 1500);
  }
  function leaveOnline(err) {
    Net.leaving = true; if (Net.ws) try { Net.ws.close(); } catch (e) {}
    Net.ws = null; G.online = false; G.others.clear(); clearTags();
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    toMenu(); if (err) $('merr').textContent = err;
  }
  async function online(first) {
    $('merr').textContent = ''; Net.name = myName(); Net.leaving = false; first.name = Net.name;
    initAudio();
    try { await connect(first); G.online = true; } catch (e) { $('merr').textContent = 'Sunucuya bağlanılamadı. Biraz bekleyip tekrar dene (ücretsiz sunucu uyanıyor olabilir).'; }
  }
  function onNet(m) {
    switch (m.t) {
      case 'joined': G.me = m.you; Net.code = m.code; try { history.replaceState(null, '', '?oda=' + m.code); } catch (e) {} if (st === 'menu') showLobby(); break;
      case 'lobby': Net.lobby = m; for (const p of m.players) { const o = G.others.get(p.id); if (o) { o.name = p.name; o.team = p.team; } }
        if (m.phase === 'lobby' && st !== 'lobby') showLobby();
        if (st === 'lobby') renderLobby(); break;
      case 'start': {
        G.online = true; G.others.clear(); clearTags(); let slot = 0;
        m.players.forEach((p, i) => { if (p.id === G.me) slot = i; else G.others.set(p.id, mkOther(p)); });
        beginRound({ mode: m.mode, notes: m.notes, taken: m.taken, slot }); break;
      }
      case 's': if (st === 'play' || st === 'caught' || st === 'spec') applySnap(m); break;
      case 'took': onTook(m.i, m.by, m.team); break;
      case 'died': if (m.id !== G.me) { const o = G.others.get(m.id); if (o) { o.alive = false; feed(`${o.name} yakalandı`); } } break;
      case 'end': onEnd(m.res); break;
      case 'err': $('merr').textContent = m.m; $('lerr').textContent = m.m; if (st === 'menu') { Net.leaving = true; if (Net.ws) Net.ws.close(); G.online = false; } break;
    }
  }
  const mkOther = p => ({ id: p.id, name: p.name, team: p.team, x: p.x, z: p.z, yaw: 0, pitch: 0, light: true, alive: true, tx: p.x, tz: p.z, tyaw: 0, tpitch: 0 });
  function applySnap(m) {
    const seen = new Set();
    for (const a of m.p) {
      const [id, x, z, yaw, pitch, l, al, team] = a; seen.add(id);
      if (id === G.me) continue;
      let o = G.others.get(id);
      if (!o) { const lp = Net.lobby && Net.lobby.players.find(q => q.id === id); o = mkOther({ id, name: lp ? lp.name : 'Oyuncu', team, x, z }); G.others.set(id, o); }
      Object.assign(o, { tx: x, tz: z, tyaw: yaw, tpitch: pitch, light: !!l, alive: !!al, team });
    }
    for (const id of [...G.others.keys()]) if (!seen.has(id)) { G.others.delete(id); dropTag(id); }
    const [on, kx, kz, kyaw, jump] = m.k;
    G.K.on = !!on; G.K.tyaw = kyaw;
    if (jump !== G.K.jump || Math.hypot(kx - G.K.x, kz - G.K.z) > 4) { G.K.x = kx; G.K.z = kz; G.K.yaw = kyaw; G.K.jump = jump; }
    G.K.tx = kx; G.K.tz = kz;
  }
  function onlineTick(dt) {
    const k = 1 - Math.exp(-dt * 12);
    for (const o of G.others.values()) {
      o.x = lerp(o.x, o.tx, k); o.z = lerp(o.z, o.tz, k); o.pitch = lerp(o.pitch, o.tpitch, k);
      let d = o.tyaw - o.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); o.yaw += d * k;
    }
    if (G.K.tx != null) { G.K.x = lerp(G.K.x, G.K.tx, k); G.K.z = lerp(G.K.z, G.K.tz, k); let d = G.K.tyaw - G.K.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); G.K.yaw += d * k; }
    Net.sendT -= dt;
    if (Net.sendT <= 0 && G.alive && st === 'play') { Net.sendT = 1 / 15; send({ t: 'st', x: +P.x.toFixed(2), z: +P.z.toFixed(2), y: +P.yaw.toFixed(3), p: +P.pitch.toFixed(3), l: lightOn() ? 1 : 0 }); }
  }

  /* ---------- lobi ---------- */
  function showLobby() {
    for (const sc of ['menu', 'end', 'pause']) $(sc).hidden = true;
    $('lobby').hidden = false; wrap.classList.remove('on', 'g'); st = 'lobby'; unlock(); gl.clear(gl.COLOR_BUFFER_BIT); $('fade').style.opacity = 0; $('red').style.opacity = 0; $('spec').style.display = 'none';
    const url = location.origin + location.pathname + '?oda=' + Net.code;
    $('lcode').textContent = Net.code; $('llink').textContent = url; drawQR(url);
    renderLobby();
  }
  function renderLobby() {
    const L = Net.lobby; if (!L) return;
    const host = L.host === G.me, teams = L.mode === 'teams';
    for (const b of $('modes').children) { b.classList.toggle('sel', b.dataset.mode === L.mode); b.disabled = !host; }
    $('mdesc').textContent = teams ? 'İki takım aynı sekiz sayfa için yarışır, Karabasan herkesi avlar. Sayfalar bitince çok sayfası olan kazanır; eşitlikte hayatta kalanı çok olan. Bir takımın herkesi yakalanırsa öteki takım kazanır.' : 'Herkes aynı takımda. Sekiz sayfanın hepsi bulununca kazanırsınız; herkes yakalanırsa Karabasan kazanır.';
    const box = $('teams'); box.className = 'teams' + (teams ? '' : ' one'); box.textContent = '';
    const col = (title, cls, list) => {
      const d = document.createElement('div'), h = document.createElement('h3'), ul = document.createElement('ul');
      d.className = 'tm ' + cls; h.textContent = title + ' · ' + list.length; d.append(h, ul);
      for (const p of list) { const li = document.createElement('li'); li.textContent = p.name; if (p.id === G.me || p.id === L.host) { const i = document.createElement('i'); i.textContent = [p.id === G.me ? ' (sen)' : '', p.id === L.host ? ' · host' : ''].join(''); li.append(i); } ul.append(li); }
      box.append(d);
    };
    if (teams) { col('Kırmızı takım', 'r', L.players.filter(p => p.team === 0)); col('Mavi takım', 'b', L.players.filter(p => p.team === 1)); }
    else col('Oyuncular', '', L.players);
    $('swap').hidden = !teams;
    $('lstart').hidden = !host;
    $('lwait').textContent = host ? (L.players.length < 2 ? 'Tek başına da başlatabilirsin; arkadaşların sonradan katılabilir.' : '') : 'Host oyunu başlatınca başlayacak.';
    if (L.phase === 'play' && st === 'lobby') $('lwait').textContent = 'Oyun sürüyor, birazdan katılacaksın…';
  }
  $('modes').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) send({ t: 'mode', mode: b.dataset.mode }); });
  $('swap').onclick = () => { const me = Net.lobby && Net.lobby.players.find(p => p.id === G.me); if (me) send({ t: 'team', team: me.team ? 0 : 1 }); };
  $('lstart').onclick = () => { initAudio(); send({ t: 'start' }); };
  $('lleave').onclick = () => leaveOnline();
  $('copy').onclick = async () => { const t = $('llink').textContent; try { await navigator.clipboard.writeText(t); $('copy').textContent = 'Kopyalandı'; } catch (e) { $('copy').textContent = 'Linki seçip kopyala'; } setTimeout(() => { $('copy').textContent = 'Linki kopyala'; }, 1800); };

  /* ---------- QR kod (bayt kipi, sürüm 1-6, M/L) ---------- */
  function qrMake(text) {
    const data = [...new TextEncoder().encode(text)];
    const TB = { M: { cap: [16, 28, 44, 64, 86, 108], blk: [1, 1, 1, 2, 2, 4], ec: [10, 16, 26, 18, 24, 16], fb: 0 }, L: { cap: [19, 34, 55, 80, 108, 136], blk: [1, 1, 1, 1, 1, 2], ec: [7, 10, 15, 20, 26, 18], fb: 1 } };
    let ver = -1, lv = 'M';
    for (const l of ['M', 'L']) { for (let v = 0; v < 6; v++) if (data.length <= TB[l].cap[v] - 2) { ver = v; break; } if (ver >= 0) { lv = l; break; } }
    if (ver < 0) return null;
    const t = TB[lv], cap = t.cap[ver], VV = ver + 1, size = 17 + 4 * VV, bits = [];
    const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(data.length, 8); for (const b of data) put(b, 8);
    put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const cw = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; cw.push(b); }
    for (let p = 0; cw.length < cap; p ^= 1) cw.push(p ? 0x11 : 0xEC);
    const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
    const ecn = t.ec[ver], nb = t.blk[ver], bl = cap / nb, div = new Array(ecn).fill(0); div[ecn - 1] = 1; let root = 1;
    for (let i = 0; i < ecn; i++) { for (let j = 0; j < ecn; j++) { div[j] = mul(div[j], root); if (j + 1 < ecn) div[j] ^= div[j + 1]; } root = mul(root, 2); }
    const blocks = [], ecs = [];
    for (let b = 0; b < nb; b++) { const d = cw.slice(b * bl, (b + 1) * bl), r = new Array(ecn).fill(0); for (const x of d) { const f = x ^ r.shift(); r.push(0); for (let i = 0; i < ecn; i++) r[i] ^= mul(div[i], f); } blocks.push(d); ecs.push(r); }
    const out = []; for (let i = 0; i < bl; i++) for (const d of blocks) out.push(d[i]); for (let i = 0; i < ecn; i++) for (const e of ecs) out.push(e[i]);
    const Mx = [], F = []; for (let i = 0; i < size; i++) { Mx.push(new Array(size).fill(false)); F.push(new Array(size).fill(false)); }
    const set = (x, y, d) => { Mx[y][x] = d; F[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= size || y >= size) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (VV > 1) { const a = size - 7; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, a + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
    const fmt = mask => {
      const d = (t.fb << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412, g = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i)); set(8, size - 8, true);
    };
    fmt(0);
    let k = 0; const total = out.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!F[y][x] && k < total) { Mx[y][x] = ((out[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; }
      }
    }
    const MF = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const apply = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && MF[m](x, y)) Mx[y][x] = !Mx[y][x]; };
    const penalty = () => {
      let p = 0;
      for (let pass = 0; pass < 2; pass++) for (let a = 0; a < size; a++) {
        let run = 1, s = '';
        for (let b = 0; b < size; b++) { const v = pass ? Mx[b][a] : Mx[a][b]; s += v ? '1' : '0'; if (b > 0) { const pv = pass ? Mx[b - 1][a] : Mx[a][b - 1]; if (v === pv) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
        let q = -1; while ((q = s.indexOf('1011101', q + 1)) !== -1) if (s.slice(Math.max(0, q - 4), q) === '0000' || s.slice(q + 7, q + 11) === '0000') p += 40;
      }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = Mx[y][x]; if (c === Mx[y][x + 1] && c === Mx[y + 1][x] && c === Mx[y + 1][x + 1]) p += 3; }
      let dark = 0; for (const r of Mx) for (const v of r) if (v) dark++;
      return p + Math.floor(Math.abs(dark * 20 / (size * size) - 10)) * 10;
    };
    let best = 0, bp = 1e9;
    for (let m = 0; m < 8; m++) { apply(m); fmt(m); const p = penalty(); if (p < bp) { bp = p; best = m; } apply(m); }
    apply(best); fmt(best);
    return { size, get: (x, y) => Mx[y][x] };
  }
  function drawQR(text) {
    const c = $('qr'), x = c.getContext('2d'), q = qrMake(text);
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    if (!q) { c.hidden = true; return; } c.hidden = false;
    const n = q.size + 8, s = Math.floor(c.width / n), o = Math.floor((c.width - s * n) / 2) + 4 * s;
    x.fillStyle = '#000';
    for (let yy = 0; yy < q.size; yy++) for (let xx = 0; xx < q.size; xx++) if (q.get(xx, yy)) x.fillRect(o + xx * s, o + yy * s, s, s);
  }

  /* ---------- girdi ---------- */
  const keys = {};
  let locked = false, hadLock = false, drag = false;
  function lockReq() { if (matchMedia('(pointer: coarse)').matches) return; try { const r = cv.requestPointerLock && cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  function unlock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {} }
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === cv;
    if (locked) hadLock = true; else if (st === 'play' && hadLock) pause();
  });
  const look = (dx, dy) => { P.yaw += dx * .0022; P.pitch = clamp(P.pitch - dy * .0022, -1.2, 1.2); };
  cv.addEventListener('mousedown', e => {
    if (st === 'spec') { G.specIdx++; return; }
    if (st !== 'play' || e.button !== 0) return;
    if (!locked) { lockReq(); drag = true; }
    take();
  });
  addEventListener('mouseup', () => { drag = false; });
  addEventListener('mousemove', e => { if (st === 'play' && (locked || drag)) look(e.movementX || 0, e.movementY || 0); });
  addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (st === 'spec' && (e.code === 'Space' || e.code === 'KeyE')) { G.specIdx++; e.preventDefault(); return; }
    if (st !== 'play') { if (st === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) resume(); return; }
    keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyF' && !e.repeat) toggleLight();
    if ((e.code === 'KeyE' || e.code === 'Space') && !e.repeat) take();
    if (e.code === 'KeyP' || (e.code === 'Escape' && !locked)) { pause(); unlock(); }
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  const coarse = matchMedia('(pointer: coarse)').matches; if (coarse) wrap.classList.add('touch');
  const tMove = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, tLook = { id: null, x: 0, y: 0 }; let tRun = false;
  const stick = $('stick'), knob = $('knob'), lz = $('lz'), rz = $('rz');
  lz.addEventListener('pointerdown', e => { tMove.id = e.pointerId; tMove.ox = e.clientX; tMove.oy = e.clientY; tMove.x = tMove.y = 0; stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; try { lz.setPointerCapture(e.pointerId); } catch (_) {} });
  lz.addEventListener('pointermove', e => { if (e.pointerId !== tMove.id) return; let dx = e.clientX - tMove.ox, dy = e.clientY - tMove.oy; const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; } tMove.x = dx / 50; tMove.y = dy / 50; knob.style.transform = `translate(${dx}px,${dy}px)`; });
  const endMove = e => { if (e.pointerId !== tMove.id) return; tMove.id = null; tMove.x = tMove.y = 0; stick.style.display = 'none'; knob.style.transform = ''; };
  lz.addEventListener('pointerup', endMove); lz.addEventListener('pointercancel', endMove);
  rz.addEventListener('pointerdown', e => { if (st === 'spec') { G.specIdx++; return; } tLook.id = e.pointerId; tLook.x = e.clientX; tLook.y = e.clientY; try { rz.setPointerCapture(e.pointerId); } catch (_) {} });
  rz.addEventListener('pointermove', e => { if (e.pointerId !== tLook.id || st !== 'play') return; look((e.clientX - tLook.x) * 1.8, (e.clientY - tLook.y) * 1.8); tLook.x = e.clientX; tLook.y = e.clientY; });
  const endLook = e => { if (e.pointerId === tLook.id) tLook.id = null; };
  rz.addEventListener('pointerup', endLook); rz.addEventListener('pointercancel', endLook);
  $('tLight').onclick = () => toggleLight(); $('tTake').onclick = () => take();
  $('tRun').addEventListener('pointerdown', () => { tRun = true; }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('tRun').addEventListener(ev, () => { tRun = false; });
  function toggleLight() { if (st !== 'play') return; light = !light; burst(.03, 'highpass', 3000, .5, .12); }

  /* ---------- oyun akışı ---------- */
  function take() {
    if (st !== 'play' || cand < 0) return;
    if (G.online) { send({ t: 'take', i: cand }); return; }
    const r = G.room.take(1, cand, world); if (r) onTook(cand, 1, r.team);
  }
  function onTook(i, by, team) {
    if (G.taken[i]) return;
    G.taken[i] = { by, team }; const n = pagesTaken();
    if (by === G.me) {
      G.myGot++; burst(.35, 'highpass', 2500, .7, .25);
      showMsg(TEXTS[i].replace('\n', ' '), G.mode === 'teams' ? scoreLine() : `Sayfa ${n}/8`, 3.5);
    } else {
      const o = G.others.get(by), d = o ? Math.hypot(o.x - P.x, o.z - P.z) : 99;
      if (d < 15) burst(.35, 'highpass', 2500, .7, .12);
      feed(`${o ? o.name : 'Biri'} bir sayfa buldu (${n}/8)`);
    }
    updHud();
  }
  const scoreLine = () => { const s = [0, 0]; for (const t of G.taken) if (t) s[t.team]++; return `Kırmızı ${s[0]} · Mavi ${s[1]} · Kalan ${8 - s[0] - s[1]}`; };
  function updHud() {
    const pg = $('pg'); pg.textContent = '';
    if (G.mode === 'teams') {
      const s = [0, 0]; for (const t of G.taken) if (t) s[t.team]++;
      const a = document.createElement('span'), b = document.createElement('span'); a.className = 'r'; b.className = 'b';
      a.textContent = `Kırmızı ${s[0]}`; b.textContent = `Mavi ${s[1]}`;
      pg.append(a, ' · ', b, ` · Kalan ${8 - s[0] - s[1]}`);
    } else pg.textContent = `Sayfa ${pagesTaken()}/8`;
  }
  function caught() {
    if (!G.alive) return;
    G.alive = false; st = 'caught'; ct = 0; S = 1; scream(); unlock(); $('msg').style.opacity = 0; msgT = 0;
    if (G.online) send({ t: 'dead' }); else G.room.kill(1);
    $('red').style.opacity = 1;
  }
  function onEnd(res) {
    if (G.result) return;
    G.result = res;
    if (st === 'caught') { G.pendingEnd = res; return; }
    const win = res.kind === 'coop' ? res.win : false;
    if (win && G.alive) { st = 'won'; wt = 0; $('fade').style.opacity = 1; birds(); const rid = G.t0; setTimeout(() => { if (G.t0 === rid && st === 'won') showEnd(res); }, 3200); }
    else showEnd(res);
  }
  function showEnd(res) {
    st = 'end'; wrap.classList.remove('on'); unlock(); $('spec').style.display = 'none';
    const secs = res.t != null ? res.t : Math.round((performance.now() - G.t0) / 1000), tm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    let title, text;
    if (res.kind === 'teams') {
      const nm = ['Kırmızı takım', 'Mavi takım'], s = res.scores || [0, 0];
      if (res.winner === -2) { title = 'KARABASAN KAZANDI'; text = 'İki takımdan da kimse sabahı göremedi.'; }
      else if (res.winner === -1) { title = 'BERABERE'; text = `Sayfalar ${s[0]}–${s[1]}, hayatta kalanlar da eşit.`; }
      else {
        title = nm[res.winner].toLocaleUpperCase('tr-TR') + ' KAZANDI';
        text = res.why === 'elim' ? `${nm[1 - res.winner]} tamamen yakalandı.` : res.why === 'alive' ? `Sayfalar ${s[0]}–${s[1]} berabere; hayatta kalan daha çoktu.` : `Sayfalar: Kırmızı ${s[0]}, Mavi ${s[1]}.`;
        const me = Net.lobby && Net.lobby.players.find(p => p.id === G.me);
        if (me) text += me.team === res.winner ? ' Senin takımın!' : ' Bu sefer olmadı.';
      }
    } else if (res.win) { title = 'SABAH OLDU'; text = G.online ? 'Sekiz sayfanın hepsi bulundu. Hepiniz kurtuldunuz.' : 'Sekiz sayfanın hepsini buldun. Bu gece hayatta kaldın.'; }
    else { title = G.online ? 'KARABASAN KAZANDI' : 'YAKALANDIN'; text = G.online ? 'Kimse sabahı göremedi.' : 'Karabasan seni buldu.'; }
    $('etitle').textContent = title; $('etext').textContent = text;
    const stats = [['Süre', tm], ['Bulunan sayfa', `${res.pages != null ? res.pages : pagesTaken()}/8`], ['Senin bulduğun', String(G.myGot)]];
    const es = $('estats'); es.textContent = '';
    for (const [k, v] of stats) { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = v; d.append(b, k); es.append(d); }
    const host = G.online && Net.lobby && Net.lobby.host === G.me;
    $('again').hidden = G.online && !host; $('again').textContent = G.online ? 'Lobiye dön' : 'Tekrar oyna';
    $('emenu').textContent = G.online ? 'Odadan çık' : 'Menüye dön';
    $('enote').textContent = G.online && !host ? 'Host yeni tur açınca lobiye döneceksiniz.' : '';
    $('end').hidden = false;
  }
  $('again').onclick = () => { if (G.online) send({ t: 'lobby' }); else { $('end').hidden = true; startSolo(); } };
  $('emenu').onclick = () => { if (G.online) leaveOnline(); else toMenu(); };
  function toMenu() {
    for (const sc of ['lobby', 'end', 'pause']) $(sc).hidden = true;
    $('menu').hidden = false; wrap.classList.remove('on', 'g'); st = 'menu'; unlock(); clearTags(); gl.clear(gl.COLOR_BUFFER_BIT); $('fade').style.opacity = 0;
    if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  }
  function pause() {
    if (st !== 'play') return;
    for (const k in keys) keys[k] = false;
    if (G.online) { $('ptitle').textContent = 'Oyun sürüyor'; $('ptext').textContent = 'Çok oyunculu oyunda zaman durmaz. Dönmek için devam et.'; $('quit').textContent = 'Odadan çık'; }
    else { $('ptitle').textContent = 'Duraklatıldı'; $('ptext').textContent = 'Orman seni bekliyor.'; $('quit').textContent = 'Menüye dön'; st = 'pause'; if (AC) AC.suspend().catch(() => {}); }
    $('pause').hidden = false;
  }
  function resume() {
    $('pause').hidden = true;
    if (st === 'pause') { st = 'play'; if (AC) AC.resume().catch(() => {}); }
    last = performance.now(); lockReq();
  }
  $('resume').onclick = resume;
  $('quit').onclick = () => { $('pause').hidden = true; if (G.online) leaveOnline(); else toMenu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && st === 'play' && !G.online) pause(); });

  function showMsg(a, b, secs) {
    const m = $('msg'); m.textContent = a;
    if (b) { const s = document.createElement('small'); s.textContent = b; m.append(s); }
    m.style.opacity = 1; msgT = secs;
  }
  function feed(text) {
    const f = $('feed'), s = document.createElement('span'); s.textContent = text; f.prepend(s);
    while (f.children.length > 4) f.lastChild.remove();
    setTimeout(() => { s.style.opacity = 0; setTimeout(() => s.remove(), 1000); }, 4500);
  }
  const tags = new Map();
  function clearTags() { $('tags').textContent = ''; tags.clear(); }
  function dropTag(id) { const t = tags.get(id); if (t) { t.remove(); tags.delete(id); } }

  /* ---------- güncelleme ---------- */
  function update(dt) {
    T += dt;
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').style.opacity = 0; }
    if (st === 'play') {
      let mx = 0, mz = 0;
      if (keys.KeyW || keys.ArrowUp) mz += 1; if (keys.KeyS || keys.ArrowDown) mz -= 1; if (keys.KeyD) mx += 1; if (keys.KeyA) mx -= 1;
      if (keys.ArrowLeft) P.yaw -= 1.9 * dt; if (keys.ArrowRight) P.yaw += 1.9 * dt;
      mx += tMove.x; mz -= tMove.y;
      const ml = Math.min(1, Math.hypot(mx, mz));
      const want = (keys.ShiftLeft || keys.ShiftRight || tRun) && ml > .1 && mz > 0;
      run = want && sta > 0 && !tired;
      if (run) { sta -= dt / 5; if (sta <= 0) { sta = 0; tired = true; } } else { sta = Math.min(1, sta + dt / 9); if (sta > .35) tired = false; }
      if (ml > .01) {
        const sp = (run ? 4.6 : 2.5) * ml, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
        let vx = sy * mz + cy * mx, vz = -cy * mz + sy * mx; const vl = Math.hypot(vx, vz) || 1;
        P.x += vx / vl * sp * dt; P.z += vz / vl * sp * dt; world.collide(P, .35);
        P.bob += sp * dt * 2.3; P.bobA = lerp(P.bobA, 1, dt * 6);
        const stp = Math.floor(P.bob / Math.PI); if (stp !== P.step) { P.step = stp; burst(.09, 'bandpass', 700 + Math.random() * 500, 1.2, run ? .16 : .1); }
      } else P.bobA = lerp(P.bobA, 0, dt * 6);
      if (light) bat = Math.max(0, bat - dt / 600);
    }
    P.ey = hf(P.x, P.z) + EYE + (RM ? 0 : Math.sin(P.bob) * .045 * P.bobA);
    if (G.online) onlineTick(dt); else if (G.room && (st === 'play' || st === 'caught' || st === 'won')) soloTick(dt);

    const fwd = [Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)];
    const k = 1 - Math.exp(-dt * 10); LD = V.norm([lerp(LD[0], fwd[0], k), lerp(LD[1], fwd[1], k), lerp(LD[2], fwd[2], k)]);

    cand = -1;
    if (st === 'play') {
      let bd = 3.1;
      G.notes.forEach((ai, i) => {
        if (G.taken[i]) return; const a = world.anchors[ai].p, d = [a[0] - P.x, a[1] - P.ey, a[2] - P.z], l = Math.hypot(d[0], d[1], d[2]);
        if (l < bd && V.dot(fwd, V.mul(d, 1 / l)) > .65) { bd = l; cand = i; }
      });
      const pr = $('pr'); pr.textContent = coarse ? 'Sayfa burada · Al düğmesine bas' : 'E · sayfayı al'; pr.style.opacity = cand >= 0 ? 1 : 0; $('tTake').classList.toggle('ready', cand >= 0);

      if (G.K.on && G.K.jump !== lastJump) {
        lastJump = G.K.jump; const dx = G.K.x - P.x, dz = G.K.z - P.z, dl = Math.hypot(dx, dz) || 1;
        if (dl < 26) { const pan = clamp((dx * Math.cos(P.yaw) + dz * Math.sin(P.yaw)) / dl, -1, 1), v = .32 * (1 - dl / 30); burst(.05, 'highpass', 1700, .8, v, pan || .01); setTimeout(() => burst(.07, 'bandpass', 900, 1, v * .8, pan || .01), 90); }
      }
      if (G.K.on) {
        const me = { x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch, light: lightOn() }, d = KB.sees(world, G.K, me), dist = Math.hypot(G.K.x - P.x, G.K.z - P.z), pages = pagesTaken();
        if (d >= 0) S += dt * (1.7 / Math.max(d, 1.5)) * (.65 + .07 * pages); else S -= dt * .2;
        if (dist < 7) S += dt * .12 * (7 - dist) / 7;
        S = clamp(S, 0, 1);
        const seen = d >= 0;
        if (seen && !kSeenPrev && dist < 18 && T - lastSting > 6) { sting(); lastSting = T; }
        kSeenPrev = seen;
        if (S >= 1 || dist < 1.7) caught();
      } else S = Math.max(0, S - dt * .2);
      $('bat').style.width = (bat * 100).toFixed(1) + '%'; $('sta').style.width = (sta * 100).toFixed(1) + '%';
    }
    if (st === 'caught') {
      ct += dt;
      if (ct > 1.6) {
        $('red').style.opacity = 0;
        const anyAlive = G.online && [...G.others.values()].some(o => o.alive);
        if (G.pendingEnd) { const r = G.pendingEnd; G.pendingEnd = null; st = 'end'; showEnd(r); }
        else if (anyAlive) { st = 'spec'; S = .1; }
        else if (!G.online) { /* son tick'i bekle */ }
      }
    }
    if (st === 'spec') {
      const list = [...G.others.values()].filter(o => o.alive);
      const sp = $('spec');
      if (list.length) { const o = list[G.specIdx % list.length]; sp.style.display = 'block'; sp.textContent = `Yakalandın · ${o.name} izleniyor${coarse ? '' : ' (tık: değiştir)'}`; }
      else sp.style.display = 'none';
      S = Math.max(.08, S - dt * .3);
    }
    audioLevels(dt);
  }

  /* ---------- çizim ---------- */
  let VP = I4;
  function resize() { const d = Math.min(devicePixelRatio || 1, 1.5) * .9, w = wrap.clientWidth, h = wrap.clientHeight; cv.width = Math.max(1, w * d | 0); cv.height = Math.max(1, h * d | 0); gl.viewport(0, 0, cv.width, cv.height); }
  addEventListener('resize', resize); resize();
  const spA = new Float32Array(12), sdA = new Float32Array(12), soA = new Float32Array(4);
  function render() {
    let ex = P.x, ez = P.z, ey = P.ey, yaw = P.yaw, pitch = P.pitch, specId = null, lit = lightOn() && (st === 'play' || st === 'caught' || st === 'won');
    if (st === 'spec') {
      const list = [...G.others.values()].filter(o => o.alive);
      if (list.length) { const o = list[G.specIdx % list.length]; ex = o.x; ez = o.z; ey = hf(o.x, o.z) + EYE; yaw = o.yaw; pitch = o.pitch; specId = o.id; lit = o.light; }
    }
    if (st === 'caught') { yaw += (Math.random() - .5) * .04; pitch = lerp(pitch, 0, .2) + (Math.random() - .5) * .04; }
    let li = lit ? 1 : 0;
    if (li && bat < .12 && st !== 'spec') li *= Math.random() < .08 ? .15 : .6 + bat * 3;
    if (li && S > .45 && Math.random() < S * .25) li *= .2;
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const eye = [ex, ey, ez];
    VP = mmul(persp(cv.width < cv.height ? 1.45 : 1.22, cv.width / cv.height, .05, 140), lookAt(eye, [ex + f[0], ey + f[1], ez + f[2]], [0, 1, 0]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniform3fv(U.uCam, eye);
    gl.uniform3fv(U.uDir, st === 'spec' ? f : LD); gl.uniform1f(U.uLight, li);
    gl.uniform3fv(U.uFog, FOG); gl.uniform1f(U.uFogD, .065); gl.uniform1f(U.uTime, T % 100); gl.uniform1f(U.uBeam, 0);
    // diğer oyuncuların fenerleri
    soA.fill(0); const lights = [];
    for (const o of G.others.values()) if (o.alive && o.light && o.id !== specId) lights.push([Math.hypot(o.x - ex, o.z - ez), o]);
    lights.sort((a, b) => a[0] - b[0]);
    lights.slice(0, 4).forEach(([, o], i) => {
      const of = [Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), -Math.cos(o.yaw) * Math.cos(o.pitch)];
      spA.set([o.x + of[0] * .5, hf(o.x, o.z) + 1.35, o.z + of[2] * .5], i * 3); sdA.set(of, i * 3); soA[i] = 1;
    });
    gl.uniform3fv(U.uSP, spA); gl.uniform3fv(U.uSD, sdA); gl.uniform1fv(U.uSO, soA);
    gl.uniformMatrix4fv(U.uM, false, I4); gl.uniform1f(U.uTex, 0);
    bind(worldBuf); gl.drawArrays(gl.TRIANGLES, 0, worldBuf.n);
    if (notesBuf) { gl.uniform1f(U.uTex, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); bind(notesBuf); G.notes.forEach((_, i) => { if (!G.taken[i]) gl.drawArrays(gl.TRIANGLES, i * 6, 6); }); gl.uniform1f(U.uTex, 0); }
    const beams = [];
    for (const o of G.others.values()) {
      if (!o.alive || o.id === specId) continue;
      const y = hf(o.x, o.z), bob = Math.abs(Math.sin(T * 6 + o.id)) * .02;
      gl.uniformMatrix4fv(U.uM, false, mmul(Tm(o.x, y + bob, o.z), Ry(Math.PI - o.yaw)));
      const b = avBufs[G.mode === 'teams' ? o.team : 2]; bind(b); gl.drawArrays(gl.TRIANGLES, 0, b.n);
      if (o.light) beams.push(o);
    }
    if (G.K.on || st === 'caught') {
      let kx = G.K.x, kz = G.K.z, ky = hf(kx, kz), kyaw = G.K.yaw, lean = .08 + (S > .5 ? Math.sin(T * 40) * .03 : 0);
      if (st === 'caught') { const dd = 1.9 - Math.min(ct, .5) * .5; kx = P.x + Math.sin(P.yaw) * dd; kz = P.z - Math.cos(P.yaw) * dd; ky = P.ey - 2.12; kyaw = Math.atan2(P.x - kx, P.z - kz); lean = .04 + Math.sin(ct * 30) * .03; }
      gl.uniformMatrix4fv(U.uM, false, mmul(mmul(Tm(kx, ky, kz), Ry(kyaw)), mmul(Rx(lean), Rz(Math.sin(T * 1.3) * .03))));
      bind(kbBuf); gl.drawArrays(gl.TRIANGLES, 0, kbBuf.n);
    }
    if (beams.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniform1f(U.uBeam, 1); bind(beamBuf);
      for (const o of beams) {
        const y = hf(o.x, o.z), of = [Math.sin(o.yaw), 0, -Math.cos(o.yaw)];
        gl.uniformMatrix4fv(U.uM, false, mmul(mmul(Tm(o.x + of[0] * .5 + Math.cos(o.yaw) * .27, y + 1.32, o.z + of[2] * .5 + Math.sin(o.yaw) * .27), Ry(Math.PI - o.yaw)), Rx(-o.pitch)));
        gl.drawArrays(gl.TRIANGLES, 0, beamBuf.n);
      }
      gl.uniform1f(U.uBeam, 0); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // isim etiketleri
    const W = wrap.clientWidth, H = wrap.clientHeight, alive = new Set();
    for (const o of G.others.values()) {
      if (!o.alive || o.id === specId) continue;
      const wx = o.x, wy = hf(o.x, o.z) + 2.05, wz = o.z, d = Math.hypot(wx - ex, wz - ez);
      const c = [VP[0] * wx + VP[4] * wy + VP[8] * wz + VP[12], VP[1] * wx + VP[5] * wy + VP[9] * wz + VP[13], VP[3] * wx + VP[7] * wy + VP[11] * wz + VP[15]];
      let t = tags.get(o.id);
      if (!t) { t = document.createElement('div'); t.className = 'tag'; $('tags').append(t); tags.set(o.id, t); }
      t.textContent = o.name; t.className = 'tag' + (G.mode === 'teams' ? (o.team ? ' b' : ' r') : '');
      if (c[2] > .1 && d < 30) { t.style.display = 'block'; t.style.left = ((c[0] / c[2] * .5 + .5) * W).toFixed(1) + 'px'; t.style.top = ((.5 - c[1] / c[2] * .5) * H).toFixed(1) + 'px'; t.style.opacity = clamp(1.4 - d / 25, .2, 1).toFixed(2); }
      else t.style.display = 'none';
      alive.add(o.id);
    }
    for (const id of [...tags.keys()]) if (!alive.has(id)) dropTag(id);
  }

  /* ---------- parazit katmanı ---------- */
  const NW = 320, NH = 180; fx.width = NW; fx.height = NH;
  const img = fxc.createImageData(NW, NH), u32 = new Uint32Array(img.data.buffer);
  function drawFx() {
    for (let i = 0; i < u32.length; i++) { const v = Math.random() * 255 | 0; u32[i] = 0xff000000 | (v << 16) | (v << 8) | v; }
    fxc.putImageData(img, 0, 0);
    if (S > .3) { for (let k = 0; k < 6; k++) { const y = Math.random() * NH | 0; fxc.drawImage(fx, 0, y, NW, 3, (Math.random() - .5) * 30, y, NW, 3); } }
    const base = st === 'end' ? .1 : .035;
    fx.style.opacity = (st === 'caught' ? .3 + Math.random() * .3 : clamp(base + S * .9, 0, .95)).toFixed(3);
    if (st === 'play' || st === 'spec') $('red').style.opacity = (S * .8).toFixed(3);
  }

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (world && st !== 'menu' && st !== 'lobby') {
      if (st !== 'pause' && st !== 'end') update(dt);
      if (st !== 'pause' && st !== 'end') render();
      drawFx();
    } else if (AC) audioLevels(dt);
    requestAnimationFrame(frame);
  }

  /* ---------- menü ---------- */
  function myName() {
    let n = ($('nick').value || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
    if (!n) { n = 'Gezgin ' + (10 + Math.random() * 89 | 0); $('nick').value = n; }
    store.set('kb-name', n); return n;
  }
  $('nick').value = store.get('kb-name') || '';
  $('solo').onclick = () => { if (!world) return; $('merr').textContent = ''; myName(); initAudio(); startSolo(); };
  $('create').onclick = () => { if (world) online({ t: 'create' }); };
  $('join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(c)) { $('merr').textContent = 'Oda kodu 4 harften oluşur.'; return; } if (world) online({ t: 'join', code: c }); };
  $('code').addEventListener('keydown', e => { if (e.key === 'Enter') $('join').click(); });
  const qp = new URLSearchParams(location.search).get('oda');
  if (qp && /^[A-Za-z]{4}$/.test(qp)) { $('code').value = qp.toUpperCase(); }

  setTimeout(() => {
    const t0 = performance.now();
    buildWorld();
    $('solo').disabled = false; $('solo').textContent = 'Ormana gir';
    setOnline(Net.ok);
    probe();
    if (qp) { $('merr').textContent = ''; $('netnote').textContent = 'Davet linkiyle geldin: adını yaz ve Katıl\'a bas.'; }
  }, 30);
  requestAnimationFrame(frame);
})();
