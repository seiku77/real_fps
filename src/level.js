// Loads the level, collision BVH, light probes, sky, grass; builds the nav grid.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH, SAH } from 'three-mesh-bvh';
import { G, patchDyn, ambUniform } from './gfx.js';
import { surfaces } from './surface.js';
import { Litter } from './litter.js';
export const HALF = 34;
/** the shade under an open sky (+x -x +y -y +z -z), for the valley and the beaches: written down, so that new light in the yard leaves them alone */
const OPEN = [[.3835, .4543, .5483], [1.1367, 1.3203, 1.4727], [.8672, 1.2412, 1.6748], [.4175, .3738, .3049], [.4363, .5249, .6353], [.9038, 1.0488, 1.1797]];
export const openAir = () => OPEN.map(c => new THREE.Vector3(...c));
/** columns of blades.jpg */
const FRESH = [3, 4, 5], DRY = [2, 6, 7];
const REP = THREE.RepeatWrapping;
export class Assets {
  constructor(renderer, onProgress) { this.max = renderer.capabilities.getMaxAnisotropy(); this.done = 0; this.total = 0; this.cb = onProgress; this.gl = new GLTFLoader(); this.cache = {}; }
  track(p) { this.total++; return p.then(v => { this.done++; this.cb(this.done / this.total); return v; }); }
  tex(name, { srgb = false, rep = true, an = 8, flipY = false, mip = true } = {}) {
    return this.cache[name] ??= this.track(new THREE.TextureLoader().loadAsync('assets/' + name)).then(t => { t.flipY = flipY; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (rep) t.wrapS = t.wrapT = REP; t.anisotropy = Math.min(an, this.max); t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter; return t; });
  }
  bin(name) { return this.track(fetch('assets/' + name).then(r => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.arrayBuffer(); })); }
  json(name) { return this.track(fetch('assets/' + name).then(r => r.json())); }
  glb(name) { return this.track(this.gl.loadAsync('assets/' + name)); }
async set(n, dir = 'tex') { const [map, normalMap, roughnessMap] = await Promise.all([this.tex(`${dir}/${n}_c.jpg`, { srgb: true }), this.tex(`${dir}/${n}_n.jpg`), this.tex(`${dir}/${n}_o.jpg`)]); return { map, normalMap, roughnessMap }; }
}
export class Level {
  posts = []; // round things that stand in the way for a while
  /** the plain pictures that the valley, the beaches and the drones use, fetched with the first of them */
  legacy(A) { return this.oldP ??= (async () => { const n = ['conc', 'floor', 'brick', 'paint', 'rust', 'corr', 'wood', 'fabric'], [map, normalMap, ...S] = await Promise.all([A.tex('tex/dirt_c.jpg', { srgb: true }), A.tex('tex/dirt_n.jpg'), ...n.map(k => A.set(k))]); this.old = { ground: { map, normalMap } }; n.forEach((k, i) => { this.old[k] = S[i]; }); return this.old; })().catch(e => { this.oldP = null; throw e; }); }
  async load(A, gfx, lite) {
    const { scene, renderer } = gfx;
    const [glb, col, meta, probes, env, sky, ind, sun, noise, mask, grass, M, litter] = await Promise.all([A.glb('level.glb'), A.bin('level_col.bin'), A.json('level.json'), A.bin('probes.bin'), A.bin('env.bin'), A.tex('sky.jpg', { srgb: true, rep: false, mip: false }), A.tex('lm_ind.webp', { rep: false }), A.tex('lm_sun.webp', { rep: false }), A.tex('tex/noise.png'), A.tex('ground_mask.png', { rep: false }), A.bin('grass.bin'), surfaces(A, lite), new Litter().load(A, lite)]);
    G.tNoise.value = noise; G.tLmInd.value = ind; G.tLmSun.value = sun; G.uSunDir.value.fromArray(meta.sun);
    // environment (sun removed) for reflections
    const et = new THREE.DataTexture(new Uint16Array(256 * 128 * 4), 256, 128, THREE.RGBAFormat, THREE.HalfFloatType), src = new Uint16Array(env); for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const a = ((127 - y) * 256 + x) * 3, b = (y * 256 + x) * 4; et.image.data[b] = src[a]; et.image.data[b + 1] = src[a + 1]; et.image.data[b + 2] = src[a + 2]; et.image.data[b + 3] = 15360; }
    et.mapping = THREE.EquirectangularReflectionMapping; et.magFilter = et.minFilter = THREE.LinearFilter; et.needsUpdate = true; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(et).texture; pm.dispose(); et.dispose();
    const mats = M(mask);
    const amb = ambUniform(); mats.glass = patchDyn(new THREE.MeshStandardMaterial({ color: 0x8a9488, roughness: .12, metalness: 0, transparent: true, opacity: .30, side: THREE.DoubleSide, depthWrite: false }), { amb });
    this.group = new THREE.Group(); const geos = [];
    glb.scene.updateMatrixWorld(true); const list = []; glb.scene.traverse(o => o.isMesh && list.push(o));
    for (const o of list) { const g = o.geometry, n = o.material.name; if (g.attributes.uv1) { g.setAttribute('uv1_', g.attributes.uv1); g.deleteAttribute('uv1'); } const m = new THREE.Mesh(g, mats[n]); m.name = o.name; m.receiveShadow = n !== 'glass'; m.matrixAutoUpdate = false; if (n === 'glass') m.renderOrder = 5; else geos.push(g); this.group.add(m); }
    scene.add(this.group); this.mats = mats; this.geos = geos;
    // collision
    this.surf = meta.surf; const nt = meta.tris, tree = (pos, ids) => { const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cg.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: pos.length / 3 }, (_, i) => i), 1)); this.colGeo = cg; this.triSurf = ids; this.bvh = new MeshBVH(cg, { strategy: SAH, targetLeafSize: 8 }); }, p0 = new Float32Array(col, 0, nt * 9), i0 = new Uint8Array(col, nt * 36, nt); tree(p0, i0);
    // things left against the walls find their place on the bare level and then belong to it
    { const T = Litter.triangles(litter.place(this)), p1 = new Float32Array(p0.length + T.pos.length), i1 = new Uint8Array(nt + T.surf.length); p1.set(p0); p1.set(T.pos, p0.length); i1.set(i0); i1.set(T.surf.map(n => this.surf.indexOf(n)), nt); tree(p1, i1); }
    // probes
    this.pr = meta.probes; const h = new Uint16Array(probes); this.probe = new Float32Array(h.length); for (let i = 0; i < h.length; i++) this.probe[i] = THREE.DataUtils.fromHalfFloat(h[i]);
    this.sampleAmb(new THREE.Vector3(-16, 4, -16), amb.value);
    this.addSky(scene, sky); gfx.skyTex = sky; this.addGrass(scene, new Float32Array(grass), litter.blades); this.addScatter(scene); this.litter = litter; litter.build(this, scene); this.buildNav();
  }
  /** trilinear ambient-cube lookup into 6 Vector3 */
  sampleAmb(p, out) {
    const { n, step, x0, z } = this.pr, [nx, ny, nz] = n; const fx = Math.min(Math.max((p.x - x0) / step, 0), nx - 1.001), fy = Math.min(Math.max((-p.z - x0) / step, 0), ny - 1.001); let k = 0; while (k < nz - 2 && p.y > z[k + 1]) k++; const fz = Math.min(Math.max((p.y - z[k]) / (z[k + 1] - z[k]), 0), 1), ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy;
    for (let f = 0; f < 6; f++) { let r = 0, g = 0, B = 0; for (let c = 0; c < 8; c++) { const w = (c & 1 ? a : 1 - a) * (c & 2 ? b : 1 - b) * (c & 4 ? fz : 1 - fz); if (w < 1e-4) continue; const i = (((k + (c >> 2)) * ny + iy + ((c >> 1) & 1)) * nx + ix + (c & 1)) * 18 + f * 3; r += this.probe[i] * w; g += this.probe[i + 1] * w; B += this.probe[i + 2] * w; } out[f].set(r, g, B); } return out;
  }
  addSky(scene, tex) {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: tex }, uSunDir: G.uSunDir, uCap: G.uCap, uNight: G.uNight, uDisk: G.uDisk, uMist: G.uMist }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_Position.z=p.w*.99999; }', fragmentShader: `varying vec3 d; uniform sampler2D t; uniform vec3 uSunDir; uniform float uCap, uNight, uDisk, uMist; float hs(vec3 p){ p=fract(p*vec3(.1031,.1130,.1370)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
      vec3 night(vec3 n, float L, float s){ vec3 c=mix(vec3(.010,.015,.030),vec3(.030,.044,.072),smoothstep(.15,1.,L))+vec3(.022,.030,.046)*exp(-max(n.y,0.)*7.);
        vec3 q=n*150., i=floor(q); float r=hs(i), m=smoothstep(.55,.15,L); if(r>.982){ vec3 o=vec3(hs(i+3.1),hs(i+7.7),hs(i+11.3))*.6+.2; float d=length(q-i-o); c+=vec3(.80,.90,1.)*smoothstep(.17,.02,d)*(r-.982)*95.*m*smoothstep(.0,.25,n.y); }
        return c+vec3(.62,.74,.95)*(pow(s,500.)*.22+pow(s,24.)*.030)+vec3(1.,.97,.90)*3.4*smoothstep(.99984,.99989,s); }
      void main(){ vec3 n=normalize(d); vec2 uv=vec2(atan(n.z,n.x)*.15915494+.5, acos(clamp(n.y,-1.,1.))*.31830989/.5625); vec3 c=textureGrad(t,vec2(uv.x,min(uv.y,.999)),vec2(0),vec2(0)).rgb; float L=dot(c,vec3(.33)); c=c*(.72+1.5*L*L); float s=max(dot(n,uSunDir),0.); if(uNight>.5){ gl_FragColor=vec4(night(n,L,s),uCap>.5?300.:1.); } else { c+=uDisk*vec3(1.,.88,.68)*(pow(s,900.)*14.+smoothstep(.99988,.99996,s)*260.+pow(s,60.)*.5);
      float h=exp(-max(n.y,0.)*9.); c=mix(c, vec3(.36,.41,.47)*.95+uDisk*vec3(1.,.80,.55)*pow(s,6.)*.35, h*.42); c=mix(c, vec3(.36,.41,.47)*mix(.92,.62,h), uMist*(.72+.28*h)); gl_FragColor=vec4(c,uCap>.5?300.:1.); }
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); s.frustumCulled = false; s.renderOrder = 2; this.sky = s; scene.add(s);
  }
  addGrass(scene, a, blades) {
    const n = a.length / 6, pos = [], nor = [], uv = [], col = [], idx = []; const R = (s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s >>> 0) / 4294967296))(5);
    for (let b = 0; b < 26; b++) { const low = b > 17, t = R() * 6.28, r = R() * (low ? .20 : .12), x = Math.cos(t) * r, z = Math.sin(t) * r, h = low ? .015 + R() * .05 : .09 + R() * .25, l = low ? .12 + R() * .16 : .04 + R() * .15, d = R() * 6.28, w = .0026 + R() * .0036, dx = Math.cos(d), dz = Math.sin(d), i0 = pos.length / 3, dry = low ? .8 + R() * .5 : R(), tw = (R() - .5) * 1.6; for (let k = 0; k < 4; k++) { const f = k / 3, W = w * (1 - f * f * .92), cx = x + dx * l * f * f, cz = z + dz * l * f * f, y = h * (low ? Math.sin(f * 2.6) : f * (1.12 - .22 * f)), ax = -dz * Math.cos(tw * f) + dx * Math.sin(tw * f), az = dx * Math.cos(tw * f) + dz * Math.sin(tw * f); for (const s of [-1, 1]) { pos.push(cx + ax * W * s, y, cz + az * W * s); nor.push(dx * .5 + ax * s * .35, .7, dz * .5 + az * s * .35); uv.push(s * .5 + .5, low ? f * .2 : f); const g = (.38 + .62 * f); col.push((.25 + .17 * dry) * g, (.25 + .08 * dry) * g, (.095 + .10 * dry) * g); } if (k < 3) { const q = i0 + k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); this.tuft = g.clone(); /* plain blades for the valley */
    // here every blade shows a scanned one: some green, some dry
    { const u = g.attributes.uv, c = g.attributes.color; for (let b = 0; b < 26; b++) { const dry = (c.getX(b * 8 + 7) / c.getY(b * 8 + 7) - 1) * 3.4, k = DRY[dry > .62 ? b % DRY.length : -1] ?? FRESH[b % FRESH.length]; for (let i = b * 8; i < b * 8 + 8; i++) { const f = u.getY(i), v = (.40 + .60 * f) * 1.25; u.setX(i, (k + .12 + .76 * u.getX(i)) / 8); c.setXYZ(i, v * 1.02, v * .92, v * .80); } } blades.wrapT = REP; blades.repeat.y = -.8; blades.offset.y = 1; }
    const amb = ambUniform(); this.sampleAmb(new THREE.Vector3(0, 1, 10), amb.value); const mat = patchDyn(new THREE.MeshStandardMaterial({ map: blades, vertexColors: true, roughness: .8, side: THREE.DoubleSide }), { amb, grass: true });
    this.grass = []; const cells = new Map(); const up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(); for (let i = 0; i < n; i++) { if (this.ray(at.set(a[i * 6], .2, a[i * 6 + 1]), up, 2.8)) continue; /* nothing grows inside a container */ const k = Math.floor((a[i * 6] + 36) / 18) + 4 * Math.floor((a[i * 6 + 1] + 36) / 18); (cells.get(k) ?? cells.set(k, []).get(k)).push(i); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const l of cells.values()) { const gg = g.clone(), lit = new Float32Array(l.length * 2), im = new THREE.InstancedMesh(gg, mat, l.length); l.forEach((i, j) => { const o = i * 6, s = a[o + 3]; M.compose(new THREE.Vector3(a[o], -.01, a[o + 1]), Q.setFromAxisAngle(Y, a[o + 2]), new THREE.Vector3(s, s * (.8 + (i % 7) * .07), s)); im.setMatrixAt(j, M); const gr = ((i * 7919) % 97) / 97; im.setColorAt(j, _c.setRGB(1.12 - gr * .45, 1.05 - gr * .12, 1 - gr * .35)); lit[j * 2] = a[o + 4]; lit[j * 2 + 1] = a[o + 5]; }); gg.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 2)); im.computeBoundingSphere(); im.receiveShadow = true; this.grass.push(im); scene.add(im); }
  }
  /** fallen leaves, gravel, chips, twigs and dead stalks: placed at load, lit from the sun ray and the light probes */
  addScatter(scene) {
    let s0 = 12345; const R = () => { s0 = Math.imul(s0 ^ s0 >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; const t = Math.imul(s0 ^ s0 >>> 13, 0x297a2d39); return ((t ^ t >>> 16) >>> 0) / 4294967296; };
    const mk = (P, I, C, N) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C ?? P.map(() => 1), 3)); g.setIndex(I); if (N) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); else g.computeVertexNormals(); return g; };
    const leaf = (curl) => { const P = [], I = [], C = []; [[0, .02], [.18, .24], [.42, .36], [.70, .24], [1, .0]].forEach(([t, w], k) => { for (const s of [-1, 0, 1]) { P.push(s * w, .02 + curl * (s * s * w * .9 + (t - .5) ** 2 * 1.3), t - .5); const v = s ? 1 : .72; C.push(v, v, v); } if (k) { const q = k * 3; for (const j of [0, 1]) I.push(q + j - 3, q + j, q + j - 2, q + j - 2, q + j, q + j + 1); } }); return mk(P, I, C); };
    const stone = (d, flat) => { let g = new THREE.IcosahedronGeometry(.5, d); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const p = g.attributes.position, h = (x, y, z) => .5 + .5 * Math.sin(x * 7.1 + flat) * Math.cos(y * 6.3 + 1.7) * Math.sin(z * 8.7 + .6); for (let i = 0; i < p.count; i++) { const k = .74 + .5 * h(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .62, p.getZ(i) * k * .85); } g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); return g; };
    const stick = () => { const P = [], I = [], C = []; for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2, w = .013 * (1 - k * .2); P.push(Math.cos(a) * w + Math.sin(k * 2.1) * .035, .014 + Math.sin(a) * w + (k === 3 ? .03 : 0), k / 3 - .5); C.push(1, 1, 1); if (k < 3) { const q = k * 4 + j, r = k * 4 + (j + 1) % 4; I.push(q, r, q + 4, r, r + 4, q + 4); } } return mk(P, I, C); };
    const stalk = () => { const P = [], I = [], C = [], N = []; for (let b = 0; b < 7; b++) { const a = R() * 6.28, h = .5 + R() * .5, l = .08 + R() * .22, x0 = (R() - .5) * .12, z0 = (R() - .5) * .12, dx = Math.cos(a), dz = Math.sin(a); for (let k = 0; k < 5; k++) { const f = k / 4, hd = k === 3 ? .011 : k === 4 ? .003 : .0022, i0 = P.length / 3; for (const s of [-1, 1]) { P.push(x0 + dx * l * f * f - dz * hd * s, h * f * (1 - .12 * f), z0 + dz * l * f * f + dx * hd * s); const g = .5 + .5 * f; C.push(g * (k > 2 ? .8 : 1), g * (k > 2 ? .68 : 1), g * (k > 2 ? .55 : 1)); N.push(dx * .6, .6, dz * .6); } if (k < 4) I.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2); } } return mk(P, I, C, N); };
    const LEAF = [[.36, .22, .09], [.27, .15, .07], [.44, .32, .13], [.20, .12, .065], [.40, .20, .07]], STONE = [[.30, .28, .25], [.22, .21, .20], [.38, .35, .30], [.17, .15, .13]], CHIP = [[.33, .15, .10], [.40, .38, .34], [.28, .12, .085]], STICK = [[.17, .13, .09], [.25, .20, .15]];
    const amb = ambUniform(); this.sampleAmb(new THREE.Vector3(0, 1, 10), amb.value); const mat = patchDyn(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, side: THREE.DoubleSide }), { amb, grass: 'lit' }), a6 = Array.from({ length: 6 }, () => new THREE.Vector3()), ref = amb.value[2].y;
    const kinds = [{ g: leaf(.35), n: 3000, pal: LEAF, s: [.035, .075], clump: 1 }, { g: leaf(.9), n: 2200, pal: LEAF, s: [.035, .07], clump: 1, tilt: .5 }, { g: stone(1, .3), n: 1500, pal: STONE, s: [.02, .075], pow: 3, tilt: 3 }, { g: stone(0, 2.1), n: 5200, pal: STONE, s: [.010, .028], pow: 2, tilt: 3 }, { g: stone(0, 4.4), n: 900, pal: CHIP, s: [.02, .07], pow: 2, tilt: 3, wall: 1 }, { g: stick(), n: 900, pal: STICK, s: [.12, .42], pow: 2 }, { g: stalk(), n: 420, pal: [[.42, .33, .19], [.34, .27, .15]], s: [.7, 1.2], wall: 2 }];
    const p = new THREE.Vector3(), q = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), cp = {}; this.scatter = [];
    const nz = (x, z) => Math.sin(x * .9 + 1.3) * Math.cos(z * 1.1 - .4) + .6 * Math.sin(x * 2.3 - z * 1.9) + .4 * Math.cos(x * 4.1 + z * 3.3);
    for (const k of kinds) {
      const cells = new Map(); let tries = 0, got = 0; while (got < k.n && tries++ < k.n * 7) {
        p.set((R() - .5) * 67, .12, (R() - .5) * 67); const hard = this.isHard(p.x, p.z) || (p.x < -4 && p.z < -4 && p.x > -28), c = this.bvh.closestPointToPoint(p, cp, 0, .8), d = c && c.point.y > .04 ? c.distance : .8; if (d < .05) continue;
        let w = k.wall ? (d < .5 ? 1 : k.wall > 1 ? .04 : .25) : (.25 + (d < .45 ? .75 : 0)) * (k.clump ? .35 + .8 * Math.max(0, nz(p.x, p.z)) : 1); if (hard && k.wall > 1 && d > .3) w = 0; if (R() > w) continue;
        const roof = this.blocked(p, q.copy(p).addScaledVector(up, 12)); if (roof && (k.wall > 1 || R() > .22)) continue;
        const sun = this.blocked(p, q.copy(p).addScaledVector(G.uSunDir.value, 70)) ? 0 : 1; this.sampleAmb(p.setY(.4), a6); const col = k.pal[R() * k.pal.length | 0], s = k.s[0] + (k.s[1] - k.s[0]) * R() ** (k.pow ?? 1), t = k.tilt ?? .25;
        M.compose(q.set(p.x, t > 2 ? s * .16 : .002, p.z), Q.setFromEuler(e.set((R() - .5) * t, R() * 6.28, (R() - .5) * t)), sc.set(s, s, s)); const ci = Math.floor((p.x + 36) / 12) + 6 * Math.floor((p.z + 36) / 12); (cells.get(ci) ?? cells.set(ci, []).get(ci)).push([M.clone(), col, .7 + R() * .6, sun, Math.min(1.3, a6[2].y / ref) * (d < .3 ? .75 : 1)]); got++;
      }
      for (const [ci, l] of cells) { const g = k.g.clone(), lit = new Float32Array(l.length * 2), im = new THREE.InstancedMesh(g, mat, l.length); l.forEach(([m, c, b, sun, am], j) => { im.setMatrixAt(j, m); im.setColorAt(j, _c.setRGB(c[0] * b, c[1] * b, c[2] * b)); lit[j * 2] = sun; lit[j * 2 + 1] = am; }); g.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 2)); im.computeBoundingSphere(); im.receiveShadow = true; im.userData = { x: (ci % 6) * 12 - 30, z: Math.floor(ci / 6) * 12 - 30, far: k.s[1] > .3 ? 60 : k.s[1] < .04 ? 17 : 30, n: l.length }; this.scatter.push(im); scene.add(im); }
    }
  }
  /** hide small things that are too far to see; thin everything out on slow devices */
  cull(p, lite) { this.litter.cull(p, lite); for (const m of this.scatter) { const u = m.userData, d = Math.hypot(p.x - u.x, p.z - u.z) - 8; m.visible = d < u.far * (lite ? .6 : 1); m.count = lite ? Math.ceil(u.n * .5) : u.n; } for (const m of this.grass) { m.userData.n ??= m.count; m.count = lite ? Math.ceil(m.userData.n * .45) : m.userData.n; } }
  // ---------- queries
  ray(o, d, far, hit = {}) { _ray.origin.copy(o); _ray.direction.copy(d); const h = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far); if (!h) return null; hit.distance = h.distance; hit.point = h.point; hit.normal = h.face.normal; if (hit.normal.dot(d) > 0) hit.normal = hit.normal.clone().negate(); const s = this.surf[this.triSurf[h.faceIndex]]; hit.surf = ({ conc: 'stone', floor: 'stone', brick: 'stone', ground: 'ground', paint: 'metal', rust: 'metal', corr: 'metal', wood: 'wood', fabric: 'soft', nofabric: 'soft', none: 'wood' })[s] || 'stone'; hit.raw = s; if (s === 'ground') hit.surf = this.isHard(h.point.x, h.point.z) ? 'stone' : 'dirt'; return hit; }
  blocked(a, b) { const d = _v1.subVectors(b, a), l = d.length(); if (l < 1e-3) return false; _ray.origin.copy(a); _ray.direction.copy(d.divideScalar(l)); return !!this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, l - .02); }
  isHard(x, z) { return (x > -28 && x < 33 && z < 3 && z > -29) || (Math.abs(x - 4) < 4 && z > 0) || (x > -30 && x < -14 && z > 15 && z < 27) || (x < 8 && z < 11 && z > -3); }
  /** push a vertical capsule out of the level. p = feet position. */
  collide(p, r, h, vel) {
    let ground = false; const seg = _seg; seg.start.set(p.x, p.y + r, p.z); seg.end.set(p.x, p.y + h - r, p.z); const x0 = p.x, y0 = p.y, z0 = p.z; _box.makeEmpty(); _box.expandByPoint(seg.start); _box.expandByPoint(seg.end); _box.min.addScalar(-r); _box.max.addScalar(r);
    this.bvh.shapecast({ intersectsBounds: b => b.intersectsBox(_box), intersectsTriangle: t => { const d = t.closestPointToSegment(seg, _p1, _p2); if (d < r) { const dep = r - d, n = _p2.sub(_p1); if (n.lengthSq() < 1e-10) return; n.normalize(); if (n.y > .55) { ground = true; } else if (n.y > .05 && n.y < .55) { n.y = 0; n.normalize(); } seg.start.addScaledVector(n, dep); seg.end.addScaledVector(n, dep); if (vel) { const v = vel.dot(n); if (v < 0) vel.addScaledVector(n, -v); } } } });
    p.set(seg.start.x, seg.start.y - r, seg.start.z); for (const q of this.posts) { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz), R = r + q.r; if (d < R && d > 1e-4 && p.y < q.h) { p.x += dx / d * (R - d); p.z += dz / d * (R - d); } } return this.floor(p, ground);
  }
  floorY() { return 0; }
  /** nobody leaves the ground plane or the fenced yard */
  floor(p, ground) { if (p.y < 0) { p.y = 0; ground = true; } p.x = Math.min(Math.max(p.x, -HALF + .4), HALF - .4); p.z = Math.min(Math.max(p.z, -HALF + .4), HALF - .4); return ground; }
  buildNav() {
    const N = this.navN = 136, s = this.navS = .5; const g = this.nav = new Uint8Array(N * N), box = new THREE.Box3(); const bv = this.bvh;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -HALF + (i + .5) * s, z = -HALF + (j + .5) * s; box.min.set(x - .42, .3, z - .42); box.max.set(x + .42, 1.75, z + .42); g[j * N + i] = bv.intersectsBox(box, _id) ? 0 : 1; }
    // keep only the region connected to the yard
    const q = [this.cell(4, 20)], seen = new Uint8Array(N * N); seen[q[0]] = 1; while (q.length) { const c = q.pop(); for (const d of [1, -1, N, -N]) { const k = c + d; if (k >= 0 && k < N * N && g[k] && !seen[k]) { seen[k] = 1; q.push(k); } } } this.nav = seen; this.freeCells = []; for (let i = 0; i < N * N; i++) if (seen[i]) this.freeCells.push(i);
    // cells beside waist-high obstacles are potential cover
    this.cover = this.freeCells.filter(c => { const p = this.cellPos(c, _v2); box.min.set(p.x - .9, .5, p.z - .9); box.max.set(p.x + .9, .9, p.z + .9); return bv.intersectsBox(box, _id); });
  }
  cell(x, z) { const N = this.navN; const i = Math.min(Math.max(Math.floor((x + HALF) / this.navS), 0), N - 1), j = Math.min(Math.max(Math.floor((z + HALF) / this.navS), 0), N - 1); return j * N + i; }
  cellPos(c, v = new THREE.Vector3()) { const N = this.navN; return v.set(-HALF + (c % N + .5) * this.navS, 0, -HALF + ((c / N | 0) + .5) * this.navS); }
  nearestFree(x, z) { const c = this.cell(x, z); if (this.nav[c]) return c; const N = this.navN, ci = c % N, cj = c / N | 0; for (let r = 1; r < 12; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = ci + i, b = cj + j; if (a >= 0 && b >= 0 && a < N && b < N && this.nav[b * N + a]) return b * N + a; } return this.freeCells[0]; }
  /** A* on the grid; returns smoothed way-points */
  path(from, to, avoid) {
    const N = this.navN, s = this.nearestFree(from.x, from.z), e = this.nearestFree(to.x, to.z); if (s === e) return [to.clone()]; const gs = this._g ??= new Float32Array(N * N), pr = this._p ??= new Int32Array(N * N); gs.fill(Infinity); gs[s] = 0; pr[s] = -1; const ex = e % N, ey = e / N | 0, heap = [[0, s]]; const push = (f, c) => { let i = heap.push([f, c]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = [f, c]; }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { let i = 0; for (; ;) { let k = i * 2 + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= l[0]) break; heap[i] = heap[k]; i = k; } heap[i] = l; } return t; };
    let it = 0, ok = false; while (heap.length && it++ < (this.reach ?? 9000)) { const [, c] = pop(); if (c === e) { ok = true; break; } const x = c % N, y = c / N | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= N || b >= N) continue; const k = b * N + a; if (!this.nav[k] || (dx && dy && (!this.nav[y * N + a] || !this.nav[b * N + x]))) continue; let w = dx && dy ? 1.414 : 1; if (avoid) w *= 1 + avoid(k); const v = gs[c] + w; if (v < gs[k]) { gs[k] = v; pr[k] = c; push(v + Math.hypot(a - ex, b - ey), k); } } }
    if (!ok) return null; const raw = []; for (let c = e; c !== -1; c = pr[c]) raw.push(c); raw.reverse(); const out = []; let i = 0; while (i < raw.length - 1) { let j = Math.min(raw.length - 1, i + 14); while (j > i + 1 && !this.line(raw[i], raw[j])) j--; out.push(this.cellPos(raw[j])); i = j; } return out;
  }
  line(a, b) { const N = this.navN; let x = a % N, y = a / N | 0; const X = b % N, Y = b / N | 0, n = Math.max(Math.abs(X - x), Math.abs(Y - y)) * 2; for (let i = 1; i < n; i++) { const t = i / n, c = Math.round(y + (Y - y) * t) * N + Math.round(x + (X - x) * t); if (!this.nav[c]) return false; } return true; }
}
const _c = new THREE.Color(), _ray = new THREE.Ray(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _seg = new THREE.Line3(), _box = new THREE.Box3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _id = new THREE.Matrix4();
