// Renderer, lighting model (baked GI + baked/real-time sun), post-processing.
import * as THREE from 'three';
const C = THREE.ShaderChunk;
export const SUN_COLOR = new THREE.Color(4.3, 3.65, 2.55);

// uniforms shared by every patched material
export const G = {
  tNoise: { value: null }, tLmInd: { value: null }, tLmSun: { value: null }, tSunDepth: { value: null }, uSunMat: { value: new THREE.Matrix4() },
  uSunDir: { value: new THREE.Vector3(.672, .558, .487) }, uTime: { value: 0 }, uFog: { value: 1 }, uVMProj: { value: new THREE.Matrix4() }, uIsVM: { value: 1 }, uSunTexel: { value: 1 / 4096 },
};
const PARS = /* glsl */`
varying vec3 vWP; uniform sampler2D tNoise; uniform vec3 uSunDir; uniform float uFog, uTime;
float lumi(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 haze(vec3 c, vec3 wp){
  vec3 d = wp - cameraPosition; float l = length(d); d /= max(l,1e-4);
  float hd = exp(-max(0., mix(cameraPosition.y, wp.y, .5))*.10);
  float f = (1.-exp(-l*.0034*hd))*uFog; float s = max(dot(d,uSunDir),0.);
  return mix(c, vec3(.36,.41,.47)*.62 + vec3(1.,.80,.55)*(pow(s,6.)*.30+pow(s,40.)*.25), f);
}`;
const OPAQUE = `#include <opaque_fragment>\n gl_FragColor.rgb = haze(gl_FragColor.rgb, vWP);`;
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

/** Static level surfaces: lightmapped indirect light + baked soft sun visibility. */
export function patchLevel(mat, { tint = false, ground = false, uniforms = {}, grime = 1 } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, uniforms);
    s.vertexShader = swap(VPARS + 'attribute vec2 uv1_; varying vec2 vLm;\n' + s.vertexShader, [['#include <project_vertex>', WPOS + '\n vLm = uv1_;']]);
    let f = s.fragmentShader;
    f = swap(f, [
      ['#include <common>', '#include <common>\n' + PARS + 'varying vec2 vLm; uniform sampler2D tLmInd, tLmSun; float gAO = 1.; float gSunVis; float gWet = 0.;' + (ground ? 'uniform sampler2D tMask, tC1, tN1, tC2, tN2; vec3 gW;' : '')],
      ['#include <map_fragment>', ground ? /* glsl */`
        vec3 mk = texture2D(tMask, vec2(vWP.x+36., 36.-vWP.z)/72.).rgb; vec2 w0 = vWP.xz;
        vec4 nz = texture2D(tNoise, w0*.021), nz2 = texture2D(tNoise, w0*.13+.3);
        vec2 u0 = w0*.42, u1 = w0*.29, u2 = w0*.25;
        vec3 c0 = mix(texture2D(map,u0).rgb, texture2D(map, w0.yx*.171+.37).rgb, smoothstep(.38,.62,nz.g));
        vec3 c1 = mix(texture2D(tC1,u1).rgb, texture2D(tC1, w0.yx*.113+.61).rgb, smoothstep(.40,.60,nz.r));
        vec3 c2 = texture2D(tC2,u2).rgb;
        float a1 = smoothstep(.35,.65, mk.r + (lumi(c1)*2.4-lumi(c0))*.45 + (nz2.g-.5)*.5), a2 = smoothstep(.4,.6,mk.g+(nz2.r-.5)*.25);
        gW = vec3((1.-a1)*(1.-a2), a1*(1.-a2), a2);
        diffuseColor.rgb = c0*gW.x + c1*gW.y*1.6 + c2*gW.z*.9;
        diffuseColor.rgb *= mix(.72,1.22,nz.r)*mix(.9,1.1,nz2.b);
        gWet = smoothstep(.25,.75, mk.b + (nz2.b-.5)*.55 + (.5-lumi(c1)*2.)*.15*gW.y);
        float damp = smoothstep(.02,.45, mk.b); diffuseColor.rgb *= mix(1.,.50,damp)*mix(1.,.62,gWet);` : /* glsl */`
        vec4 tc = texture2D(map, vMapUv); vec3 orm = texture2D(roughnessMap, vMapUv).rgb; gAO = orm.r;
        diffuseColor.rgb *= tc.rgb;
        float mac = texture2D(tNoise, vWP.xz*.037 + vWP.y*vec2(.031,.043)).r, mac2 = texture2D(tNoise, (vWP.xy+vWP.zy)*.11).g;
        diffuseColor.rgb *= mix(.70,1.28,mac)*mix(.86,1.14,mac2);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.50,.44,.36), clamp(exp(-max(vWP.y,0.)*2.6)*(.35+mac2),0.,1.)*.8*${grime.toFixed(2)});`],
      ['#include <color_fragment>', ground ? '' : tint ? 'diffuseColor.rgb *= mix(vec3(1.), vColor.rgb, orm.b);' : 'diffuseColor.rgb *= vColor.rgb;'],
      ['#include <roughnessmap_fragment>', ground ? `float roughnessFactor = mix(clamp(gW.x*.95 + gW.y*(.95-lumi(c1)*.4) + gW.z*(.86-lumi(c2)*.25),.3,1.), .55, damp*.7); roughnessFactor = mix(roughnessFactor, .045, gWet);` : 'float roughnessFactor = clamp(orm.g*mix(.9,1.1,mac),.05,1.);'],
      ['#include <normal_fragment_maps>', ground ? /* glsl */`{
        vec3 n0 = mix(texture2D(normalMap,u0).xyz, texture2D(normalMap, w0.yx*.171+.37).xyz, smoothstep(.38,.62,nz.g))*2.-1., n1 = mix(texture2D(tN1,u1).xyz, texture2D(tN1,w0.yx*.113+.61).xyz, smoothstep(.40,.60,nz.r))*2.-1., n2 = texture2D(tN2,u2).xyz*2.-1.;
        vec2 n = (n0.xy*1.3*gW.x + n1.xy*gW.y + n2.xy*gW.z)*(1.-gWet*.985);
        normal = normalize((viewMatrix*vec4(normalize(vec3(n.x, 1., -n.y)),0.)).xyz); }` : '#include <normal_fragment_maps>'],
      ['#include <lights_fragment_begin>', 'gSunVis = texture2D(tLmSun, vLm).r; gSunVis = clamp(gSunVis*gSunVis/max(dot(nonPerturbedNormal, (viewMatrix*vec4(uSunDir,0.)).xyz), .07), 0., 1.);\n' + lightsBegin('gSunVis')],
      ['#include <lights_fragment_maps>', /* glsl */`
        vec3 lmI = pow(texture2D(tLmInd, vLm).rgb, vec3(2.2))*4.0;
        vec3 dn = (vec4(normal - nonPerturbedNormal,0.)*viewMatrix).xyz;
        lmI *= clamp(1. + dot(dn, vec3(.40,.85,.30))*.95, .35, 1.9)*gAO;
        irradiance += lmI;
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness)*clamp(lumi(lmI)*1.05,0.,1.15)*mix(1.,gAO,.7);`],
      ['#include <opaque_fragment>', OPAQUE], ['#include <fog_fragment>', '']]);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `lvl${+tint}${+ground}${grime}`; mat.vertexColors = !ground; return mat;
}
/** Moving things: ambient-cube light probes + static sun depth map (+ real-time shadows from other movers). */
export function patchDyn(mat, { amb, view = false, ao = false, grass = false, uniforms = {} }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, { uAmb: amb }, uniforms);
    s.vertexShader = swap(VPARS + (view ? 'uniform mat4 uVMProj; uniform float uIsVM;' : '') + (grass ? 'attribute vec2 aLit; varying vec2 vLit; uniform float uTime;' : '') + '\n' + s.vertexShader, [['#include <project_vertex>', (grass ? `{ vec4 ip = instanceMatrix*vec4(0.,0.,0.,1.); float b = uv.y*uv.y; transformed.xz += b*vec2(sin(uTime*1.7+ip.x*.8+ip.z*.5), cos(uTime*1.3+ip.z*.9))*.05; vLit = aLit; }\n` : '') + WPOS + (view ? `\n if(uIsVM>.5){ gl_Position = uVMProj*mvPosition; gl_Position.z = gl_Position.z*.04 - gl_Position.w*.96; }` : '')]]);
    s.fragmentShader = swap(s.fragmentShader, [
      ['#include <common>', '#include <common>\n' + PARS + (grass ? 'varying vec2 vLit;' : '') + /* glsl */`
        uniform vec3 uAmb[6]; uniform highp sampler2D tSunDepth; uniform mat4 uSunMat; uniform float uSunTexel; float gAO = 1.;
        vec3 ambCube(vec3 n){ vec3 q=n*n; return q.x*(n.x>0.?uAmb[0]:uAmb[1]) + q.y*(n.y>0.?uAmb[2]:uAmb[3]) + q.z*(n.z>0.?uAmb[4]:uAmb[5]); }
        float sunStatic(vec3 wp, vec3 n){ vec4 p = uSunMat*vec4(wp + n*.03 + uSunDir*.04,1.); if(any(greaterThan(abs(p.xyz-.5),vec3(.5)))) return 1.; float s=0.; 
          for(int i=0;i<4;i++){ vec2 o = vec2(i&1, i>>1)*1.6-.8; s += step(p.z-.0004, texture2D(tSunDepth, p.xy+o*uSunTexel).r); } return s*.25; }`],
      ...(ao ? [['#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb; gAO = vColor.a;']] : []),
      ['#include <lights_fragment_begin>', `vec3 wN = normalize((vec4(normal,0.)*viewMatrix).xyz); float sV = ${grass ? 'vLit.x' : 'sunStatic(vWP, normalize((vec4(nonPerturbedNormal,0.)*viewMatrix).xyz))*mix(1.,smoothstep(.0,.45,gAO),.8)'};\n` + lightsBegin('sV')],
      ['#include <lights_fragment_maps>', /* glsl */`
        #ifdef USE_ROUGHNESSMAP
         gAO *= texelRoughness.r;
        #endif
        irradiance += ambCube(${grass ? 'normalize(wN+vec3(0.,1.,0.))' : 'wN'})*gAO${grass ? '*vLit.y' : ''};
        vec3 rf = (vec4(reflect(-geometryViewDir, geometryNormal),0.)*viewMatrix).xyz;
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness)*clamp(lumi(ambCube(rf))*1.35,0.,1.1)*gAO;`],
      ['#include <opaque_fragment>', OPAQUE], ['#include <fog_fragment>', '']]);
  };
  mat.customProgramCacheKey = () => `dyn${+view}${+ao}${+grass}`; if (ao) mat.vertexColors = true; return mat;
}
export const ambUniform = () => ({ value: Array.from({ length: 6 }, () => new THREE.Vector3(.5, .55, .6)) });

// ---------------------------------------------------------------- post
const FS = (body, uniforms, defines = {}) => new THREE.ShaderMaterial({ uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;\n' + body });
export class Gfx {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(72, 1, .03, 260); this.camera.rotation.order = 'YXZ';
    this.sun = new THREE.DirectionalLight(SUN_COLOR, 1); this.sun.castShadow = true; this.scene.add(this.sun, this.sun.target);
    const sc = this.sun.shadow; sc.mapSize.set(2048, 2048); Object.assign(sc.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 }); sc.bias = -.0006; sc.normalBias = .02; sc.radius = 2;
    this.flash = new THREE.PointLight(0xffb060, 0, 22, 2); this.scene.add(this.flash);
    this.torch = new THREE.SpotLight(0xfff2dc, 0, 45, .42, .55, 1.6); this.scene.add(this.torch, this.torch.target);
    this.exposure = 1; this.fx = { hurt: 0, ads: 0, dead: 0, flash: 0 }; this.scale = 1; this.quality = 2; this.volumetric = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera(); this.buildPost();
  }
  buildPost() {
    const u = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }])), px = () => new THREE.Vector2();
    this.mDown = FS(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 S(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb, vec3(60.)); return first>.5 ? c/(1.+max(c.r,max(c.g,c.b))*.12) : c; }
      void main(){ vec3 c=S(vec2(0))*.125; c+=(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125; c+=(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625; c+=(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125; gl_FragColor=vec4(c,1.); }`, u({ t: null, px: px(), first: 0 }));
    this.mUp = FS(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 a=vec2(i==0?1.:i==1?-1.:0., i==2?1.:i==3?-1.:0.); vec2 b=vec2((i&1)*2-1,(i>>1)*2-1); c+=texture2D(t,vUv+a*px).rgb*2.+texture2D(t,vUv+b*px).rgb; } gl_FragColor=vec4(c/16.*k,1.); }`, u({ t: null, px: px(), k: 1 })); this.mUp.blending = THREE.AdditiveBlending; this.mUp.transparent = true;
    this.mVol = FS(/* glsl */`uniform highp sampler2D tDepth, tSun; uniform mat4 iVP, sunMat; uniform vec3 cam, sunDir; uniform float time; uniform sampler2D tNoise;
      void main(){ float d=texture2D(tDepth,vUv).r; vec4 p=iVP*vec4(vUv*2.-1.,d*2.-1.,1.); vec3 wp=p.xyz/p.w, dir=wp-cam; float L=length(dir); dir/=L; L = d<.02 ? .3 : min(L,58.);
       float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(floor(time*60.),64.),vec2(.06711056,.00583715)))); float st=L/float(STEPS), acc=0., tr=1.;
       for(int i=0;i<STEPS;i++){ vec3 q=cam+dir*st*(float(i)+j); if(q.y>16.) break; vec4 s=sunMat*vec4(q,1.); float lit=step(s.z-.0006, texture2D(tSun,s.xy).r);
        float n=texture2D(tNoise, q.xz*.045+vec2(time*.006,q.y*.07)).r; float den=.0060*exp(-max(q.y,0.)*.10)*(.35+1.5*smoothstep(.3,.75,n)); acc+=lit*den*tr; tr*=exp(-den*st); }
       float mu=dot(dir,sunDir), g=.62; float ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.0796; gl_FragColor=vec4(vec3(1.,.86,.62)*acc*st*(ph*4.2+.10),1.); }`, { ...u({ tDepth: null, iVP: new THREE.Matrix4(), cam: new THREE.Vector3(), time: 0 }), tSun: G.tSunDepth, sunMat: G.uSunMat, sunDir: G.uSunDir, tNoise: G.tNoise }, { STEPS: 22 });
    this.mBlur = FS(/* glsl */`uniform sampler2D t; uniform highp sampler2D tDepth; uniform vec2 px; void main(){ float d0=1./(1.0002-texture2D(tDepth,vUv).r); vec3 c=vec3(0); float w=0.; for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++){ vec2 uv=vUv+vec2(x,y)*px; float d=1./(1.0002-texture2D(tDepth,uv).r); float k=exp(-abs(d-d0)/d0*9.); c+=texture2D(t,uv).rgb*k; w+=k; } gl_FragColor=vec4(c/w,1.); }`, u({ t: null, tDepth: null, px: px() }));
    this.mOut = FS(/* glsl */`uniform sampler2D tScene,tBloom,tVol; uniform highp sampler2D tDepth; uniform vec2 px; uniform float expo,hurt,ads,dead,time,vol,near,far,aspect,flash;
      vec3 aces(vec3 v){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(b*v,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 c=vUv-.5; float r2=dot(c*vec2(aspect,1.),c*vec2(aspect,1.)); vec2 uv=vUv;
       float ca=(.0010+hurt*.004)*r2*2.; vec3 col; vec3 m=texture2D(tScene,uv).rgb; col=vec3(texture2D(tScene,uv-c*ca).r, m.g, texture2D(tScene,uv+c*ca).b);
       vec3 n=(texture2D(tScene,uv+vec2(px.x,0.)).rgb+texture2D(tScene,uv-vec2(px.x,0.)).rgb+texture2D(tScene,uv+vec2(0.,px.y)).rgb+texture2D(tScene,uv-vec2(0.,px.y)).rgb)*.25;
       vec3 sh=(m-n)*.35; col=max(col+clamp(sh,-.12*col-.01,.12*col+.01),0.);
       float edge=smoothstep(.10,.42,r2)*ads; if(edge>.01){ vec3 b=vec3(0); float w=0.; for(int i=0;i<12;i++){ float a=float(i)*2.4; vec2 o=vec2(cos(a)/aspect,sin(a))*sqrt(float(i)/12.)*.010*edge; b+=texture2D(tScene,uv+o).rgb; w+=1.; } col=mix(col,b/w,edge); }
       col+=texture2D(tVol,uv).rgb*vol; vec3 bl=texture2D(tBloom,uv).rgb; col=mix(col,bl,.045+flash*.02); col+=bl*.012;
       col*=expo; col*=1.-smoothstep(.10,1.05,r2)*.55;
       float L=dot(col,vec3(.2126,.7152,.0722)); col=mix(col,vec3(L),clamp(hurt*.55+dead*.85,0.,1.)); col=mix(col,vec3(L)*vec3(1.04,1.,.94),.10);
       col=aces(col*1.0); col=pow(col,vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.16); col*=mix(vec3(1.),vec3(.985,1.0,1.02),1.-col);
       col=mix(col,vec3(.32,.012,.008),smoothstep(.12,.62,r2)*hurt*.7); col*=1.-dead*.55;
       col+=(h(uv*917.+fract(time)*31.)-.5)*(.017-.009*L); gl_FragColor=vec4(col,1.); }`, u({ tScene: null, tBloom: null, tVol: null, tDepth: null, px: px(), expo: 1, hurt: 0, ads: 0, dead: 0, time: 0, vol: 1, near: .03, far: 260, aspect: 1, flash: 0 }));
  }
  setQuality(q) { this.quality = q; this.volumetric = q > 0; this.sun.shadow.mapSize.setScalar(q > 1 ? 2048 : 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.maxRatio = [.8, 1, 2][q]; this.resize(); }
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
  bakeSunDepth(level, size) {
    const r = this.renderer, c = new THREE.OrthographicCamera(-52, 52, 52, -52, 1, 170); size = Math.min(size, r.capabilities.maxTextureSize); c.position.copy(G.uSunDir.value).multiplyScalar(85); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    const t = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const s = new THREE.Scene(), m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); for (const g of level) { const k = new THREE.Mesh(g, m); k.frustumCulled = false; s.add(k); }
    r.setRenderTarget(t); r.clear(); r.render(s, c); r.setRenderTarget(null); G.tSunDepth.value = t.depthTexture; G.uSunTexel.value = 1 / size;
    G.uSunMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  render(dt, t) {
    const r = this.renderer, cam = this.camera; G.uTime.value = t; r.info.reset();
    if (r.xr.isPresenting) { r.toneMappingExposure = this.exposure * .92; r.setRenderTarget(null); r.render(this.scene, cam); return; }
    r.setRenderTarget(this.rt); r.render(this.scene, cam);
    const m = this.mips; let src = this.rt.texture, W = this.rt.width, H = this.rt.height;
    m.forEach((q, i) => { const u = this.mDown.uniforms; u.t.value = src; u.px.value.set(1 / W, 1 / H); u.first.value = i === 0 ? 1 : 0; this.pass(this.mDown, q); src = q.texture; W = q.width; H = q.height; });
    for (let i = m.length - 1; i > 0; i--) { const u = this.mUp.uniforms; u.t.value = m[i].texture; u.px.value.set(1 / m[i].width, 1 / m[i].height); u.k.value = 1; this.pass(this.mUp, m[i - 1], false); }
    if (this.volumetric) { const u = this.mVol.uniforms; u.tDepth.value = this.rt.depthTexture; u.iVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); u.cam.value.setFromMatrixPosition(cam.matrixWorld); u.time.value = t; this.pass(this.mVol, this.v1); const b = this.mBlur.uniforms; b.t.value = this.v1.texture; b.tDepth.value = this.rt.depthTexture; b.px.value.set(1.3 / this.v1.width, 1.3 / this.v1.height); this.pass(this.mBlur, this.v2); }
    const u = this.mOut.uniforms; u.tScene.value = this.rt.texture; u.tBloom.value = m[0].texture; u.tVol.value = this.v2.texture; u.vol.value = this.volumetric ? 1 : 0; u.tDepth.value = this.rt.depthTexture; u.px.value.set(1 / this.rt.width, 1 / this.rt.height); u.expo.value = this.exposure; u.aspect.value = cam.aspect; u.time.value = t % 100;
    u.hurt.value = this.fx.hurt; u.ads.value = this.fx.ads; u.dead.value = this.fx.dead; u.flash.value = this.fx.flash; this.pass(this.mOut, null);
  }
}
