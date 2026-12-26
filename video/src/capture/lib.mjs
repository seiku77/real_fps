import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright'); import { writeFileSync, mkdirSync } from 'node:fs';
export const S='/tmp/claude-0/s/108157722971/scratchpad/'; const T0=Date.now(); export const log=(...a)=>console.log(((Date.now()-T0)/1000).toFixed(1),...a);
export async function open(w=1920,h=1080){
  const b = await chromium.launch({ args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport:{width:w,height:h} })).newPage(); p.on('pageerror',e=>log('ERR',e.message)); p.on('console',m=>['error','log'].includes(m.type())&&log('C',m.text().slice(0,1500)));
  await p.addInitScript(()=>{ localStorage.setItem('real_fps',JSON.stringify({quality:'high'})); let s=12345; Math.random=()=>{ s=s+0x6D2B79F5|0; let t=Math.imul(s^s>>>15,1|s); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; });
  await p.goto('http://localhost:8080/'); await p.waitForFunction('window.game?.gfx',null,{timeout:200000}); await p.evaluate(()=>{ window._sal=game.gfx.renderer.setAnimationLoop.bind(game.gfx.renderer); game.gfx.renderer.setAnimationLoop=()=>{}; game.perfTick=()=>{}; });
  await p.waitForFunction('window.game?.state==="menu"',null,{timeout:300000});
  await p.evaluate(async()=>{ _sal(null); game.tick=()=>{}; window.THREE=await import('three'); const m=await import('./src/gfx.js'); window.G=m.G; const g=game.gfx; window.V=(x,y,z)=>new THREE.Vector3(x,y,z);
    /** o: mode(dbg) clay flat hq stage shaft vol ssr expo sky */
    window.look=(o={})=>{ G.uDbg.value=o.dbg||0; G.uClay.value=o.clay||0; G.uFlat.value=o.flat||0; game.level.sky.visible=o.sky??!o.dbg; g.scene.background=o.sky===false||o.dbg?new THREE.Color(o.bg??0x0c0e0d).multiplyScalar(1):null; g.ssrOff=o.ssr===0; g.tweak=u=>{ u.stage.value=o.stage??(o.dbg?2:4); u.shaft.value=o.shaft??1; if(o.vol===0||o.dbg) u.vol.value=0; if(o.expo) u.expo.value=o.expo/.62; }; g.lookO=o; };
    window.draw=(t=2)=>{ const o=g.lookO||{}; const r=g.renderer; const old=g.quality; if(o.hq===0) g.quality=1; g.render(1/30,t); g.quality=old; };
    window.shot=(q=.95)=>document.querySelector('#view').toDataURL('image/jpeg',q);
    window.cam=(p,l,f)=>{ const c=g.camera; c.position.set(...p); c.lookAt(...l); c.fov=f; c.updateProjectionMatrix(); c.updateMatrixWorld(); game.sunFollow(); game.level.cull(c.position,false); };
    window.adapt=()=>{ for(let i=0;i<12;i++) game.adapt(.1,true); };
  }); log('ready'); return {b,p};
}
export const save=(f,u)=>{ writeFileSync(f,Buffer.from(u.split(',')[1],'base64')); };
