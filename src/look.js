// Realism that does not depend on full-screen effects, so the headset gets it too:
// puddles that mirror the buildings, sun shafts and dust in the hall, dark ground contact under people, blood.
import * as THREE from 'three';
import { G, patchDyn, ambUniform } from './gfx.js';
import { Glare } from './glare.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), o3 = new THREE.Object3D(), v1 = V(), v2 = V(), v3 = V();
const PUDDLES = [[-23.2, -1.1], [3.8, 23.8], [27.9, -19.6], [20.3, -14.8], [12.5, 3.2], [-13.4, 6.4], [2.4, 4.8], [1.8, -5.1], [-1.0, -22.6]], HALL = { x0: -27.6, x1: -4.4, z0: -27.6, z1: -4.4 };

let lampTex;
/** the bright front of a hand lamp */
export function soldierLamp(scene) {
  if (!lampTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.10, '#fff'); g.addColorStop(.24, 'rgba(255,255,255,.30)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); lampTex = new THREE.CanvasTexture(c); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.material.color.setRGB(9, 8.2, 6.8); s.renderOrder = 19; scene.add(s); return s;
}
export class Look {
  constructor(game) { this.g = game; this.gfx = game.gfx; this.level = game.level; this.nodes = game.level.nodes; this.cubes = []; this.tier = 2; this.addDust(this.addShafts()); this.addContact(); this.addBlood(); game.fx.onBlood = (p, d) => this.splash(p, d); }

  // ---------------------------------------------------------------- headset on / off
  enter() { this.glare ??= new Glare(this.level, this.gfx.scene); G.uFog.value = 1.35; this.shafts.visible = true; this.setTier(2); this.t = this.n = 0; this.cool = 6; }
  leave() { G.uFog.value = 1; G.uProbe.value = 0; this.shafts.visible = false; this.glare?.show(false); }
  /** the headset runs at another speed now: judge again from the best picture */
  again() { this.setTier(2); this.t = this.n = 0; this.cool = 3; }
  /** 2: everything, 1: no light shafts and stronger foveation, 0: no puddle pictures either */
  setTier(k) { this.tier = k; this.gfx.renderer.xr.setFoveation([1, 1, .6][k]); this.shafts.visible = k > 1 && !this.away; this.glare?.show(k > 0 && !this.away); G.uProbe.value = k > 0 && this.ready ? 1 : 0; }
  /** the surroundings seen from the next large puddle (one per frame, so that entering VR does not freeze), with the distance in alpha so that reflections can be traced to the right place */
  capture() {
    const r = this.gfx.renderer, sc = this.gfx.scene, L = this.level, skip = new Set([...L.grass, ...(L.scatter || [])]), hid = sc.children.filter(o => o.visible && !o.isLight && (skip.has(o) || !this.nodes.includes(o))), au = r.shadowMap.autoUpdate, ssr = G.uSSR.value, k = this.cubes.length, [x, z] = PUDDLES[k]; hid.forEach(o => { o.visible = false; });
    r.shadowMap.autoUpdate = false; G.uCap.value = 1; G.uSSR.value = 0; G.uProbe.value = 0; const cam = this.cc ??= new THREE.CubeCamera(.05, 300, null), rt = cam.renderTarget = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType }); cam.position.set(x, .45, z); cam.updateMatrixWorld(true); cam.update(r, sc); this.cubes.push({ at: V(x, .45, z), t: rt.texture });
    G.uCap.value = 0; G.uSSR.value = ssr; r.shadowMap.autoUpdate = au; hid.forEach(o => { o.visible = true; }); if (this.cubes.length === PUDDLES.length) { this.near(this.gfx.camera.getWorldPosition(v1)); this.setTier(this.tier); }
  }
  get ready() { return this.cubes.length === PUDDLES.length; }
  near(p) { if (!this.ready) return; const [a, b] = this.cubes.map(c => [c, (c.at.x - p.x) ** 2 + (c.at.z - p.z) ** 2]).sort((a, b) => a[1] - b[1]); G.tPr0.value = a[0].t; G.uPr0.value.copy(a[0].at); G.tPr1.value = b[0].t; G.uPr1.value.copy(b[0].at); }
  /** headset only: gives up detail when frames are late */
  pace(dt, target) { if (!this.ready) { if (!this.away) this.capture(); return; } if ((this.cool -= dt) > 0) return; this.t += dt; if (++this.n < 180) return; const late = this.t / this.n > 1.22 / target; this.t = this.n = 0; if (late && this.tier > 0) { this.setTier(this.tier - 1); this.cool = 3; } }

  // ---------------------------------------------------------------- sun shafts
  /** Follows sun rays into the hall and joins them into beams: boxes along the sun direction. The shader integrates the exact length of the view ray inside each beam. */
  addShafts() {
    const s = G.uSunDir.value.clone().normalize(), u = V(0, 1, 0).cross(s).normalize(), v = s.clone().cross(u), L = this.level, H = HALL, C = .2, mid = V((H.x0 + H.x1) / 2, 3, (H.z0 + H.z1) / 2), nu = 90, nv = 60, cell = new Map(), back = s.clone().negate(), up = V(0, 1, 0), inside = p => p.x > H.x0 && p.x < H.x1 && p.z > H.z0 && p.z < H.z1 && p.y > 0;
    for (let i = -nu; i < nu; i++) for (let j = -nv; j < nv; j++) {
      const o = mid.clone().addScaledVector(u, (i + .5) * C).addScaledVector(v, (j + .5) * C).addScaledVector(s, 45), h = L.ray(o, back, 90); if (!h) continue; const p = h.point.clone().addScaledVector(s, .06); if (!inside(p) || !L.ray(p, up, 14)) continue; let a = 0; while (a < 26) { v1.copy(p).addScaledVector(s, a + .4); if (!inside(v1) || !L.ray(v1, up, 14)) break; a += .4; } if (a < .8) continue; const e = 45 - h.distance; cell.set(i * 1000 + j, [e, e + a]); }
    const B = [], used = new Set(), ok = (k, a) => { const c = cell.get(k); return c && !used.has(k) && Math.abs(c[0] - a[0]) < .9 && Math.abs(c[1] - a[1]) < .9; };
    for (const [k, a] of cell) { if (used.has(k)) continue; const i = Math.round(k / 1000), j = k - i * 1000; let w = 1, h = 1; while (ok((i + w) * 1000 + j, a)) w++; for (;;) { let all = true; for (let x = 0; x < w && all; x++) all = ok((i + x) * 1000 + j + h, a); if (!all) break; h++; } let e0 = 0, e1 = 0; for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { const q = (i + x) * 1000 + j + y, c = cell.get(q); used.add(q); e0 += c[0]; e1 += c[1]; } if (w * h < 5) continue; e0 /= w * h; e1 /= w * h; B.push({ c: mid.clone().addScaledVector(u, (i + w / 2) * C).addScaledVector(v, (j + h / 2) * C).addScaledVector(s, (e0 + e1) / 2), s: V(w * C / 2, h * C / 2, (e1 - e0) / 2) }); }
    B.sort((a, b) => b.s.x * b.s.y * b.s.z - a.s.x * a.s.y * a.s.z); B.length = Math.min(B.length, 48); this.beams = B; this.basis = [u, v, s];
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, uniforms: { uSunDir: G.uSunDir, tNoise: G.tNoise, uTime: G.uTime, uBeam: G.uBeam, U: { value: u }, W: { value: v } }, vertexShader: `uniform vec3 uSunDir,U,W; varying vec3 lp; flat varying vec3 lc,hs; flat varying float ins; void main(){ hs=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vec3 c=instanceMatrix[3].xyz, w=(instanceMatrix*vec4(position,1.)).xyz, r=cameraPosition-c; lp=position*hs; lc=vec3(dot(r,U),dot(r,W),dot(r,uSunDir)); ins=all(lessThan(abs(lc),hs+.04))?1.:0.; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(ins>.5) gl_Position.z=-gl_Position.w*.98; }`,
      fragmentShader: `uniform vec3 uSunDir, uBeam; uniform sampler2D tNoise; uniform float uTime; varying vec3 lp; flat varying vec3 lc,hs; flat varying float ins; void main(){ if(gl_FrontFacing==(ins>.5)) discard; vec3 d=normalize(lp-lc); d+=vec3(1e-5); vec3 a=(-hs-lc)/d,b=(hs-lc)/d,mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),mx.z); float l=max(t1-t0,0.); vec3 q=(lc+d*(t0+t1)*.5)/hs; vec2 e=1.-smoothstep(vec2(.35),vec2(1.),abs(q.xy)); float n=texture2D(tNoise,vec2(q.x*hs.x*.12+q.z*hs.z*.05+lc.x*.0,q.y*hs.y*.15+uTime*.008)).r; float mu=d.z, g=.62, ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.0796; float den=.0070*(.35+1.4*smoothstep(.3,.75,n)); gl_FragColor=vec4(uBeam*den*min(l,7.)*(ph*4.2+.12)*e.x*e.y*1.2*smoothstep(1.,.86,abs(q.z)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const M = this.shafts = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), m, Math.max(1, B.length)); M.count = B.length; const R = new THREE.Matrix4().makeBasis(u, v, s), X = new THREE.Matrix4(); B.forEach((b, i) => M.setMatrixAt(i, X.copy(R).scale(b.s).setPosition(b.c))); M.frustumCulled = false; M.renderOrder = 18; M.visible = false; this.gfx.scene.add(M); return B;
  }
  /** specks of dust that only show inside the beams */
  addDust(B) {
    const n = 520, P = new Float32Array(n * 3), S = new Float32Array(n), vol = B.map(b => b.s.x * b.s.y * b.s.z), sum = vol.reduce((a, b) => a + b, 0), [u, v, s] = this.basis; for (let i = 0; i < n && B.length; i++) { let r = Math.random() * sum, k = 0; while (k < B.length - 1 && (r -= vol[k]) > 0) k++; const b = B[k]; v1.copy(b.c).addScaledVector(u, rnd(-.85, .85) * b.s.x).addScaledVector(v, rnd(-.85, .85) * b.s.y).addScaledVector(s, rnd(-.95, .8) * b.s.z); P.set([v1.x, v1.y, v1.z], i * 3); S[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('sd', new THREE.BufferAttribute(S, 1)); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: G.uTime, uBeam: G.uBeam, uPx: { value: 1 } }, vertexShader: `attribute float sd; uniform float uTime,uPx; varying float a; void main(){ float t=uTime*.12, q=sd*40.; vec3 p=position+vec3(sin(t+q)*.22+sin(t*2.3+q*3.)*.05,sin(t*.8+q*1.7)*.18,cos(t*1.1+q*2.1)*.22); vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float z=-mv.z, s=(.0035+.004*fract(sd*17.))*projectionMatrix[1][1]*uPx/max(z,.05); gl_PointSize=clamp(s,1.2,9.); a=min(s/1.2,1.)*smoothstep(.15,.5,z)*(1.-smoothstep(9.,16.,z))*(.55+.45*sin(uTime*1.3+q*5.)); }`, fragmentShader: `varying float a; uniform vec3 uBeam; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uBeam*.42*a*smoothstep(1.,.2,r),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    this.dust = new THREE.Points(g, m); this.dust.frustumCulled = false; this.dust.renderOrder = 19; this.gfx.scene.add(this.dust);
  }

  // ---------------------------------------------------------------- contact shadows
  addContact() { const N = 40, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; void main(){ float k=exp(-dot(u,u)*3.2)*smoothstep(1.,.6,length(u)); gl_FragColor=vec4(vec3(1.-.50*k),1.); }' }); this.con = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), m, N); this.con.frustumCulled = false; this.con.renderOrder = 3; this.con.count = 0; this.gfx.scene.add(this.con); }
  /** a dark patch where feet, or a fallen body, meet the ground */
  contact(list) {
    let n = 0; const put = (x, y, z, r) => { if (n < 40) { o3.position.set(x, y + .012, z); o3.rotation.set(0, 0, 0); o3.scale.set(r, 1, r); o3.updateMatrix(); this.con.setMatrixAt(n++, o3.matrix); } };
    for (const s of list) { if (!s.root.visible) continue; if (s.dead) for (const k of ['hd', 'sL', 'sR', 'hL', 'hR', 'kL', 'kR']) { const p = s.P[k], y = Math.max(0, s.floor ?? 0), h = p.y - y; if (h < .5) put(p.x, y, p.z, .30 + h * .4); } else for (const k of ['footL', 'footR']) { const p = v1.setFromMatrixPosition(s.bones[k].matrixWorld), y = s.root.position.y, h = p.y - y; if (h < .45) put(p.x, y, p.z, .25 + h * .5); } } this.con.count = n; this.con.visible = n > 0; if (n) this.con.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- blood
  addBlood() {
    const N = this.BN = 48, g = new THREE.PlaneGeometry(2, 2); this.bD = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aB', this.bD); this.bAmb = ambUniform(); const m = patchDyn(new THREE.MeshStandardMaterial({ color: new THREE.Color(.040, .0020, .0016), roughness: .16, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), { amb: this.bAmb }), f = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => { f(s, r); s.vertexShader = 'attribute vec3 aB; varying vec3 vB; varying vec2 vQ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vB=aB; vQ=position.xy;'); s.fragmentShader = 'varying vec3 vB; varying vec2 vQ;\n' + s.fragmentShader.replace('#include <map_fragment>', `float bn=texture2D(tNoise,vQ*.16+vB.x).r, bf=texture2D(tNoise,vQ*.55+vB.x*1.7).g, br=length(vQ), ba;
      if(vB.z<.5) ba=smoothstep(.0,.05,vB.y*(.80+(bn-.5)*1.3)-br*.72); else { float an=atan(vQ.y,vQ.x); vec4 dn=texture2D(tNoise,vQ*.9+vB.x*3.1); ba=smoothstep(.60,.64,dn.r+dn.g*.35-br*.42+smoothstep(.35,.0,br)*.35)*step(br,1.); }
      if(ba<.01) discard; diffuseColor.a=ba*mix(.94,.80,step(.5,vB.z)); diffuseColor.rgb*=mix(1.6,.8,smoothstep(.0,1.,ba)*bf);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vB.z<.5 ? roughness : .42;'); }; m.customProgramCacheKey = () => 'blood';
    this.bm = new THREE.InstancedMesh(g, m, N); this.bm.count = 0; this.bm.frustumCulled = false; this.bm.receiveShadow = true; this.bm.renderOrder = 4; this.gfx.scene.add(this.bm); this.bi = 0; this.pools = [];
  }
  stain(p, n, size, kind, grow = 1) { const i = this.bi++ % this.BN; this.pools = this.pools.filter(q => q.i !== i); o3.position.copy(p).addScaledVector(n, .006); o3.lookAt(v3.copy(p).add(n)); o3.rotateZ(Math.random() * 6.28); o3.scale.setScalar(size); o3.updateMatrix(); this.bm.setMatrixAt(i, o3.matrix); this.bm.instanceMatrix.needsUpdate = true; this.bD.setXYZ(i, Math.random(), grow, kind); this.bD.needsUpdate = true; this.bm.count = Math.min(this.bi, this.BN); this.level.sampleAmb(v3.copy(p).addScaledVector(n, .3), this.bAmb.value); return i; }
  /** a hit: drops on whatever is close behind, and on the ground */
  splash(p, dir) { const h = this.level.ray(p, v1.copy(dir).normalize(), 2.6); if (h && Math.random() < .85) this.stain(h.point, h.normal, rnd(.16, .34) * (1 + h.distance * .3), 1); if (Math.random() < .6) { v2.copy(p).addScaledVector(dir, rnd(.2, .8)); const f = this.level.ray(v2, v1.set(0, -1, 0), 3); if (f && f.normal.y > .7) this.stain(f.point, f.normal, rnd(.12, .26), 1); } }
  /** a pool that slowly spreads under a body at rest */
  pool(p) { v2.copy(p); v2.y += .3; const f = this.level.ray(v2, v1.set(0, -1, 0), 2.5); if (!f || f.normal.y < .8) return; const i = this.stain(f.point, f.normal, rnd(.55, .75), 0, .05); this.pools.push({ i, t: 0, max: rnd(.75, 1) }); }
  update(dt, people) { for (const q of this.pools) { if (q.t > 14) continue; q.t += dt; this.bD.setY(q.i, .05 + (q.max - .05) * (1 - Math.exp(-q.t * .28))); this.bD.needsUpdate = true; } this.contact(people); }
  clear() { this.bi = 0; this.bm.count = 0; this.pools = []; }
}
