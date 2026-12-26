// VR, in the yard: bright openings spill their light into the eye. The flat screen has a bloom pass for this; a headset gets soft cards in front of the
// windows, doors and roof lights of the hall, and one around the sun. No full-screen pass is needed.
import * as THREE from 'three';
import { G } from './gfx.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), t1 = V(), t2 = V();
const X0 = -27.6, X1 = -4.4, STEP = .4, N = 58, EDGE = 5.75, CREST = 9.6, MID = (X0 + X1) / 2; // the hall is square, its ridge runs along z

/** rectangles of open cells, the largest that fit, row by row */
function rects(open, w, h) {
  const used = new Uint8Array(w * h), R = [], ok = (x, y) => x < w && y < h && open[y * w + x] && !used[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!ok(x, y)) continue; let a = 1, b = 1; while (ok(x + a, y)) a++; for (; ;) { let all = true; for (let i = 0; i < a && all; i++) all = ok(x + i, y + b); if (!all) break; b++; } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) used[(y + j) * w + x + i] = 1; if (a * b >= 4) R.push([x + a / 2, y + b / 2, a / 2, b / 2]); } return R;
}
export class Glare {
  constructor(level, scene) {
    this.level = level; const C = [], up = V(0, 1, 0), at = i => X0 + .2 + i * STEP, H = Math.round(EDGE / STEP), grid = (w, h, f) => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = f(x, y) ? 1 : 0; return rects(o, w, h); }; // card: middle, half sides U and W
    for (const [n, f] of [[V(1, 0, 0), a => V(X0 + .9, 0, a)], [V(-1, 0, 0), a => V(X1 - .9, 0, a)], [V(0, 0, 1), a => V(a, 0, X0 + .9)], [V(0, 0, -1), a => V(a, 0, X1 - .9)]]) { const out = n.clone().negate(), side = V(Math.abs(n.z), 0, Math.abs(n.x)); for (const [x, y, a, b] of grid(N, H, (x, y) => !level.ray(f(at(x)).setY(.2 + y * STEP), out, 2.4))) C.push([f(X0 + x * STEP).setY(y * STEP).addScaledVector(n, -.55), side.clone().multiplyScalar(a * STEP), up.clone().multiplyScalar(b * STEP), n]); }
    const M = N >> 1, s = Math.hypot(1, (CREST - 6.4) / (MID - X0)), k = (CREST - 6.4) / (MID - X0); for (const e of [-1, 1]) for (const [x, y, a, b] of grid(M, N, (x, y) => !level.ray(V(MID + e * (x + .5) * STEP, 4.2, at(y)), up, 16))) { const n = V(-e * k, -1, 0).normalize(); C.push([V(MID + e * x * STEP, CREST - k * x * STEP, X0 + y * STEP).addScaledVector(n, .42), V(e, -k, 0).normalize().multiplyScalar(a * STEP * s), V(0, 0, b * STEP), n]); }
    this.count = C.length; const P = [], U = [], W = [], S = [], I = []; C.forEach(([c, u, w, n], i) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(...c); U.push(...u, a); W.push(...w, b); S.push(...n); } const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 4)); g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4)); g.setAttribute('aN', new THREE.Float32BufferAttribute(S, 3)); g.setIndex(I);
    const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, side: THREE.DoubleSide }, tail = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
    this.cards = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...blend, uniforms: { uDay: G.uDay }, vertexShader: `attribute vec4 aU, aW; attribute vec3 aN; varying vec2 q; flat varying vec2 hs; flat varying float sp, f;
      void main(){ vec3 d=cameraPosition-position; float l=length(d), a=length(aU.xyz), b=length(aW.xyz); sp=clamp(l*.060,.12,.85); f=smoothstep(.02,.30,dot(d,aN)/l)*smoothstep(.4,2.,l); hs=vec2(a,b); q=vec2(aU.w*(a+sp*2.4),aW.w*(b+sp*2.4)); vec3 w=position+aU.xyz/a*q.x+aW.xyz/b*q.y; gl_Position = f<.003 ? vec4(2.,2.,2.,1.) : projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform vec3 uDay; varying vec2 q; flat varying vec2 hs; flat varying float sp, f; void main(){ vec2 e=abs(q)-hs; float d=max(length(max(e,0.))+min(max(e.x,e.y),0.)+sp*.35,0.)/sp; float k=(exp(-d*4.2)*.75+exp(-d*1.7)*.16)*smoothstep(2.6,.6,d); gl_FragColor=vec4(vec3(.94,.98,1.04)*uDay*.060*k*f,1.);` + tail })); this.cards.frustumCulled = false; this.cards.renderOrder = 17;
    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...blend, depthTest: false, uniforms: { uDay: G.uDay, k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 uDay; uniform float k; varying vec2 u; void main(){ float r=length(u); float a=.075*exp(-r*5.)+.55*exp(-r*r*420.); gl_FragColor=vec4(vec3(1.,.90,.74)*uDay*a*smoothstep(1.,.55,r)*k,1.);` + tail })); this.sun.frustumCulled = false; this.sun.renderOrder = 88; this.sun.visible = this.cards.visible = false; this.see = 0; this.n = 0; scene.add(this.cards, this.sun);
  }
  show(on) { this.cards.visible = on; if (!on) this.sun.visible = false; }
  /** the sun dazzles only while nothing stands before it */
  update(dt, eye, night) {
    if (!this.cards.visible) return; const s = t2.copy(G.uSunDir.value).normalize(); if (++this.n % 5 === 0) this.free = night ? 0 : this.level.ray(eye, s, 120) ? 0 : 1; this.see += ((this.free || 0) - this.see) * (1 - Math.exp(-dt * 14)); this.sun.visible = this.see > .01; if (!this.sun.visible) return; this.sun.material.uniforms.k.value = this.see; this.sun.position.copy(eye).addScaledVector(s, 60); this.sun.scale.setScalar(26); this.sun.lookAt(t1.copy(eye));
  }
}
