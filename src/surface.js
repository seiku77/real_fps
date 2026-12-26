// Surfaces of the factory: scans (Poly Haven, CC0, packed by tools/yard.py) that wear differently in every place.
// Close to the eye, and only on fast machines (uHQ), relief is traced: joints between bricks and stones on the ground have depth and cast small shadows.
import * as THREE from 'three';
import { patchLevel } from './gfx.js';
import { stack, SCAN } from './scan.js';

/** what all walls share. uK: scale of the picture, depth of the relief in metres, strength of the normals */
const PARS = /* glsl */`uniform vec3 uK; vec3 gT, gB, gN0; vec2 gU, gDx, gDy; float gAlong;
  void frame(vec2 u, vec3 vn){ gN0=normalize((vec4(vn,0.)*viewMatrix).xyz); vec3 a=dFdx(vWP), b=dFdy(vWP); vec2 p=dFdx(u), q=dFdy(u); float d=p.x*q.y-q.x*p.y; vec3 t=(a*q.y-b*p.y), s=(b*p.x-a*q.x); float k=abs(d)<1e-12?0.:1./d; gT=t*k; gB=s*k; gU=u; gDx=p; gDy=q; gAlong=dot(vWP.xz,normalize(vec2(-gN0.z,gN0.x)+1e-4)); }
  /** follows the view ray into the relief. gT, gB: metres per unit of the picture */
  float relief(sampler2D h){ if(uHQ<.5) return 0.; vec3 V=cameraPosition-vWP; float l=length(V), f=1.-smoothstep(3.,6.5,l); if(f<.01) return 0.; V/=l; vec3 T=gT/max(dot(gT,gT),1e-8), B=gB/max(dot(gB,gB),1e-8); float z=max(dot(V,gN0),.22); vec2 st=vec2(dot(V,T),dot(V,B))/z*uK.y*f/10.; vec2 u=gU; float y=1., v=0., pv=1., py=1.;
    for(int i=0;i<10;i++){ v=textureGrad(h,u,gDx,gDy).b; if(v>=y) break; pv=v; py=y; y-=.1; u-=st; } float a=v-y, b=py-pv; u+=st*(a/max(a+b,1e-4))*step(y,.99); gU=u;
    vec2 su=vec2(dot(uSunDir,T),dot(uSunDir,B))*uK.y*1.3; float h0=textureGrad(h,u,gDx,gDy).b, s=max(textureGrad(h,u+su*.5,gDx,gDy).b-.25,textureGrad(h,u+su,gDx,gDy).b-.5)-h0; gMs=1.-smoothstep(.0,.28,s)*.8*f; return f; }
  void bend(vec2 n, float k){ vec3 T=normalize(gT+1e-9), B=normalize(gB+1e-9); gNw=normalize(gN0+(T*n.x+B*n.y)*k); }
  /** water runs down from the top and carries dirt; the foot of a wall is splashed and grown over */
  float runs(){ return smoothstep(.50,.78,texture2D(tNoise,vec2(gAlong*.23,vWP.y*.012)).r*.6+texture2D(tNoise,vec2(gAlong*.9,vWP.y*.03+.3)).g*.4)*(1.-gN0.y*gN0.y); }
  void foot(inout vec3 c, float k){ float n=texture2D(tNoise,(vWP.xy+vWP.zy)*.21).g, y=max(vWP.y,0.); c=mix(c,c*vec3(.50,.44,.36),clamp(exp(-y*2.6)*(.35+n),0.,1.)*.85*k); float m=smoothstep(.52,.70,n+texture2D(tNoise,vWP.xz*.09).b*.35-.12)*exp(-y*3.2)*k; c=mix(c,vec3(.060,.070,.030)*(.6+n),m*.38); }
`;
const MACRO = 'float mac = texture2D(tNoise, vWP.xz*.037 + vWP.y*vec2(.031,.043)).r, mac2 = texture2D(tNoise, (vWP.xy+vWP.zy)*.11).g, mac3 = texture2D(tNoise, vec2(gAlong,vWP.y)*.33+.6).b;';
/** two places of one picture, chosen by slow noise, so that its spots do not come back at equal distances */
const TWICE = /* glsl */`void twice(sampler2D c, sampler2D n, sampler2D o, vec2 u, float kn, out vec3 oc, out vec3 on, out vec3 oo){ float k=kn*7., i=floor(k), f=smoothstep(.35,.65,fract(k)); vec2 a=u+sin(vec2(3.1,7.3)*i), b=u+sin(vec2(3.1,7.3)*(i+1.)); if(f>.5){ vec2 t=a; a=b; b=t; f=1.-f; } vec2 x=dFdx(u), y=dFdy(u); oc=textureGrad(c,a,x,y).rgb; on=textureGrad(n,a,x,y).rgb; oo=textureGrad(o,a,x,y).rgb; if(f>.004){ oc=mix(oc,textureGrad(c,b,x,y).rgb,f); on=mix(on,textureGrad(n,b,x,y).rgb,f); oo=mix(oo,textureGrad(o,b,x,y).rgb,f); } }\n`;

const BRICK = { pars: PARS, map: /* glsl */`{ frame(vMapUv*uK.x,vNormal); ${MACRO} relief(normalMap); vec3 c=textureGrad(map,gU,gDx,gDy).rgb, n=textureGrad(normalMap,gU,gDx,gDy).rgb, o=textureGrad(roughnessMap,gU,gDx,gDy).rgb; gAO=o.r; float r=runs(), L=lumi(c);
    c*=mix(.66,1.26,mac)*mix(.86,1.14,mac2); c=mix(c,vec3(L)*vec3(1.05,.98,.92),.30*mac3); c=mix(c,vec3(.36,.34,.31)*(.6+L*2.),smoothstep(.60,.80,mac2*.6+mac3*.45)*.42*(.4+.6*n.b)); /* salt */ c*=mix(vec3(1.),vec3(.42,.40,.39),r*.60); foot(c,1.);
    diffuseColor.rgb=c*vColor.rgb; gRgh=mix(o.g,.82,.3); bend(n.xy*2.-1.,uK.z); }` };

const CONC = { pars: PARS + TWICE + 'uniform sampler2D tC2, tN2, tO2;', map: /* glsl */`{ frame(vMapUv*uK.x,vNormal); ${MACRO} relief(normalMap); vec3 c=textureGrad(map,gU,gDx,gDy).rgb, n=textureGrad(normalMap,gU,gDx,gDy).rgb, o=textureGrad(roughnessMap,gU,gDx,gDy).rgb;
    float d=smoothstep(.40,.66,mac2*.55+mac*.45+(.5-n.b)*.2); if(d>.004){ vec3 c2,n2,o2; twice(tC2,tN2,tO2,vMapUv*uK.x*.66,mac3*.6+mac*.4,c2,n2,o2); c=mix(c,c2,d); n=mix(n,n2,d); o=mix(o,o2,d); }
    gAO=o.r; float r=runs(); c*=mix(.74,1.24,mac)*mix(.88,1.12,mac3); c=mix(c,c*vec3(1.03,.99,.93),mac2*.6); c*=mix(vec3(1.),vec3(.40,.385,.36),r*.72); foot(c,1.);
    diffuseColor.rgb=c*vColor.rgb; gRgh=mix(o.g,.88,.4); bend(n.xy*2.-1.,uK.z); }` };

/** share: how much of the surface has rusted, waves: corrugations per picture */
const METAL = (share, waves) => ({ pars: PARS, map: /* glsl */`{ frame(vMapUv*uK.x,vNormal); ${MACRO} float seed=dot(vColor.rgb,vec3(37.1,91.7,53.3)); vec2 u=gU+sin(vec2(3.1,7.3)*floor(seed*5.)), u2=u*2.63+.37; vec3 n=textureGrad(normalMap,u,gDx,gDy).rgb, o=textureGrad(roughnessMap,u,gDx,gDy).rgb; float fine=textureGrad(roughnessMap,u2,gDx*2.63,gDy*2.63).b;
    vec2 u3=mat2(.93,-.37,.37,.93)*u*.313+.11; float wide=textureGrad(roughnessMap,u3,gDx*.313,gDy*.313).b; float early=o.b*.36+wide*.42+fine*.22; /* three sizes that never line up */ early=clamp((early-.5)*1.75+.5,0.,1.); float side=1.-abs(gN0.y), low=exp(-max(vWP.y,0.)*2.4)*side, r=runs(); float t=${share.toFixed(2)}*mix(.15,2.1,smoothstep(.28,.72,mac*.55+mac2*.45))+low*.16+r*.10; t=clamp(t,0.,.93);
    float m=smoothstep(1.-t-.022,1.-t+.022,early), near=smoothstep(1.-t-.30,1.-t,early); vec3 rc=textureGrad(map,u*1.6,gDx*1.6,gDy*1.6).rgb*mix(.75,1.5,mac3), pc=vColor.rgb; float pl=lumi(pc);
    pc=mix(pc,vec3(pl)*1.25+.02,.10+.28*mac*side); pc*=.66*mix(.80,1.16,mac2)*mix(.94,1.06,fine); /* chalky, sun-bleached */ pc=mix(pc,rc*1.25+pc*.15,near*near*.42*(1.-m)); pc=mix(pc,vec3(.20,.105,.055)*.9,r*smoothstep(.05,.5,t)*.40); pc*=mix(1.,.62,r*.6);
    vec3 c=mix(pc,rc,m); float rim=smoothstep(.5,.0,abs(early-(1.-t))/.020)*.5; c=mix(c,vec3(.14,.13,.12),rim*(1.-m)*.7); foot(c,.8);
    diffuseColor.rgb=c; gAO=mix(1.,o.r,.8); gRgh=mix(mix(.42,.66,mac2*.6+near*.5),clamp(o.g*.4+.58,0.,1.),m); vec2 q=(n.xy*2.-1.)*mix(.22,1.,m); ${waves ? `float w=vMapUv.x*${waves.toFixed(1)}, fd=1.-smoothstep(.25,.6,fwidth(w)); q.x+=cos(w*6.28318)*.85*fd; gAO*=1.-.38*fd*(.5+.5*sin(w*6.28318+3.14159)); ` : ''}bend(q,uK.z); }` });

const WOOD = { pars: PARS, map: /* glsl */`{ frame(vMapUv*uK.x,vNormal); ${MACRO} float seed=floor(dot(vColor.rgb,vec3(91.7,53.3,37.1))*9.); gU+=vec2(sin(seed*3.1),0.); relief(normalMap); vec3 c=textureGrad(map,gU,gDx,gDy).rgb, n=textureGrad(normalMap,gU,gDx,gDy).rgb, o=textureGrad(roughnessMap,gU,gDx,gDy).rgb; float L=lumi(c), g=texture2D(tNoise,gU*vec2(.35,2.7)).r;
    c*=mix(.70,1.24,mac)*mix(.84,1.14,g); c=mix(c,vec3(L)*vec3(1.02,1.,.97),smoothstep(.35,.75,mac2*.6+g*.4)*.62); /* silvered by weather */ c*=mix(vec3(1.),vec3(.40,.36,.33),smoothstep(.55,.78,mac3*.7+g*.35)*.55); foot(c,.6);
    gAO=o.r*mix(.6,1.,smoothstep(.05,.35,n.b)); diffuseColor.rgb=c*vColor.rgb; gRgh=mix(o.g,.80,.5); bend(n.xy*2.-1.,uK.z); }` };

const FABRIC = { pars: PARS, map: /* glsl */`{ frame(vMapUv*uK.x,vNormal); ${MACRO} vec3 c=texture2D(map,gU).rgb, n=texture2D(normalMap,gU).rgb, o=texture2D(roughnessMap,gU).rgb; vec4 cr=texture2D(tNoise,vMapUv*vec2(.23,.11)); c*=mix(.72,1.22,mac)*mix(.80,1.14,mac2)*mix(.82,1.1,cr.g); c=mix(c,vec3(.15,.125,.09),smoothstep(.50,.80,mac3*.55+cr.r*.5)*.55); foot(c,.5);
    gAO=mix(.72,1.,o.r); diffuseColor.rgb=c*vColor.rgb; gRgh=.94; vec2 e=vec2(.004,0.); vec2 w=vec2(cr.r-texture2D(tNoise,vMapUv*vec2(.23,.11)+e).r,cr.r-texture2D(tNoise,vMapUv*vec2(.23,.11)+e.yx).r)*5.; bend((n.xy*2.-1.)+w,uK.z); }` };

// litter, earth, stones, asphalt, slab
const GROUND = { pars: SCAN(true), map: /* glsl */`{ vec3 mk=texture2D(tMask,vec2(vWP.x+36.,vWP.z+36.)/72.).rgb; vec2 w=vWP.xz, wa=mat2(.80,.60,-.60,.80)*w, wb=mat2(.94,-.34,.34,.94)*w; vec4 nz=texture2D(tNoise,w*.021), nz2=texture2D(tNoise,w*.13+.3), nz3=texture2D(tNoise,wa*.047+.6);
    vec3 V=cameraPosition-vWP; float l=length(V); V/=l; gDx=dFdx(w); gDy=dFdy(w); gPv=vec3(V.xz/max(V.y,.28),(1.-smoothstep(5.,10.,l))*uHQ); gKn=texture2D(tNoise,wb*.019+.4).g*.75+nz3.r*.25;
    float a1=smoothstep(.30,.70,mk.r+(nz2.g-.5)*.55), a2=smoothstep(.4,.6,mk.g+(nz2.r-.5)*.25), hd=max(a1,a2); vec3 c=vec3(0.),n=vec3(0.,0.,.5),c1,n1;
    if(hd<.996){ scan(1.,w,.5,.016,c,n); float lt=smoothstep(.40,.60,nz.g*.7+nz3.g*.35); if(lt>.004){ scan(0.,wa,.42,.02,c1,n1); float k=over(lt,n.b,n1.b); c=mix(c,c1,k); n=mix(n,n1,k); } /* broken stones where wheels and rain have washed the earth away, and along the edge of the asphalt */
      float gr=smoothstep(.50,.66,nz3.b*.62+nz.r*.32+smoothstep(.04,.5,mk.r)*.28); if(gr>.004){ scan(2.,wb,.5,.05,c1,n1); float k=over(gr,n.b,n1.b); c=mix(c,c1,k); n=mix(n,n1,k); } }
    float asph=0.; if(a1>.004&&a2<.996){ scan(3.,wb,.40,.012,c1,n1); c1*=.80; float al=lumi(c1); c1*=1.-.45*smoothstep(.16,.42,al); c1=mix(c1,vec3(.135,.120,.100),smoothstep(.46,.80,nz.b*.55+nz3.r*.5)*.45*(1.-n1.b*.5)); /* dust in the hollows */ c1*=mix(.78,1.18,nz3.g); asph=a1<.996?over(a1,n.b,n1.b):1.; c=mix(c,c1,asph); n=mix(n,n1,asph); }
    if(a2>.004){ scan(4.,w,.42,.006,c1,n1); c1*=mix(.75,1.2,nz3.r); float k=a2<.996?over(a2,n.b,n1.b):1.; c=mix(c,c1,k); n=mix(n,n1,k); }
    c*=mix(.74,1.22,nz.r)*mix(.9,1.1,nz2.b); float hgt=n.b; gWet=smoothstep(.25,.75,mk.b+(nz2.b-.5)*.55+(.5-hgt)*.34*hd); float damp=smoothstep(.02,.45,mk.b); c*=mix(1.,.50,damp)*mix(1.,.62,gWet); diffuseColor.rgb=c;
    gAO=mix(mix(.55,1.,smoothstep(.05,.55,hgt)),1.,gWet); float dry=mix(.95,.95-lumi(c)*.5,hd); gRgh=mix(mix(dry,.55,damp*.7),.045,gWet); vec2 q=n.xy*mix(1.15,1.,hd)*(1.-gWet*.985); gNw=normalize(vec3(q.x,1.,-q.y));
    if(uHQ>.5&&l<9.){ vec2 su=uSunDir.xz/uSunDir.y; float k=(1.-hd)*(1.-gWet)*(1.-smoothstep(5.,9.,l)); if(k>.01){ gMs=1.-smoothstep(.10,.55,.5-hgt)*.55*k; } } }` };

/** starts all downloads; the result builds the materials once the mask of the ground is there */
export async function surfaces(A, lite) {
  const N = lite ? 1024 : 2048, L = ['litter', 'dirt', 'gravel', 'asphalt', 'slab'].map(n => '../yard/g_' + n), Y = n => A.set(n, 'yard');
  const [brick, conc, conc2, metal, wood, fabric, gc, gn] = await Promise.all([Y('brick'), Y('conc2'), Y('conc'), Y('metal'), Y('wood'), Y('fabric'), stack(L, '_c', N, { srgb: true, an: lite ? 2 : 8 }), stack(L, '_n', N, { an: lite ? 1 : 4 })]);
  return mask => {
    const v = (...a) => ({ value: new THREE.Vector3(...a) }), mk = (set, look, key, k, uniforms = {}) => patchLevel(new THREE.MeshStandardMaterial({ ...set, roughness: 1, metalness: 0 }), { look, key, uniforms: { uK: k, ...uniforms } });
    return {
      brick: mk(brick, BRICK, 'brick', v(1.43, .012, 1.1)), conc: mk(conc, CONC, 'conc', v(2, .004, .9), { tC2: { value: conc2.map }, tN2: { value: conc2.normalMap }, tO2: { value: conc2.roughnessMap } }), wood: mk(wood, WOOD, 'wood', v(1.2, .006, 1)), fabric: mk(fabric, FABRIC, 'fabric', v(1.7, 0, .8)),
      paint: mk(metal, METAL(.10, 0), 'paint', v(1, 0, .8)), rust: mk(metal, METAL(.58, 0), 'rust', v(1, 0, .9)), corr: mk(metal, METAL(.26, 14), 'corr', v(1, 0, .8)),
      ground: patchLevel(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), { look: GROUND, ground: true, key: 'ground', uniforms: { tMask: { value: mask }, tScC: { value: gc }, tScN: { value: gn } } }),
    };
  };
}
