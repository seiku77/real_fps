// Renderer, lighting model (baked GI + baked/real-time sun), post-processing.
import * as THREE from 'three';
const C = THREE.ShaderChunk, { clamp } = THREE.MathUtils;
export const SUN_COLOR = new THREE.Color(5.3, 4.25, 2.70);

export const LAMPS = 8;
// uniforms shared by every patched material
export const G = {
  tNoise: { value: null }, tLmInd: { value: null }, tLmSun: { value: null }, tSunDepth: { value: null }, uSunMat: { value: new THREE.Matrix4() },
  uSunDir: { value: new THREE.Vector3(.672, .558, .487) }, uTime: { value: 0 }, uFog: { value: 1 }, uVMProj: { value: new THREE.Matrix4() }, uIsVM: { value: 1 }, uSunTexel: { value: 1 / 4096 }, uSSR: { value: 0 }, uHaze: { value: new THREE.Vector2(.0026, .10) }, uSunOff: { value: new THREE.Vector2(.03, .0004) }, tScope: { value: null },
  uDay: { value: new THREE.Vector3(1, 1, 1) }, uBeam: { value: new THREE.Vector3(1, .86, .62) }, uNight: { value: 0 }, uWorn: { value: 0 }, uHall: { value: [new THREE.Vector3(1e6, 1e6, 1e6), new THREE.Vector3(1e6, 1e6, 1e6)] }, uDisk: { value: 1 }, uMist: { value: 0 }, /* fog in front of the sky */ // what is left of the baked daylight, see setNight
  uLP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, uLD: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, // fires (direction w = 0, x = flicker) and hand lamps: position + reach, direction + cosine
  uHQ: { value: 1 }, uCap: { value: 0 }, uProbe: { value: 0 }, tPr0: { value: null }, tPr1: { value: null }, uPr0: { value: new THREE.Vector3() }, uPr1: { value: new THREE.Vector3() }, // puddle pictures, see look.js
};
const PARS = /* glsl */`
varying vec3 vWP; uniform sampler2D tNoise; uniform vec3 uSunDir, uDay; uniform float uFog, uTime, uCap, uNight; uniform vec2 uHaze; uniform vec3 uHall[2];
float lumi(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 haze(vec3 c, vec3 wp){
  vec3 d = wp - cameraPosition; float l = length(d); d /= max(l,1e-4);
  float hd = exp(-max(0., mix(cameraPosition.y, wp.y, .5))*uHaze.y);
  float f = (1.-exp(-l*uHaze.x*hd))*uFog; float s = max(dot(d,uSunDir),0.);
  vec3 ha = (uHall[0]-cameraPosition)/(d+1e-5), hb = (uHall[1]-cameraPosition)/(d+1e-5), hn = min(ha,hb), hx = max(ha,hb); float hi = max(min(min(hx.x,hx.y),min(hx.z,l)) - max(max(hn.x,hn.y),max(hn.z,0.)), 0.)/max(l,1e-4); // the air under the roof of the hall gets no light from the sky
  f *= 1.-.84*hi;
  return mix(c, (vec3(.36,.41,.47)*.62 + vec3(1.,.80,.55)*(pow(s,6.)*.30+pow(s,40.)*.25))*uDay, f);
}`;
G.PARS = PARS;
/** fires and the lamps that sentries carry. Only paid for at night */
const LAMP = /* glsl */`uniform vec4 uLP[${LAMPS}], uLD[${LAMPS}];
vec3 lamps(vec3 p, vec3 n){ vec3 s=vec3(0.); if(uNight<.5) return s; for(int i=0;i<${LAMPS};i++){ vec4 L=uLP[i], D=uLD[i]; vec3 d=L.xyz-p; float q=dot(d,d); if(q>=L.w*L.w) continue; float l=sqrt(q), a=1.-l/L.w; d/=max(l,1e-3);
  if(D.w>0.) s+=vec3(1.,.93,.80)*120.*smoothstep(D.w,D.w+.10,dot(-d,D.xyz))*max(dot(n,d),0.)*smoothstep(0.,.25,a)/(q+.5); else s+=vec3(1.,.40,.11)*27.*D.x*max(dot(n,d)*.8+.2,0.)*a*a/(q+.6); } return s; }`;
// reflection from a cube picture taken over the puddle: its alpha holds distances, so the ray is followed to the surface it really meets
const PROBE = `
vec4 prCube(vec3 d, float w){ return w<.5 ? textureCube(tPr0,d) : textureCube(tPr1,d); }
vec3 puddle(vec3 p, vec3 r){ vec3 a=p-uPr0, b=p-uPr1; float w=step(dot(b.xz,b.xz),dot(a.xz,a.xz)); vec3 o=w<.5?a:b; float l=prCube(r,w).a; for(int i=0;i<3;i++){ vec3 q=normalize(o+r*l); l=max(dot(q*prCube(q,w).a-o,r),.05); } return min(prCube(normalize(o+r*l),w).rgb,vec3(14.)); }
`;
/** the colours of a battle. k: 0 as it is, 1 a cold grey morning, 2 sun, sulphur and dust */
const GRADED = /* glsl */`
vec3 graded(vec3 c, float k){ if(k<.5) return c; float Y=dot(c,vec3(.2126,.7152,.0722)); if(k<1.5){ c=mix(vec3(Y),c,.66); c*=mix(vec3(.93,1.,1.06),vec3(1.04,1.01,.95),smoothstep(.1,.8,Y)); c=mix(c,c*c*(3.-2.*c),.22); return c*.985+vec3(.006,.008,.010); }
 float b=clamp((c.b-max(c.r,c.g))*3.,0.,1.); c=mix(vec3(Y),c,mix(.74,.42,b)); c*=mix(vec3(1.,.99,.98),vec3(1.07,1.01,.88),smoothstep(.12,.85,Y)); c=mix(c,c*c*(3.-2.*c),.26); return c*.985+vec3(.010,.008,.005); }
`;
// the grading of the full-screen pass as a tone mapping curve, for the headset where that pass does not run. toneMappingExposure carries two numbers: floor = shadow lift * 100, fraction = exposure / 64
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', GRADED + `vec3 CustomToneMapping( vec3 v ) {
  float hk=floor(toneMappingExposure*.001), lf=(floor(toneMappingExposure)-hk*1000.)*.01, L; v*=fract(toneMappingExposure)*64.; L=dot(v,vec3(.2126,.7152,.0722)); float k=1.+lf*2.2*exp(-L*7.); v=max(mix(vec3(L)*k,v*k,1.05)-.004,0.);
  v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); v=clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);
  v=pow(v,vec3(1./2.2)); v=mix(v,v*v*(3.-2.*v),.30); v*=mix(vec3(1.02,1.,.965),vec3(.975,1.,1.03),1.-v); v=clamp(graded(clamp(v,0.,1.),hk),0.,1.); return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(.04045,v)); }`);
if (!C.tonemapping_pars_fragment.includes('uSunDir') && !C.tonemapping_pars_fragment.includes('hk=floor')) throw new Error('tone mapping patch target missing');
const OPAQUE = `#include <opaque_fragment>\n gl_FragColor.rgb = haze(gl_FragColor.rgb, vWP); if(uCap>.5) gl_FragColor.a = min(length(vWP-cameraPosition),300.);`;
const VPARS = `varying vec3 vWP;\n`;
const WPOS = /* glsl */`#include <project_vertex>
{ vec4 wp_ = vec4(transformed,1.);
#ifdef USE_INSTANCING
 wp_ = instanceMatrix * wp_;
#endif
 vWP = (modelMatrix*wp_).xyz; }`;
const swap = (src, pairs) => { for (const [a, b] of pairs) { if (!src.includes(a)) throw new Error('shader patch target missing: ' + a); src = src.replace(a, b); } return src; };
const dirShadow = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
const lightsBegin = (vis) => swap(C.lights_fragment_begin, [['getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n directLight.color *= ' + vis + ';']]);

/** Static level surfaces: lightmapped indirect light + baked soft sun visibility. look: shader parts from surface.js: pars, map (sets the colour, gAO, gRgh, gNw: normal in the world, gMs: small shadows in the relief) */
export function patchLevel(mat, { look, ground = false, uniforms = {}, key }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, uniforms);
    s.vertexShader = swap(VPARS + 'attribute vec2 uv1_; varying vec2 vLm;\n' + s.vertexShader, [['#include <project_vertex>', WPOS + '\n vLm = uv1_;']]);
    let f = s.fragmentShader;
    f = swap(f, [
      ['#include <common>', '#include <common>\n' + PARS + LAMP + 'varying vec2 vLm; uniform sampler2D tLmInd, tLmSun; float gAO = 1.; float gSunVis; float gWet = 0., gMs = 1., gRgh = .9; vec3 gNw; uniform float uHQ;' + (ground ? 'uniform sampler2D tMask; uniform float uSSR, uProbe; uniform samplerCube tPr0, tPr1; uniform vec3 uPr0, uPr1;' + PROBE : '') + look.pars],
      ['#include <map_fragment>', look.map],
      ['#include <color_fragment>', ''],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRgh,.04,1.);'],
      ['#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(gNw,0.)).xyz);'],
      ['#include <lights_fragment_begin>', 'gSunVis = texture2D(tLmSun, vLm).r; gSunVis = clamp(gSunVis*gSunVis/max(dot(nonPerturbedNormal, (viewMatrix*vec4(uSunDir,0.)).xyz), .07), 0., 1.)*gMs;\n' + lightsBegin('gSunVis')],
      ['#include <lights_fragment_maps>', /* glsl */`
        vec3 lmI = pow(texture2D(tLmInd, vLm).rgb, vec3(2.2))*4.0*uDay;
        vec3 dn = (vec4(normal - nonPerturbedNormal,0.)*viewMatrix).xyz;
        lmI *= clamp(1. + dot(dn, vec3(.40,.85,.30))*.95, .35, 1.9)*gAO;
        irradiance += lmI + lamps(vWP, normalize((vec4(normal,0.)*viewMatrix).xyz));
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness)*clamp(lumi(lmI)*1.05,0.,1.15)*mix(1.,gAO,.7)${ground ? '*(1.-gWet*max(uSSR,uProbe))' : ''};${ground ? '\n if(uProbe>.5 && gWet>.02){ vec2 rp=texture2D(tNoise,vWP.xz*.35+uTime*.013).rg+texture2D(tNoise,vWP.zx*.61-uTime*.017).gb-1.; vec3 pr=reflect(normalize(vWP-cameraPosition),normalize(vec3(rp.x*.035,1.,rp.y*.035))); pr.y=max(pr.y,.01); radiance += gWet*puddle(vWP,normalize(pr))*uDay; }' : ''}`],
      ['#include <opaque_fragment>', OPAQUE + (ground ? '\n if(uCap<.5) gl_FragColor.a = 1.-gWet*uSSR;' : '')], ['#include <fog_fragment>', '']]);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'lvl' + key; mat.vertexColors = !ground; return mat;
}
/** Moving things: ambient-cube light probes + static sun depth map (+ real-time shadows from other movers). */
export function patchDyn(mat, { amb, view = false, ao = false, grass = false, paint = false, uniforms = {}, mod = null, key = '' }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, { uAmb: amb }, uniforms);
    s.vertexShader = swap(VPARS + (view ? 'uniform mat4 uVMProj; uniform float uIsVM;' : '') + (paint ? 'attribute float _paint; varying float vPt; varying vec3 vOP;' : '') + (grass ? 'attribute vec2 aLit; varying vec2 vLit; uniform float uTime;' : '') + '\n' + s.vertexShader, [['#include <project_vertex>', (paint ? 'vPt = _paint; vOP = position;\n' : '') + (grass === 'lit' ? 'vLit = aLit;\n' : grass ? `{ vec4 ip = instanceMatrix*vec4(0.,0.,0.,1.); float b = uv.y*uv.y; transformed.xz += b*vec2(sin(uTime*1.7+ip.x*.8+ip.z*.5), cos(uTime*1.3+ip.z*.9))*.05; vLit = aLit; }\n` : '') + WPOS + (view ? `\n if(uIsVM>.5){ gl_Position = uVMProj*mvPosition; gl_Position.z = gl_Position.z*.04 - gl_Position.w*.96; }` : '')]]);
    s.fragmentShader = swap(s.fragmentShader, [
      ['#include <common>', '#include <common>\n' + PARS + LAMP + (grass ? 'varying vec2 vLit;' : '') + (paint ? 'varying float vPt; varying vec3 vOP; uniform vec3 uPc[3]; uniform float uPk; uniform float uWorn; float wW = 0., wD = 0., wS = 0.;' : '') + /* glsl */`
        uniform vec3 uAmb[6]; uniform highp sampler2D tSunDepth; uniform mat4 uSunMat; uniform float uSunTexel; uniform vec2 uSunOff; float gAO = 1.;
        vec3 ambCube(vec3 n){ vec3 q=n*n; return (q.x*(n.x>0.?uAmb[0]:uAmb[1]) + q.y*(n.y>0.?uAmb[2]:uAmb[3]) + q.z*(n.z>0.?uAmb[4]:uAmb[5]))*uDay; }
        float sunStatic(vec3 wp, vec3 n){ vec4 p = uSunMat*vec4(wp + n*uSunOff.x + uSunDir*.04,1.); if(any(greaterThan(abs(p.xyz-.5),vec3(.5)))) return 1.; float s=0.; 
          for(int i=0;i<4;i++){ vec2 o = vec2(i&1, i>>1)*1.6-.8; s += step(p.z-uSunOff.y, texture2D(tSunDepth, p.xy+o*uSunTexel).r); } return s*.25; }`],
      ...(paint ? [['#include <map_fragment>', /* glsl */`#include <map_fragment>
        if(vPt<-.5) diffuseColor.rgb = vec3(.27,.27,.26); if(uPk>2.5){ if(vPt>.25 && vPt<.75) diffuseColor.rgb = min(diffuseColor.rgb*uPc[0], vec3(.75)); } float ptM = step(.75,vPt)*step(.5,uPk)*step(uPk,2.5); if(ptM>.01){ float l = lumi(diffuseColor.rgb), wn = smoothstep(.075,.22,l); vec3 pc = uPc[0];
         if(uPk>1.5){ vec2 u = vec2(vOP.z + vOP.x*.55, vOP.y*1.25 + vOP.x*.8); vec2 e = (texture2D(tNoise,u*5.).rg-.5)*.030; float a = texture2D(tNoise,u*1.55+e).r, b = texture2D(tNoise,u*1.9+e+.41).g; pc = mix(pc, uPc[1], smoothstep(.505,.520,a)); pc = mix(pc, uPc[2], smoothstep(.570,.585,b)); }
         diffuseColor.rgb = mix(diffuseColor.rgb, mix(pc*clamp(l/.031,.55,1.55), diffuseColor.rgb, wn*.8), ptM); }
        if(uWorn>.5 && vPt>-.5){ /* handled for years: bare edges, scratches, dust that stays where no hand goes */
         float l0 = lumi(texture2D(map,vMapUv).rgb), l1 = lumi(texture2D(map,vMapUv,3.5).rgb), mt = texture2D(metalnessMap,vMapUv).b; vec2 u = vec2(vOP.z+vOP.x*.6, vOP.y+vOP.x*.8); vec3 n1 = texture2D(tNoise,u*3.1).rgb, n2 = texture2D(tNoise,u*11.+.3).rgb;
         wW = smoothstep(.06,.50,(l0-l1)/(l1+.010))*smoothstep(.26,.56,n1.r*.6+n2.g*.4); float sc = texture2D(tNoise,vec2(u.x*1.3+u.y*5.,(u.y-u.x*.22)*46.)).r*texture2D(tNoise,vec2(u.x*2.1-u.y*3.,(u.y+u.x*.35)*39.)+.5).g; wW = max(wW, smoothstep(.36,.46,sc)*smoothstep(.48,.66,n1.b)*.5);
         wD = smoothstep(.42,.72,n1.g*.65+n2.b*.35)*(1.-wW)*smoothstep(.25,-.15,(l0-l1)/(l1+.010)); wS = n1.b*.6+n2.r*.4-.5; vec3 base = diffuseColor.rgb; diffuseColor.rgb = mix(base, mix(base*2.1+.012, vec3(.36,.345,.32), mt*.8), wW); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.150,.128,.098), wD*.30); }`], ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if(vPt<-.5) roughnessFactor = .62; else roughnessFactor = mix(roughnessFactor, max(roughnessFactor,.52), step(.75,vPt)*step(.5,uPk)*step(uPk,2.5)); if(uWorn>.5 && vPt>-.5) roughnessFactor = clamp(mix(roughnessFactor + wS*.34, .36, wW*.7) + wD*.28, .16, 1.);'], ['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if(vPt<-.5) metalnessFactor = 0.; if(uWorn>.5) metalnessFactor = mix(metalnessFactor, metalnessFactor*.9+.1, wW)*(1.-wD*.55);']] : []),
      ...(ao ? [['#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb; gAO = vColor.a;']] : []),
      ['#include <lights_fragment_begin>', `vec3 wN = normalize((vec4(normal,0.)*viewMatrix).xyz); float sV = ${grass ? 'vLit.x' : 'sunStatic(vWP, normalize((vec4(nonPerturbedNormal,0.)*viewMatrix).xyz))*mix(1.,smoothstep(.0,.45,gAO),.8)'};\n` + lightsBegin('sV')],
      ['#include <lights_fragment_maps>', /* glsl */`
        #ifdef USE_ROUGHNESSMAP
         gAO *= texelRoughness.r;
        #endif
        irradiance += ambCube(${grass && grass !== 'lit' ? 'normalize(wN+vec3(0.,1.,0.))' : 'wN'})*gAO${grass ? '*vLit.y' : ''} + lamps(vWP, wN)*gAO;
        vec3 rf = (vec4(reflect(-geometryViewDir, geometryNormal),0.)*viewMatrix).xyz;
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness)*clamp(lumi(ambCube(rf))*1.35,0.,1.1)*gAO;`],
      ['#include <opaque_fragment>', OPAQUE], ['#include <fog_fragment>', '']]); mod?.(s);
  };
  mat.customProgramCacheKey = () => `dyn${+view}${+ao}${grass}${+paint}${key}`; if (ao) mat.vertexColors = true; return mat;
}
export const ambUniform = () => ({ value: Array.from({ length: 6 }, () => new THREE.Vector3(.5, .55, .6)) });

// ---------------------------------------------------------------- post
const FS = (body, uniforms, defines = {}) => new THREE.ShaderMaterial({ uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;\n' + body });
/** the look of a cheap analogue camera. sig: 0 clean .. 1 nothing but snow */
export const VIDEO = /* glsl */`
  /* a heat camera: what is warm is drawn in pure magenta, which nothing in the valley has, and fire is far redder than any ground. The bright sky is cold */
  vec3 heat(vec3 c){ float L=dot(c,vec3(.30,.59,.11)), h=max(smoothstep(.05,.30,min(c.r,c.b)-c.g),smoothstep(.42,.70,c.r-c.b)); L=L*mix(1.,.10,smoothstep(.50,.80,L)); return vec3(mix(.05+.42*L,.96,h)); }
  float vh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  vec2 videoUv(vec2 uv,float sig,float t){ vec2 q=uv-.5; uv=.5+q*(.86+.28*dot(q,q)); float n=vh(vec2(floor(uv.y*260.),floor(t*30.))), b=floor(uv.y*13.+t*3.); uv.x+=(n-.5)*.012*sig+step(1.-.45*sig*sig,vh(vec2(b,floor(t*13.))))*(vh(vec2(b,floor(t*17.)))-.5)*.30*sig; return uv; }
  vec3 video(vec3 c,vec2 v,float sig,float t){ float L=dot(c,vec3(.30,.59,.11)); c=mix(vec3(L),c,.80-sig*.75); c=clamp((c-.5)*1.10+.505,0.,1.); vec2 k=floor(v*vec2(620.,460.)); float g=vh(k+floor(t*30.)*7.13), l=vh(vec2(floor(v.y*150.),floor(t*30.)));
    c+=(g-.5)*(.045+sig*.30); float a=smoothstep(1.02-sig*.95,1.12-sig*.60,g*.55+l*.45); c=mix(c,vec3(.25+.75*vh(k*.5+t)),a); c=mix(c,vec3(g*.62+.05),smoothstep(.90,1.,sig)); c*=.95+.05*sin(v.y*460.*3.14159); return c*(1.+.05*smoothstep(.06,0.,abs(fract(v.y+t*.21)-.5))); }`;
export class Gfx {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.CustomToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(72, 1, .03, 260); this.camera.rotation.order = 'YXZ'; this.camera.layers.enable(4);
    this.sun = new THREE.DirectionalLight(SUN_COLOR, 1); this.sun.castShadow = true; this.scene.add(this.sun, this.sun.target);
    const sc = this.sun.shadow; sc.mapSize.set(2048, 2048); Object.assign(sc.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 }); sc.bias = -.0006; sc.normalBias = .02; sc.radius = 2;
    this.flash = new THREE.PointLight(0xffb060, 0, 22, 2); this.scene.add(this.flash);
    this.torch = new THREE.SpotLight(0xfff2dc, 0, 45, .42, .55, 1.6); this.scene.add(this.torch, this.torch.target);
    this.exposure = 1; this.fx = { hurt: 0, ads: 0, dead: 0, flash: 0 }; this.scale = 1; this.quality = 2; this.dof = 0;
    // magnified scope picture: a second, narrow view of the scene drawn into a texture just before the main one
    const S = this.scope = { on: false, at: new THREE.Vector3(), cam: new THREE.PerspectiveCamera(7, 1, 1, 5400), rt: new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 4 }), hide: null, set: f => { if (S.cam.fov !== f) { S.cam.fov = f; S.cam.updateProjectionMatrix(); } S.cam.updateMatrixWorld(); } }; S.cam.layers.enable(3); G.tScope.value = S.rt.texture; this.volumetric = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera(); this.buildPost();
  }
  buildPost() {
    const u = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }])), px = () => new THREE.Vector2();
    this.mDown = FS(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 S(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb, vec3(60.)); return first>.5 ? c/(1.+max(c.r,max(c.g,c.b))*.12) : c; }
      void main(){ vec3 c=S(vec2(0))*.125; c+=(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125; c+=(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625; c+=(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125; gl_FragColor=vec4(c,1.); }`, u({ t: null, px: px(), first: 0 }));
    this.mUp = FS(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 a=vec2(i==0?1.:i==1?-1.:0., i==2?1.:i==3?-1.:0.); vec2 b=vec2((i&1)*2-1,(i>>1)*2-1); c+=texture2D(t,vUv+a*px).rgb*2.+texture2D(t,vUv+b*px).rgb; } gl_FragColor=vec4(c/16.*k,1.); }`, u({ t: null, px: px(), k: 1 })); this.mUp.blending = THREE.AdditiveBlending; this.mUp.transparent = true;
    this.mVol = FS(/* glsl */`uniform highp sampler2D tDepth, tSun; uniform mat4 iVP, sunMat; uniform vec2 px, foc; uniform vec2 nf; uniform vec3 uBeam;
      float lz(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
      vec3 vp(vec2 uv){ float z=lz(texture2D(tDepth,uv).r); return vec3((uv*2.-1.)*foc*z,-z); }
      float occ(float d,float j){ if(d<.045||d>.99995) return 1.; vec3 P=vp(vUv); if(-P.z>45.) return 1.; vec3 r=vp(vUv+vec2(px.x,0.))-P,l=P-vp(vUv-vec2(px.x,0.)),u=vp(vUv+vec2(0.,px.y))-P,b=P-vp(vUv-vec2(0.,px.y)); vec3 dx=abs(r.z)<abs(l.z)?r:l, dy=abs(u.z)<abs(b.z)?u:b; vec3 N=normalize(cross(dx,dy)); float R=.55, pr=min(R/(-P.z)/foc.y*.5,.16), s=0.;
       for(int i=0;i<12;i++){ float f=(float(i)+j)/12., a=float(i)*2.4+j*6.283; vec2 o=vec2(cos(a)*foc.y/foc.x,sin(a))*pr*f*f; if(texture2D(tDepth,vUv+o).r<.045) continue; vec3 v=vp(vUv+o)-P; float q=dot(v,v); s+=max(dot(v,N)-.012-.002*-P.z,0.)/(q+.02)*smoothstep(R*R*1.6,0.,q); }
       return mix(clamp(1.-s*.042*R*2.,0.,1.),1.,smoothstep(25.,45.,-P.z)); } uniform vec3 cam, sunDir; uniform float time; uniform sampler2D tNoise;
      void main(){ float d=texture2D(tDepth,vUv).r; vec4 p=iVP*vec4(vUv*2.-1.,d*2.-1.,1.); vec3 wp=p.xyz/p.w, dir=wp-cam; float L=length(dir); dir/=L; L = d<.045 ? .3 : min(L,58.);
       float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(floor(time*60.),64.),vec2(.06711056,.00583715)))); float st=L/float(STEPS), acc=0., tr=1.;
       for(int i=0;i<STEPS;i++){ vec3 q=cam+dir*st*(float(i)+j); if(q.y>16.) break; vec4 s=sunMat*vec4(q,1.); float lit=step(s.z-.0006, texture2D(tSun,s.xy).r);
        float n=texture2D(tNoise, q.xz*.045+vec2(time*.006,q.y*.07)).r; float den=.0060*exp(-max(q.y,0.)*.10)*(.35+1.5*smoothstep(.3,.75,n)); acc+=lit*den*tr; tr*=exp(-den*st); }
       float mu=dot(dir,sunDir), g=.62; float ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.0796; gl_FragColor=vec4(uBeam*acc*st*(ph*4.2+.10),occ(d,j)); }`, { ...u({ px: px(), foc: px(), nf: px(), tDepth: null, iVP: new THREE.Matrix4(), cam: new THREE.Vector3(), time: 0 }), tSun: G.tSunDepth, uBeam: G.uBeam, sunMat: G.uSunMat, sunDir: G.uSunDir, tNoise: G.tNoise }, { STEPS: 22 });
    this.mBlur = FS(/* glsl */`uniform sampler2D t; uniform highp sampler2D tDepth; uniform vec2 px; void main(){ float d0=1./(1.0002-texture2D(tDepth,vUv).r); vec4 c=vec4(0); float w=0.; for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++){ vec2 uv=vUv+vec2(x,y)*px; float d=1./(1.0002-texture2D(tDepth,uv).r); float k=exp(-abs(d-d0)/d0*9.); c+=texture2D(t,uv)*k; w+=k; } gl_FragColor=c/w; }`, u({ t: null, tDepth: null, px: px() }));
    this.mOut = FS(/* glsl */`uniform sampler2D tScene,tBloom,tVol; uniform highp sampler2D tDepth; uniform vec2 px; uniform sampler2D tSky, tNoise; uniform mat4 iVP, VP; uniform vec3 cam; uniform vec2 nf; uniform float body; uniform vec2 mb; uniform float expo,hurt,ads,dead,time,vol,aspect,flash,ssr,lift,dof,look,supp,fade,dirt; uniform vec3 lens, uDay; uniform vec2 fpv; ${VIDEO} ${GRADED}
      float lz(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
      vec3 sky(vec3 n){ vec2 uv=vec2(atan(n.z,n.x)*.15915494+.5, acos(clamp(n.y,-1.,1.))*.31830989/.5625); vec3 c=textureGrad(tSky,vec2(uv.x,min(uv.y,.999)),vec2(0.),vec2(0.)).rgb; float L=dot(c,vec3(.33)); return mix(c*(.72+1.5*L*L), vec3(.36,.41,.47)*.95, exp(-max(n.y,0.)*9.)*.42)*uDay; }
      vec3 mirror(vec3 col, vec2 uv, float wet){ float d=texture2D(tDepth,uv).r; if(d<.045) return col; vec4 p=iVP*vec4(uv*2.-1.,d*2.-1.,1.); vec3 P=p.xyz/p.w, V=normalize(P-cam);
       vec2 r=(texture2D(tNoise,P.xz*.35+time*.013).rg+texture2D(tNoise,P.zx*.61-time*.017).gb-1.); vec3 N=normalize(vec3(r.x*.035,1.,r.y*.035)), R=reflect(V,N); R.y=max(R.y,.01); vec3 h=sky(R); float D=length(P-cam), st=.10+D*.02, t=st*(.4+.6*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))), pt=0.;
       for(int i=0;i<30;i++){ vec4 q=VP*vec4(P+R*t,1.); vec2 s=q.xy/q.w*.5+.5; if(q.w<0.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) break; float sd=texture2D(tDepth,s).r, z=lz(sd); if(sd>.045 && q.w>z+.02 && q.w-z<max(1.2*(t-pt)+.25,.35)){ float a=pt,b=t; for(int k=0;k<5;k++){ float m=(a+b)*.5; q=VP*vec4(P+R*m,1.); if(q.w>lz(texture2D(tDepth,q.xy/q.w*.5+.5).r)) b=m; else a=m; } q=VP*vec4(P+R*b,1.); s=q.xy/q.w*.5+.5; vec2 e=smoothstep(vec2(0.),vec2(.08),s)*smoothstep(vec2(0.),vec2(.08),1.-s); h=mix(h,min(texture2D(tScene,s).rgb,vec3(20.)),e.x*e.y); break; } pt=t; st*=1.16; t+=st; }
       float F=.02+.98*pow(1.-max(dot(-V,N),0.),5.); return col*(1.-F*wet)+h*F*wet; }
      vec3 aces(vec3 v){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(b*v,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 c=vUv-.5; float r2=dot(c*vec2(aspect,1.),c*vec2(aspect,1.)); vec2 uv=fpv.x>.5?videoUv(vUv,fpv.y,time):vUv; if(body>.01) uv=.5+c*(1.-.20*body+.40*body*dot(c,c)); /* the wide lens of a camera worn on the chest */
       float ca=(.0008+hurt*.004)*r2*2.; vec3 col; vec4 m4=texture2D(tScene,uv); vec3 m=m4.rgb; col=vec3(texture2D(tScene,uv-c*ca).r, m.g, texture2D(tScene,uv+c*ca).b);
       vec3 n=(texture2D(tScene,uv+vec2(px.x,0.)).rgb+texture2D(tScene,uv-vec2(px.x,0.)).rgb+texture2D(tScene,uv+vec2(0.,px.y)).rgb+texture2D(tScene,uv-vec2(0.,px.y)).rgb)*.25;
       vec3 sh=(m-n)*.30; float sk=.12+.10*body; col=max(col+clamp(sh*(1.+body),-sk*col-.01,sk*col+.01),0.);
       if(body>.01){ float e=smoothstep(.44,.72,length(c*vec2(1.,.90)))*body, near=texture2D(tDepth,uv).r<.045?0.:1.; vec2 z=(uv-.5)*e*.020, w=mb*near; if(e>.02||dot(w,w)>2e-6){ float j=h(gl_FragCoord.xy*.017+fract(time)); vec3 a=vec3(0.); for(int i=0;i<9;i++){ float f=(float(i)+j)/9.-.5; vec2 q=uv+z*f+w*f; /* the edge smears outward, each colour a little differently */ a.r+=min(texture2D(tScene,q-z*.30).r,30.); a.g+=min(texture2D(tScene,q).g,30.); a.b+=min(texture2D(tScene,q+z*.30).b,30.); } a/=9.; col=mix(col,a,max(smoothstep(.02,.25,e),min(1.,length(w)*260.))); } }
       vec4 vo=texture2D(tVol,uv); if(ssr>.5 && m4.a<.98) col=mirror(col,uv,1.-m4.a);
       if(vol>.5) col*=mix(1., vo.a, 1.-.45*smoothstep(.5,2.2,dot(col,vec3(.3333))));
       float dd=texture2D(tDepth,uv).r, vmz=dd<.045 ? .12/(12.-dd*25.*11.99) : 9.; float edge=max(smoothstep(.14,.55,r2)*.75, smoothstep(.26,.10,vmz))*ads; if(lens.z>0.){ vec2 lq=(uv-lens.xy)*vec2(aspect,1.); edge*=smoothstep(.96,1.03,length(lq)/lens.z); } edge=max(edge,supp*smoothstep(.02,.34,r2)*.95); if(dof>.01) edge=max(edge, step(.01,dof)*smoothstep(dof,dof*4.+1.,lz(dd))); if(edge>.02){ vec3 b=col; float w=1., j=h(gl_FragCoord.xy*.013)*6.283; for(int i=0;i<24;i++){ float a=float(i)*2.4+j; vec2 o=vec2(cos(a)/aspect,sin(a))*sqrt((float(i)+.5)/24.)*.0085*edge; vec3 s=texture2D(tScene,uv+o).rgb; float k=1.+min(dot(s,vec3(.3333)),4.); b+=s*k; w+=k; } col=mix(col,b/w,smoothstep(.02,.25,edge)); }
       col+=vo.rgb*vol*.6; vec3 bl=texture2D(tBloom,uv).rgb; col=mix(col,bl,.030+flash*.02+body*.035); col+=bl*.010;
       col*=expo*(1.+.16*body); col*=1.-smoothstep(.12,1.05,r2)*.42; col*=1.-supp*.72*smoothstep(.03,.55,r2);
       float L=dot(col,vec3(.2126,.7152,.0722)); col=mix(col,vec3(L),clamp(hurt*.55+dead*.85+supp*.45,0.,1.)); col*=1.+lift*2.2*exp(-L*7.); col=max(mix(vec3(L)*(1.+lift*2.2*exp(-L*7.)),col,1.05)-.004,0.);
       col=aces(col*1.0); col=pow(col,vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.36); col*=mix(vec3(1.02,1.,.965),vec3(.975,1.0,1.03),1.-col);
       col=graded(clamp(col,0.,1.),look);
       if(body>.01){ float Y=dot(col,vec3(.2126,.7152,.0722)); vec3 g=mix(vec3(Y),col,.80); g=mix(g*.88,(g-.5)*1.20+.515,smoothstep(.02,.34,Y)); /* thick shadows, but not empty ones */ g+=vec3(-.010,-.001,.014)*(1.-Y); vec2 np=floor(gl_FragCoord.xy*.7)+floor(time*30.)*3.7; float gain=smoothstep(2.2,9.,expo), n=h(np)-.5; g+=(n*(.026+.060*gain)+(vec3(h(np+7.1),h(np+3.3),h(np+5.7))-.5)*.040*gain)*(1.-.75*Y); /* a small sensor: clipped light, thick shadows, noise */
        float e=length(c*vec2(1.,.93)); vec3 k=1.-smoothstep(vec3(.565),vec3(.700),vec3(e-.007,e,e+.009)); col=mix(col,clamp(g,0.,1.)*k,body); }
       if(dirt>.01){ vec2 q=vUv*vec2(aspect,1.); vec4 a=texture2D(tNoise,q*2.3+.13), b=texture2D(tNoise,q*8.1+.41), k=texture2D(tNoise,q*.7+.27); float m=a.r*.50+b.g*.34+k.b*.16, s=smoothstep(.71-.11*dirt,.79-.06*dirt,m+.07*smoothstep(.05,.5,r2))*min(1.,dirt*1.8); vec3 e=look>1.5?vec3(.115,.108,.100):vec3(.170,.155,.130); col=mix(col,e*(.55+.9*b.b)+col*.14,s*.86); }
       col=mix(col,vec3(.32,.012,.008),smoothstep(.12,.62,r2)*hurt*.7); col*=1.-dead*.55; col*=1.-fade;
       if(fpv.x>2.5) col=heat(col); else if(fpv.x>1.5) col=mix(vec3(dot(col,vec3(.3,.59,.11))),col,.25)*vec3(.96,1.,.97); if(fpv.x>.5) col=video(col,vUv,fpv.y,time); col+=(h(uv*917.+fract(time)*31.)-.5)*(.017-.009*min(L,1.)); gl_FragColor=vec4(col,1.); }`, u({ body: 0, mb: px(), look: 0, supp: 0, fade: 0, dirt: 0, fpv: px(), tScene: null, tBloom: null, tVol: null, tDepth: null, px: px(), expo: 1, lift: 0, dof: 0, lens: new THREE.Vector3(), hurt: 0, ads: 0, dead: 0, time: 0, vol: 1, nf: px(), iVP: new THREE.Matrix4(), VP: new THREE.Matrix4(), cam: new THREE.Vector3(), ssr: 0, tSky: null, aspect: 1, flash: 0 })); this.mOut.uniforms.tNoise = G.tNoise; this.mOut.uniforms.uDay = G.uDay;
  }
  setQuality(q) { this.quality = q; this.volumetric = q > 0; this.ssr = q > 0; { const n = [320, 512, 768][q]; this.scope.rt.setSize(n, n); } this.sun.shadow.mapSize.setScalar(q > 1 ? 2048 : 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.maxRatio = [.8, 1, 2][q]; this.resize(); }
  resize() {
    if (this.renderer.xr.isPresenting) return;
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, this.maxRatio || 1.5) * this.scale; this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr)); if (this.rt && this.rt.width === W && this.rt.height === H && this.rtq === this.quality) return; this.rtq = this.quality;
    this.rt?.dispose(); this.rt?.depthTexture?.dispose(); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(W, H, { ...o, depthBuffer: true, samples: this.quality > 0 ? 4 : 0, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    (this.mips || []).forEach(m => m.dispose()); this.mips = []; let a = W, b = H; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.v1?.dispose(); this.v2?.dispose(); this.v1 = new THREE.WebGLRenderTarget(W >> 1, H >> 1, o); this.v2 = new THREE.WebGLRenderTarget(W >> 1, H >> 1, o);
  }
  pass(m, target, clear = true) { const r = this.renderer; this.quad.material = m; r.setRenderTarget(target); r.autoClear = clear; r.render(this.qs, this.qc); r.autoClear = true; }
  /** One-off depth render of the static level from the sun, used for movers' sun visibility and light shafts. */
  bakeSunDepth(level, size, box, leaf) {
    const r = this.renderer, c = new THREE.OrthographicCamera(-52, 52, 52, -52, 1, 170); size = Math.min(size, r.capabilities.maxTextureSize); c.position.copy(G.uSunDir.value).multiplyScalar(85); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    if (box) { const o = box.getCenter(new THREE.Vector3()), b = new THREE.Box3(), p = new THREE.Vector3(); c.position.copy(o).addScaledVector(G.uSunDir.value, 700); c.lookAt(o); c.updateMatrixWorld(); for (let i = 0; i < 8; i++) b.expandByPoint(p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(c.matrixWorldInverse)); Object.assign(c, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(1, -b.max.z - 40), far: -b.min.z + 5 }); c.updateProjectionMatrix(); }
    const t = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const s = new THREE.Scene(), m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }), ml = leaf && new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, map: leaf, alphaTest: .4 }); for (const g of level) { let k; if (g.isInstancedMesh) { k = new THREE.InstancedMesh(g.geometry, g.material.alphaTest ? ml : m, 0); k.count = g.count; k.instanceMatrix = g.instanceMatrix; } else k = new THREE.Mesh(g.isMesh ? g.geometry : g, m); k.frustumCulled = false; s.add(k); }
    const old = r.getRenderTarget(), xr = r.xr.enabled; r.xr.enabled = false; r.setRenderTarget(t); r.clear(); r.render(s, c); r.setRenderTarget(old); r.xr.enabled = xr; return { depth: t.depthTexture, texel: 1 / size, mat: new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse) };
  }
  /** the same yard by moonlight: the baked light is dimmed and cooled, the sun becomes the moon */
  setNight(on) { this.night = on; G.uNight.value = +on; G.uDay.value.set(...(on ? [.062, .088, .140] : [1, 1, 1])); G.uBeam.value.set(...(on ? [.045, .062, .095] : [1, .86, .62])); this.sun.color.copy(SUN_COLOR); if (on) this.sun.color.setRGB(.42, .58, .90); for (const v of [...G.uLP.value, ...G.uLD.value]) v.set(0, 0, 0, 0); }
  setSun(o, off = .03, bias = .0004) { G.tSunDepth.value = o.depth; G.uSunTexel.value = o.texel; G.uSunMat.value.copy(o.mat); G.uSunOff.value.set(off, bias); }
  setDepth(near, far) { const c = this.camera; this.farPlane = far; c.near = this.renderer.xr.isPresenting ? .03 : near; c.far = far; c.updateProjectionMatrix(); }
  scopePass() {
    const r = this.renderer, S = this.scope, xr = r.xr.enabled, tm = r.toneMapping, rt = r.getRenderTarget(), au = r.shadowMap.autoUpdate, vis = S.hide?.map(o => o.visible); S.hide?.forEach(o => { o.visible = false; }); G.uSSR.value = 0;
    r.xr.enabled = false; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = !!S.shadow; r.setRenderTarget(S.rt); r.clear(); r.render(this.scene, S.cam); r.setRenderTarget(rt); r.xr.enabled = xr; r.toneMapping = tm; r.shadowMap.autoUpdate = au; S.hide?.forEach((o, i) => { o.visible = vis[i]; });
  }
  render(dt, t) {
    const r = this.renderer, cam = this.camera; G.uTime.value = t; G.uHQ.value = r.xr.isPresenting || this.quality < 2 ? 0 : 1; r.info.reset(); { const S = this.scope; if (!S.on) S.skip = true; else if (S.half && !S.skip) S.skip = true; else { S.skip = false; this.scopePass(); } } const ssr = this.ssr && !this.ssrOff; G.uSSR.value = ssr && !r.xr.isPresenting ? 1 : 0;
    if (r.xr.isPresenting) { r.toneMappingExposure = (this.look || 0) * 1000 + Math.round((this.lift ?? .2) * 100) + clamp(this.exposure * .95, .01, 60) / 64; r.render(this.scene, cam); return; } // three.js has already bound the headset's own target: binding null here would draw to the page and leave the headset black
    r.setRenderTarget(this.rt); r.render(this.scene, cam);
    const m = this.mips; let src = this.rt.texture, W = this.rt.width, H = this.rt.height;
    m.forEach((q, i) => { const u = this.mDown.uniforms; u.t.value = src; u.px.value.set(1 / W, 1 / H); u.first.value = i === 0 ? 1 : 0; this.pass(this.mDown, q); src = q.texture; W = q.width; H = q.height; });
    for (let i = m.length - 1; i > 0; i--) { const u = this.mUp.uniforms; u.t.value = m[i].texture; u.px.value.set(1 / m[i].width, 1 / m[i].height); u.k.value = 1; this.pass(this.mUp, m[i - 1], false); }
    if (this.volumetric) { const u = this.mVol.uniforms; u.tDepth.value = this.rt.depthTexture; u.iVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); u.cam.value.setFromMatrixPosition(cam.matrixWorld); u.time.value = t; u.px.value.set(1 / this.rt.width, 1 / this.rt.height); const e = cam.projectionMatrixInverse.elements; u.foc.value.set(e[0], e[5]); u.nf.value.set(cam.near, cam.far); this.pass(this.mVol, this.v1); const b = this.mBlur.uniforms; b.t.value = this.v1.texture; b.tDepth.value = this.rt.depthTexture; b.px.value.set(1.3 / this.v1.width, 1.3 / this.v1.height); this.pass(this.mBlur, this.v2); }
    const u = this.mOut.uniforms; u.tScene.value = this.rt.texture; u.tBloom.value = m[0].texture; u.tVol.value = this.v2.texture; u.vol.value = this.volumetric ? 1 : 0; u.tDepth.value = this.rt.depthTexture; u.px.value.set(1 / this.rt.width, 1 / this.rt.height); u.expo.value = this.exposure; u.lift.value = this.lift ?? .2; u.dof.value = this.dof; u.lens.value.set(0, 0, 0); if (this.scope.on) u.lens.value.copy(this.scope.at); u.nf.value.set(cam.near, cam.far); u.ssr.value = ssr ? 1 : 0; u.tSky.value = this.skyTex || null; if (ssr) { u.VP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); u.iVP.value.copy(u.VP.value).invert(); u.cam.value.setFromMatrixPosition(cam.matrixWorld); } u.aspect.value = cam.aspect; u.time.value = t % 100;
    u.body.value = this.fx.body || 0; { /* how far the picture turned while the shutter was open */ const f = this._fw ??= new THREE.Vector3(), g = this._f0 ??= new THREE.Vector3(0, 0, -1), k = .5 * Math.min(2, .0167 / Math.max(dt, .004)); f.copy(g).transformDirection(cam.matrixWorldInverse); const e = cam.projectionMatrix.elements; if (this.fx.body > .01 && f.z < -.5) u.mb.value.set(f.x / -f.z * e[0] * .5 * k, f.y / -f.z * e[5] * .5 * k).clampLength(0, .035); else u.mb.value.set(0, 0); g.set(0, 0, -1).transformDirection(cam.matrixWorld); }
    u.hurt.value = this.fx.hurt; u.ads.value = this.fx.ads; u.dead.value = this.fx.dead; u.look.value = this.look || 0; u.supp.value = this.fx.supp || 0; u.fade.value = this.fx.fade || 0; u.dirt.value = this.fx.dirt || 0; u.flash.value = this.fx.flash; this.pass(this.mOut, null);
  }
}
