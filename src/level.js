// Loads the level, collision BVH, light probes, sky, grass; builds the nav grid.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH, SAH } from 'three-mesh-bvh';
import { G, patchLevel, patchDyn, ambUniform } from './gfx.js';
export const HALF = 34;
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
  async set(n) { const [map, normalMap, roughnessMap] = await Promise.all([this.tex(`tex/${n}_c.jpg`, { srgb: true }), this.tex(`tex/${n}_n.jpg`), this.tex(`tex/${n}_o.jpg`)]); return { map, normalMap, roughnessMap }; }
}
export class Level {
  async load(A, gfx) {
    const { scene, renderer } = gfx; const sets = ['conc', 'floor', 'brick', 'paint', 'rust', 'corr', 'wood', 'fabric'];
    const [glb, col, meta, probes, env, sky, ind, sun, noise, mask, grass, dC, dN, aC, aN, fl, ...S] = await Promise.all([A.glb('level.glb'), A.bin('level_col.bin'), A.json('level.json'), A.bin('probes.bin'), A.bin('env.bin'), A.tex('sky.jpg', { srgb: true, rep: false, mip: false }), A.tex('lm_ind.webp', { rep: false }), A.tex('lm_sun.webp', { rep: false }), A.tex('tex/noise.png'), A.tex('ground_mask.png', { rep: false }), A.bin('grass.bin'), A.tex('tex/dirt_c.jpg', { srgb: true }), A.tex('tex/dirt_n.jpg'), A.tex('tex/asphalt_c.jpg', { srgb: true }), A.tex('tex/asphalt_n.jpg'), A.set('floor'), ...sets.map(n => A.set(n))]);
    G.tNoise.value = noise; G.tLmInd.value = ind; G.tLmSun.value = sun; G.uSunDir.value.fromArray(meta.sun);
    // environment (sun removed) for reflections
    const et = new THREE.DataTexture(new Uint16Array(256 * 128 * 4), 256, 128, THREE.RGBAFormat, THREE.HalfFloatType), src = new Uint16Array(env); for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const a = ((127 - y) * 256 + x) * 3, b = (y * 256 + x) * 4; et.image.data[b] = src[a]; et.image.data[b + 1] = src[a + 1]; et.image.data[b + 2] = src[a + 2]; et.image.data[b + 3] = 15360; }
    et.mapping = THREE.EquirectangularReflectionMapping; et.magFilter = et.minFilter = THREE.LinearFilter; et.needsUpdate = true; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(et).texture; pm.dispose(); et.dispose();
    const mats = {}; sets.forEach((n, i) => { const s = S[i]; mats[n] = patchLevel(new THREE.MeshStandardMaterial({ ...s, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1, 1) }), { tint: n === 'paint' || n === 'rust' || n === 'corr', grime: n === 'fabric' || n === 'wood' ? .5 : 1 }); });
    mats.ground = patchLevel(new THREE.MeshStandardMaterial({ map: dC, normalMap: dN, roughness: 1, metalness: 0 }), { ground: true, uniforms: { tMask: { value: mask }, tC1: { value: aC }, tN1: { value: aN }, tC2: { value: fl.map }, tN2: { value: fl.normalMap } } });
    const amb = ambUniform(); mats.glass = patchDyn(new THREE.MeshStandardMaterial({ color: 0x8a9488, roughness: .12, metalness: 0, transparent: true, opacity: .30, side: THREE.DoubleSide, depthWrite: false }), { amb });
    this.group = new THREE.Group(); const geos = [];
    glb.scene.updateMatrixWorld(true); const list = []; glb.scene.traverse(o => o.isMesh && list.push(o));
    for (const o of list) { const g = o.geometry, n = o.material.name; if (g.attributes.uv1) { g.setAttribute('uv1_', g.attributes.uv1); g.deleteAttribute('uv1'); } const m = new THREE.Mesh(g, mats[n]); m.name = o.name; m.receiveShadow = n !== 'glass'; m.matrixAutoUpdate = false; if (n === 'glass') m.renderOrder = 5; else geos.push(g); this.group.add(m); }
    scene.add(this.group); this.mats = mats; this.geos = geos;
    // collision
    this.surf = meta.surf; const nt = meta.tris, pos = new Float32Array(col, 0, nt * 9), ids = new Uint8Array(col, nt * 36, nt); const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cg.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: nt * 3 }, (_, i) => i), 1)); this.colGeo = cg; this.triSurf = ids; this.bvh = new MeshBVH(cg, { strategy: SAH, targetLeafSize: 8 });
    // probes
    this.pr = meta.probes; const h = new Uint16Array(probes); this.probe = new Float32Array(h.length); for (let i = 0; i < h.length; i++) this.probe[i] = THREE.DataUtils.fromHalfFloat(h[i]);
    this.sampleAmb(new THREE.Vector3(-16, 4, -16), amb.value);
    this.addSky(scene, sky); this.addGrass(scene, new Float32Array(grass)); this.buildNav();
  }
  /** trilinear ambient-cube lookup into 6 Vector3 */
  sampleAmb(p, out) {
    const { n, step, x0, z } = this.pr, [nx, ny, nz] = n; const fx = Math.min(Math.max((p.x - x0) / step, 0), nx - 1.001), fy = Math.min(Math.max((-p.z - x0) / step, 0), ny - 1.001); let k = 0; while (k < nz - 2 && p.y > z[k + 1]) k++; const fz = Math.min(Math.max((p.y - z[k]) / (z[k + 1] - z[k]), 0), 1), ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy;
    for (let f = 0; f < 6; f++) { let r = 0, g = 0, B = 0; for (let c = 0; c < 8; c++) { const w = (c & 1 ? a : 1 - a) * (c & 2 ? b : 1 - b) * (c & 4 ? fz : 1 - fz); if (w < 1e-4) continue; const i = (((k + (c >> 2)) * ny + iy + ((c >> 1) & 1)) * nx + ix + (c & 1)) * 18 + f * 3; r += this.probe[i] * w; g += this.probe[i + 1] * w; B += this.probe[i + 2] * w; } out[f].set(r, g, B); } return out;
  }
  addSky(scene, tex) {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: tex }, uSunDir: G.uSunDir }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_Position.z=p.w*.99999; }', fragmentShader: `varying vec3 d; uniform sampler2D t; uniform vec3 uSunDir;
      void main(){ vec3 n=normalize(d); vec2 uv=vec2(atan(n.z,n.x)*.15915494+.5, acos(clamp(n.y,-1.,1.))*.31830989/.5625); vec3 c=textureGrad(t,vec2(uv.x,min(uv.y,.999)),vec2(0),vec2(0)).rgb; float L=dot(c,vec3(.33)); c=c*(.72+1.5*L*L); float s=max(dot(n,uSunDir),0.); c+=vec3(1.,.88,.68)*(pow(s,900.)*14.+smoothstep(.99988,.99996,s)*260.+pow(s,60.)*.5);
      float h=exp(-max(n.y,0.)*9.); c=mix(c, vec3(.36,.41,.47)*.95+vec3(1.,.80,.55)*pow(s,6.)*.35, h*.42); gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); s.frustumCulled = false; s.renderOrder = 2; this.sky = s; scene.add(s);
  }
  addGrass(scene, a) {
    const n = a.length / 6, pos = [], nor = [], uv = [], col = [], idx = []; const R = (s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s >>> 0) / 4294967296))(5);
    for (let b = 0; b < 15; b++) { const t = R() * 6.28, r = R() * .13, x = Math.cos(t) * r, z = Math.sin(t) * r, h = .10 + R() * .24, l = .05 + R() * .13, d = R() * 6.28, w = .0032 + R() * .003, dx = Math.cos(d), dz = Math.sin(d), i0 = pos.length / 3, dry = R(); for (let k = 0; k < 4; k++) { const f = k / 3, W = w * (1 - f * .85), cx = x + dx * l * f * f, cz = z + dz * l * f * f, y = h * f * (1 - .15 * f); for (const s of [-1, 1]) { pos.push(cx - dz * W * s, y, cz + dx * W * s); nor.push(dx * .5, .7, dz * .5); uv.push(s * .5 + .5, f); const g = (.45 + .55 * f); col.push((.30 + .12 * dry) * g, (.27 + .05 * dry) * g, (.12 + .06 * dry) * g); } if (k < 3) { const q = i0 + k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const amb = ambUniform(); this.sampleAmb(new THREE.Vector3(0, 1, 10), amb.value); const mat = patchDyn(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), { amb, grass: true });
    this.grass = []; const cells = new Map(); for (let i = 0; i < n; i++) { const k = Math.floor((a[i * 6] + 36) / 18) + 4 * Math.floor((a[i * 6 + 1] + 36) / 18); (cells.get(k) ?? cells.set(k, []).get(k)).push(i); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const l of cells.values()) { const gg = g.clone(), lit = new Float32Array(l.length * 2), im = new THREE.InstancedMesh(gg, mat, l.length); l.forEach((i, j) => { const o = i * 6, s = a[o + 3]; M.compose(new THREE.Vector3(a[o], -.01, a[o + 1]), Q.setFromAxisAngle(Y, a[o + 2]), new THREE.Vector3(s, s * (.8 + (i % 7) * .07), s)); im.setMatrixAt(j, M); lit[j * 2] = a[o + 4]; lit[j * 2 + 1] = a[o + 5]; }); gg.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 2)); im.computeBoundingSphere(); im.receiveShadow = true; this.grass.push(im); scene.add(im); }
  }
  // ---------- queries
  ray(o, d, far, hit = {}) { _ray.origin.copy(o); _ray.direction.copy(d); const h = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far); if (!h) return null; hit.distance = h.distance; hit.point = h.point; hit.normal = h.face.normal; if (hit.normal.dot(d) > 0) hit.normal = hit.normal.clone().negate(); const s = this.surf[this.triSurf[h.faceIndex]]; hit.surf = ({ conc: 'stone', floor: 'stone', brick: 'stone', ground: 'ground', paint: 'metal', rust: 'metal', corr: 'metal', wood: 'wood', fabric: 'soft', nofabric: 'soft', none: 'wood' })[s] || 'stone'; hit.raw = s; if (s === 'ground') hit.surf = this.isHard(h.point.x, h.point.z) ? 'stone' : 'dirt'; return hit; }
  blocked(a, b) { const d = _v1.subVectors(b, a), l = d.length(); if (l < 1e-3) return false; _ray.origin.copy(a); _ray.direction.copy(d.divideScalar(l)); return !!this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, l - .02); }
  isHard(x, z) { return (x > -28 && x < 33 && z < 3 && z > -29) || (Math.abs(x - 4) < 4 && z > 0) || (x > -30 && x < -14 && z > 15 && z < 27) || (x < 8 && z < 11 && z > -3); }
  /** push a vertical capsule out of the level. p = feet position. */
  collide(p, r, h, vel) {
    let ground = false; const seg = _seg; seg.start.set(p.x, p.y + r, p.z); seg.end.set(p.x, p.y + h - r, p.z); const x0 = p.x, y0 = p.y, z0 = p.z; _box.makeEmpty(); _box.expandByPoint(seg.start); _box.expandByPoint(seg.end); _box.min.addScalar(-r); _box.max.addScalar(r);
    this.bvh.shapecast({ intersectsBounds: b => b.intersectsBox(_box), intersectsTriangle: t => { const d = t.closestPointToSegment(seg, _p1, _p2); if (d < r) { const dep = r - d, n = _p2.sub(_p1); if (n.lengthSq() < 1e-10) return; n.normalize(); if (n.y > .55) { ground = true; } else if (n.y > .05 && n.y < .55) { n.y = 0; n.normalize(); } seg.start.addScaledVector(n, dep); seg.end.addScaledVector(n, dep); if (vel) { const v = vel.dot(n); if (v < 0) vel.addScaledVector(n, -v); } } } });
    p.set(seg.start.x, seg.start.y - r, seg.start.z); if (p.y < 0) { p.y = 0; ground = true; } p.x = Math.min(Math.max(p.x, -HALF + .4), HALF - .4); p.z = Math.min(Math.max(p.z, -HALF + .4), HALF - .4); return ground;
  }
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
    let it = 0, ok = false; while (heap.length && it++ < 9000) { const [, c] = pop(); if (c === e) { ok = true; break; } const x = c % N, y = c / N | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= N || b >= N) continue; const k = b * N + a; if (!this.nav[k] || (dx && dy && (!this.nav[y * N + a] || !this.nav[b * N + x]))) continue; let w = dx && dy ? 1.414 : 1; if (avoid) w *= 1 + avoid(k); const v = gs[c] + w; if (v < gs[k]) { gs[k] = v; pr[k] = c; push(v + Math.hypot(a - ex, b - ey), k); } } }
    if (!ok) return null; const raw = []; for (let c = e; c !== -1; c = pr[c]) raw.push(c); raw.reverse(); const out = []; let i = 0; while (i < raw.length - 1) { let j = Math.min(raw.length - 1, i + 14); while (j > i + 1 && !this.line(raw[i], raw[j])) j--; out.push(this.cellPos(raw[j])); i = j; } return out;
  }
  line(a, b) { const N = this.navN; let x = a % N, y = a / N | 0; const X = b % N, Y = b / N | 0, n = Math.max(Math.abs(X - x), Math.abs(Y - y)) * 2; for (let i = 1; i < n; i++) { const t = i / n, c = Math.round(y + (Y - y) * t) * N + Math.round(x + (X - x) * t); if (!this.nav[c]) return false; } return true; }
}
const _ray = new THREE.Ray(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _seg = new THREE.Line3(), _box = new THREE.Box3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _id = new THREE.Matrix4();
