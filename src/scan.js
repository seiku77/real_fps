// Scanned surfaces (Poly Haven, CC0): stacks of ground layers for one shader.
import * as THREE from 'three';
const get = async u => { const r = await fetch('assets/' + u); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };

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
