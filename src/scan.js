// Scanned surfaces and stones (Poly Haven, CC0): stacks of ground layers for one shader, sets for props, stones in the thousands.
import * as THREE from 'three';
import { patchDyn } from './gfx.js';
const get = async u => { const r = await fetch('assets/scan/' + u); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };

/** several pictures of the same size as one texture array */
export async function stack(names, end, N, { srgb = false, an = 8 } = {}) {
  const D = new Uint8Array(N * N * 4 * names.length), c = new OffscreenCanvas(N, N), x = c.getContext('2d', { willReadFrequently: true }), I = await Promise.all(names.map(async n => createImageBitmap(await (await get(n + end + '.jpg')).blob(), { colorSpaceConversion: 'none', resizeWidth: N, resizeHeight: N, resizeQuality: 'high' })));
  I.forEach((b, i) => { x.drawImage(b, 0, 0); D.set(x.getImageData(0, 0, N, N).data, i * N * N * 4); b.close(); });
  const t = new THREE.DataArrayTexture(D, N, N, names.length); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = an; t.needsUpdate = true; return t;
}
/** reads one layer twice, at places that slow noise picks, so that nothing repeats; near the eye the relief shifts with the view. n: normal x, normal y, height */
export const SCAN = near => /* glsl */`uniform sampler2DArray tScC, tScN; vec2 gDx, gDy; vec3 gPv; float gKn;
  void scan(float L, vec2 w, float s, float deep, out vec3 c, out vec3 n){ vec2 u=w*s, dx=gDx*s, dy=gDy*s; float k=gKn*9., i=floor(k), f=fract(k); vec2 A=u+sin(vec2(3.1,7.3)*i), B=u+sin(vec2(3.1,7.3)*(i+1.)); f=smoothstep(.36,.64,f); /* most of the ground needs only one of the two */ if(f>.5){ vec2 t=A; A=B; B=t; f=1.-f; }
    ${near ? 'if(gPv.z>.01){ vec2 pv=gPv.xy*deep*s*gPv.z; vec2 a0=A; for(int q=0;q<2;q++) A=a0+pv*(textureGrad(tScN,vec3(A,L),dx,dy).b-.6); if(f>.004){ a0=B; for(int q=0;q<2;q++) B=a0+pv*(textureGrad(tScN,vec3(B,L),dx,dy).b-.6); } }' : ''}
    n=textureGrad(tScN,vec3(A,L),dx,dy).rgb; c=textureGrad(tScC,vec3(A,L),dx,dy).rgb; if(f>.004){ vec3 nb=textureGrad(tScN,vec3(B,L),dx,dy).rgb; f=smoothstep(.0,1.,clamp(f+(nb.b-n.b)*(1.-abs(2.*f-1.))*1.2,0.,1.)); c=mix(c,textureGrad(tScC,vec3(B,L),dx,dy).rgb,f); n=mix(n,nb,f); } n.xy=n.xy*2.-1.; }
  float over(float t, float under, float top){ return smoothstep(-.16,.16,(t-.5)*1.7+(top-under)*.9*(1.-abs(2.*t-1.))); }\n`;

let stones; // geometry is shared by both fields
export async function loadStones() {
  return stones ??= Promise.all([get('stones.json').then(r => r.json()), get('stones.bin').then(r => r.arrayBuffer())]).then(([J, B]) => J.map(m => ({ ...m, lods: m.lods.map(l => {
    const g = new THREE.BufferGeometry(), P = new Float32Array(l.nv * 3), C = new Float32Array(l.nv * 4), q = new Int16Array(B, l.p, l.nv * 3); let lo = 1; for (let i = 0; i < l.nv; i++) lo = Math.min(lo, q[i * 3 + 1] / 32000); for (let i = 0; i < P.length; i++) P[i] = q[i] / 32000; for (let i = 0; i < l.nv; i++) { C[i * 4] = C[i * 4 + 1] = C[i * 4 + 2] = 1; C[i * 4 + 3] = Math.min(1, .45 + (P[i * 3 + 1] - lo) * .8); }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(B, l.n, l.nv * 3), v => v / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(B, l.u, l.nv * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(B, l.i, l.ni), 1)); return g;
  }) })));
}
/** collects stones by kind and builds one instanced mesh for each */
export class Stones {
  constructor(kinds, A, amb, sulk) { this.K = kinds; this.L = new Map(); this.A = A; this.amb = amb; this.wet = sulk; }
  add(kind, lod, m, tint) { const k = kind * 2 + lod; (this.L.get(k) ?? this.L.set(k, []).get(k)).push(m, tint); }
  async build(to) {
    const mats = {}, out = []; for (const [k, l] of this.L) { const K = this.K[k >> 1], M = mats[K.tex] ??= Promise.all([this.A.tex(`scan/${K.tex}_c.jpg`, { srgb: true }), this.A.tex(`scan/${K.tex}_n.jpg`)]).then(([map, normalMap]) => patchDyn(new THREE.MeshStandardMaterial({ map, normalMap, roughness: .92 }), { amb: this.amb, ao: true, key: 'stone' + this.wet, mod: s => { s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb *= vColor.rgb; gAO = vColor.a;', `{ float g=dot(diffuseColor.rgb,vec3(.33)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(g),${this.wet ? '.80' : '.45'})*vColor.rgb; gAO=vColor.a; }`); } }));
      const q = new THREE.InstancedMesh(K.lods[k & 1], await M, l.length / 2), c = new THREE.Color(); for (let i = 0; i < l.length; i += 2) { q.setMatrixAt(i / 2, l[i]); q.setColorAt(i / 2, c.setRGB(...l[i + 1])); } q.frustumCulled = false; q.receiveShadow = true; q.castShadow = false; q.matrixAutoUpdate = false; to.add(q); out.push(q); } return out;
  }
}
