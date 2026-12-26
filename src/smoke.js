// Smoke and dust of the yard: pictures of a simulated cloud (tools/smoke.py) that carry the light from four sides, so that the sun shades every puff from where it really stands.
import * as THREE from 'three';
import { G } from './gfx.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), v1 = V(), v2 = V(), cp = V(), FR = 32;
const DUST = [.235, .205, .170], SOOT = [.085, .078, .072];
export class Smoke {
  /** a: light from right, left, above; b: opacity, light from below, glow */
  constructor(fx, a, b) {
    this.fx = fx; const N = this.N = 520, g = new THREE.InstancedBufferGeometry(), at = (n, k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; };
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.P = at('iP', 4); this.C = at('iC', 4); this.L = at('iL', 4); this.R = at('iR', 4); this.S = at('iS', 1); g.instanceCount = 0; this.fl = new THREE.Vector4();
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ta: { value: a }, tb: { value: b }, uFl: { value: this.fl }, uSunDir: G.uSunDir, uFog: G.uFog, uHall: G.uHall, uHaze: G.uHaze, uTime: G.uTime, uCap: G.uCap, uDay: G.uDay, uNight: G.uNight, tNoise: G.tNoise },
      vertexShader: /* glsl */`attribute vec4 iP,iC,iL,iR; attribute float iS; uniform vec3 uSunDir; varying vec2 q; varying vec3 vW; varying float vH; flat varying vec4 c,l; flat varying vec3 sd,ud; flat varying vec4 f; void main(){
        vec4 mv=viewMatrix*vec4(iP.xyz,1.); float s=sin(iR.x), k=cos(iR.x), mi=mod(iR.z,2.)<.5?1.:-1.; q=position.xy; vec2 o=mat2(k,s,-s,k)*(position.xy*vec2(1.,iS)); mv.xy+=o*iP.w; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vW=iP.xyz+(r*o.x+u*o.y)*iP.w; vH=vW.y/(iP.w*.34+.02);
        mat2 b=mat2(k,-s,s,k); sd=(viewMatrix*vec4(uSunDir,0.)).xyz; sd.xy=b*sd.xy; sd.x*=mi; ud=viewMatrix[1].xyz; ud.xy=b*ud.xy; ud.x*=mi; c=iC; l=iL; f=vec4(floor(iR.y),fract(iR.y),floor(iR.z*.5)*32.,iR.w); q.x*=mi; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: G.PARS.replace('varying vec3 vWP;', '') + /* glsl */`uniform sampler2D ta,tb; uniform vec4 uFl; varying vec2 q; varying vec3 vW; varying float vH; flat varying vec4 c,l; flat varying vec3 sd,ud; flat varying vec4 f;
      vec2 cell(float i){ i=min(i,31.)+f.z; return (vec2(mod(i,8.),floor(i*.125))+vec2(q.x*.496+.5,.5-q.y*.496))*.125; }
      float lit(vec3 d, vec4 L, float A){ vec3 k=d*d; float fr=dot(L,vec4(.25))*.7+.42; return (d.x>0.?L.x:L.y)*k.x+(d.y>0.?L.z:L.w)*k.y+(d.z>0.?fr:(1.-A)*.9+.08)*k.z; }
      void main(){ vec2 u=cell(f.x), v=cell(f.x+1.); vec3 a=mix(texture2D(ta,u).rgb,texture2D(ta,v).rgb,f.y), b=mix(texture2D(tb,u).rgb,texture2D(tb,v).rgb,f.y); float A=clamp((b.r-.015)*1.05,0.,1.), o=A*c.a*smoothstep(-.05,1.,vH); if(o<.003) discard;
        vec4 L=vec4(a,b.g); vec3 e=vW-cameraPosition; float mu=max(dot(normalize(e),uSunDir),0.); vec3 sun=vec3(1.25,1.,.70)*uDay*l.a*1.55*lit(sd,L,A)*(1.+1.6*pow(mu,8.)*(1.-A*.8)), am=l.rgb*(lit(ud,L,A)*1.25+.28);
        vec3 fd=uFl.xyz-vW; vec3 col=c.rgb*(sun+am+vec3(1.,.62,.30)*uFl.w/(dot(fd,fd)+1.2)); float h=b.b*f.w; col+=vec3(1.,.27,.045)*h*h*26.+vec3(1.,.55,.2)*h*h*h*h*22.; col=haze(col,vW); gl_FragColor=vec4(col,o);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb*=o; }`,
    });
    this.m = new THREE.Mesh(g, m); this.m.frustumCulled = false; this.m.renderOrder = 19.5; this.m.visible = false; fx.g.scene.add(this.m); this.list = [];
  }
  /** light where the puff is born: the sky around it and whether the sun reaches it */
  at(p) { const F = this.fx, L = F.level, o = [0, 0, 0, 0]; v2.copy(p); v2.y = Math.max(v2.y, .35); L.sampleAmb(v2, F._a); const D = G.uDay.value; for (const a of F._a) { o[0] += a.x * D.x; o[1] += a.y * D.y; o[2] += a.z * D.z; } for (let i = 0; i < 3; i++) o[i] *= 1 / 6 / Math.PI * 2.1; o[3] = L.blocked(v2, v1.copy(v2).addScaledVector(G.uSunDir.value, 60)) ? 0 : 1; return o; }
  /** s: size at first and at last, f: moments of the simulation it runs through */
  add(o) { if (this.list.length >= this.N) this.list.shift(); this.list.push({ v: V(), s: [.2, .6], f: [0, 31], grow: 2, life: 2, c: DUST, a: 1, heat: 0, cool: 5, drag: 2, g: 0, r: rnd(-3.14, 3.14), w: rnd(-.25, .25), k: Math.random() * 4 | 0, y: 1, t: 0, fade: .55, ...o }); }
  puff(p, n, count, c, size, life, sp, a) { const l = this.at(v1.copy(p).addScaledVector(n, .1).clone()); for (let i = 0; i < Math.ceil(count * .7); i++) this.add({ p: p.clone().addScaledVector(n, .03), l, v: V(n.x + rnd(-.6, .6), n.y + rnd(-.4, .8), n.z + rnd(-.6, .6)).multiplyScalar(rnd(.3, 1.1) * sp), s: [size * rnd(.5, .9), size * rnd(2.6, 5)], f: [rnd(3, 9), 31], grow: 3.4, life: life * rnd(.7, 1.5), c: c.map(x => x * .72), a: Math.min(1, a * 1.7), drag: 3.6, g: -.10, fade: .1 }); }
  gun(p, dir, own) { const l = this.at(p); for (let i = 0; i < (own ? 2 : 3); i++) this.add({ p: p.clone().addScaledVector(dir, .06), l, v: V(dir.x + rnd(-.18, .18), dir.y + rnd(-.1, .22), dir.z + rnd(-.18, .18)).multiplyScalar(rnd(.8, 3)), s: [rnd(.03, .05), rnd(.22, .38)], f: [rnd(6, 12), 31], grow: 3, life: rnd(.5, 1.2), c: [.55, .55, .56], a: own ? .16 : .30, drag: 4.5, g: -.25, fade: .05 }); }
  /** kind 'gas': burning gas that rolls up into black smoke; otherwise a charge that throws dust with hardly any fire */
  blast(p, kind) {
    const l = this.at(V(p.x, p.y + .5, p.z)), gas = kind === 'gas', add = (q, d) => this.add({ ...q, l, p: p.clone().add(d) }), shade = (c, k) => c.map(x => x * k), dust = k => shade(DUST, k);
    if (gas) for (let i = 0; i < 15; i++) { const a = Math.random() * 6.28, q = rnd(.2, 1), u = rnd(0, 1); add({ v: V(Math.cos(a) * 5.5 * q, 1.5 + u * 6.5, Math.sin(a) * 5.5 * q), s: [rnd(.5, .8), rnd(1.5, 2.5)], f: [rnd(0, 3), 29], grow: 2.6, life: rnd(2.2, 4.8), c: shade(SOOT, rnd(.6, 1.5)), a: 1, heat: rnd(1.0, 1.35), cool: rnd(1.3, 2.3), drag: 2.6, g: -.9, fade: .35 }, V(rnd(-.3, .3), rnd(.2, .9), rnd(-.3, .3))); }
    else for (let i = 0; i < 6; i++) add({ v: V(rnd(-3, 3), rnd(1, 6), rnd(-3, 3)), s: [rnd(.35, .55), rnd(1, 1.6)], f: [0, 26], grow: 5, life: rnd(1.2, 2.6), c: SOOT.map(x => x * 1.8), a: .95, heat: 1.25, cool: rnd(8, 12), drag: 4, g: -.3, fade: .2 }, V(rnd(-.15, .15), rnd(.2, .6), rnd(-.15, .15)));
    for (let i = 0; i < (gas ? 5 : 13); i++) { const a = Math.random() * 6.28, q = rnd(0, .4), h = rnd(3, 13) * (gas ? .6 : 1); add({ v: V(Math.cos(a) * q * h, h, Math.sin(a) * q * h), s: [rnd(.3, .5), rnd(1.2, 2.1)], f: [rnd(5, 12), 31], grow: 2.4, life: rnd(2.6, 6), c: dust(rnd(.55, 1)), a: rnd(.5, .85), drag: 3.1, g: .12, fade: .28 }, V(Math.cos(a) * .2, rnd(.1, .4), Math.sin(a) * .2)); } // column
    for (let j = 0; j < 11; j++) { const a = j / 11 * 6.283 + rnd(-.28, .28), q = rnd(.35, 1.25), h = rnd(9, 17), c = dust(rnd(.35, .7)); for (let i = 0; i < 10; i++) { const f = .22 + .085 * (i + rnd(-.4, .4)), z = 1 - i / 10; add({ v: V(Math.cos(a) * q * h * f + rnd(-.4, .4), h * f, Math.sin(a) * q * h * f + rnd(-.4, .4)), s: [.07 + .10 * z, .20 + .62 * z], f: [rnd(10, 18), 31], grow: 2.4, life: rnd(.7, 1.3) + z * .4, c, a: .35 + .5 * z, drag: 2.3, g: 6.5, fade: 0 }, V(Math.cos(a) * .2, .12, Math.sin(a) * .2)); } } // jets
    for (let i = 0; i < 17; i++) { const a = i / 17 * 6.283 + rnd(-.2, .2), u = rnd(6, 13); add({ v: V(Math.cos(a) * u, rnd(.1, .7), Math.sin(a) * u), s: [rnd(.25, .4), rnd(1.0, 1.7)], f: [rnd(8, 16), 31], grow: 2.4, life: rnd(1.4, 3.4), c: dust(rnd(.95, 1.2)), a: rnd(.35, .6), drag: 3.3, y: rnd(.5, .75), r: rnd(-.2, .2), w: 0, fade: .05 }, V(Math.cos(a) * .4, .16, Math.sin(a) * .4)); } // along the ground
    for (let i = 0; i < 6; i++) add({ v: V(rnd(-1, 1), rnd(.6, 2.2), rnd(-1, 1)), s: [rnd(.7, 1), rnd(2.4, 3.4)], f: [rnd(5, 10), 31], grow: .7, life: rnd(6, 10), c: gas ? shade(SOOT, 2.4) : dust(.95), a: rnd(.35, .5), drag: 1.4, g: -.10, fade: .15 }, V(rnd(-.6, .6), rnd(.5, 1.5), rnd(-.6, .6))); // what hangs in the air
  }
  update(dt, cam) {
    const F = this.fx, W = F.level.legacy ? 1 : 0; if (!W) this.list.length = 0; cp.setFromMatrixPosition(cam.matrixWorld); this.list = this.list.filter(q => (q.t += dt) < q.life);
    for (const q of this.list) { q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt); const w = Math.min(1, q.t) * .38 * dt; q.p.x += w; q.p.z -= w * .55; if (q.p.y < .03) q.p.y = .03; q.d = q.p.distanceToSquared(cp); } this.list.sort((a, b) => b.d - a.d);
    let n = 0; const P = this.P.array, C = this.C.array, L = this.L.array, R = this.R.array, S = this.S.array; for (const q of this.list) {
      const t = q.t / q.life, i = n * 4, s = q.s[0] + (q.s[1] - q.s[0]) * (1 - Math.exp(-q.t * q.grow)) * (.8 + .2 * t), e = 1 - (1 - t) ** 1.7; P[i] = q.p.x; P[i + 1] = q.p.y; P[i + 2] = q.p.z; P[i + 3] = s * 1.25; C[i] = q.c[0]; C[i + 1] = q.c[1]; C[i + 2] = q.c[2];
      const o = Math.max(0, (t - q.fade) / (1 - q.fade)); C[i + 3] = q.a * Math.min(1, q.t * 40) * (1 - o * o * (3 - 2 * o)) * Math.min(1, Math.max(0, (Math.sqrt(q.d) - .12) / (s * .9 + .25))); L.set(q.l, i); R[i] = q.r + q.w * q.t; R[i + 1] = q.f[0] + (q.f[1] - q.f[0]) * e; R[i + 2] = q.k; R[i + 3] = q.heat * Math.exp(-q.t * q.cool); S[n++] = q.y;
    }
    const fl = F.g.flash; this.fl.set(fl.position.x, fl.position.y, fl.position.z, fl.intensity * .012); this.m.geometry.instanceCount = n; this.m.visible = n > 0; if (n) for (const a of [this.P, this.C, this.L, this.R, this.S]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  clear() { this.list = []; }
}
