import {open,save,log,S} from './lib.mjs'; import {readFileSync,writeFileSync} from 'node:fs'; const [,,W='1920',H='1080',D='still',only='']=process.argv; const {b,p}=await open(+W,+H); await p.evaluate(readFileSync(new URL('./scene.js',import.meta.url),'utf8'));
const go=async(n,f,a)=>{ if(only&&!only.split(',').some(k=>n.startsWith(k))) return; save(S+`${D}/${n}.jpg`,await p.evaluate(`(${f})(${JSON.stringify(a??null)})`)); log(n); };
const L=(n,o)=>go(n,'o=>{ look(o); draw(); return shot(.95); }',o);
const info={};
await p.evaluate(()=>{ X.hero(); adapt(); window.heroEv=game.gfx.exposure; });
await L('h_final',{}); info.tri=await p.evaluate(()=>({...game.gfx.renderer.info.render}));
await go('h_wire','()=>{ X.renderWire(); return shot(.95); }'); await go('h_pts','()=>{ X.renderPts(); return shot(.95); }');
await L('h_clay',{dbg:7,clay:1,flat:1,expo:.6,ssr:0}); await L('h_albedo',{dbg:1,expo:1.5,ssr:0}); await L('h_normal',{dbg:2,expo:.42,ssr:0}); await L('h_rough',{dbg:5,expo:.5,ssr:0}); await L('h_depth',{dbg:6,expo:.75,ssr:0});
await L('h_raw',{stage:1,shaft:0,vol:0,ssr:0}); await L('h_ao',{stage:1,shaft:0,ssr:0}); await L('h_shaft',{stage:1,ssr:0}); await L('h_ssr',{stage:1}); await L('h_bloom',{stage:3});
// 兵士の顔
await p.evaluate(()=>{ cam([-.62,1.70,25.75],[-.86,1.62,24.6],34); game.gfx.exposure=heroEv*1.15; }); await go('f_wire','()=>{ X.renderWire(new Set([game.extras[0].root])); return shot(.95); }'); await L('f_final',{});
// れんが
await p.evaluate(()=>{ cam([-9.3,1.5,-2.95],[-10.6,1.3,-4],46); game.gfx.exposure=2.0; }); await L('b_clay',{dbg:7,clay:1,flat:1,hq:0,expo:.6,ssr:0}); await L('b_col',{flat:1,hq:0}); await L('b_nor',{hq:0}); await L('b_rel',{});
// 建屋の中
await p.evaluate(()=>{ cam([-6,1.7,-8],[-22,3.2,-20],72); adapt(); });
await L('i_sun',{dbg:3,clay:1,flat:1,expo:2.2,ssr:0}); await L('i_ind',{dbg:4,clay:1,flat:1,expo:3.4,ssr:0}); await L('i_both',{dbg:7,clay:1,flat:1,expo:2.6,ssr:0}); await L('i_final',{});
await L('i_noao',{stage:3.6,vol:0,shaft:0}); await L('i_ao',{shaft:0});
// 光の筋
await p.evaluate(()=>{ cam([-23.2,1.7,-24.5],[-12.5,4.2,-13.5],66); adapt(); }); await L('g_no',{shaft:0}); await L('g_yes',{}); await L('g_only',{stage:.3});
await L('g_b0',{stage:2}); await L('g_b1',{stage:3});
// ヘッドセットの左右の目: ゲーム本体の VR と同じ設定で直接描く
if(!only||only.includes('v_')){ await p.evaluate(()=>{ const K=game.look; K.near=K.near; while(!K.ready) K.capture(); X.hero(); K.enter?.(); K.near(game.gfx.camera.position); G.uProbe.value=1; });
for(const [n,x] of [['v_l',-.032],['v_r',.032]]) await go(n,`x=>{ const g=game.gfx,r=g.renderer; X.hero(); const c=g.camera; c.fov=62; c.updateProjectionMatrix(); c.translateX(x); c.updateMatrixWorld(); game.sunFollow(); look({}); G.uSSR.value=0; G.uHQ.value=0; G.uProbe.value=1; r.setRenderTarget(null); r.toneMappingExposure=22+heroEv*.95/64; r.render(g.scene,c); return shot(.95); }`,x); }
if(!only) writeFileSync(S+D+'/info.json',JSON.stringify(info)); await b.close();
