// 動く説明カット。 node clips.mjs 名前 幅 高さ 出力 開始 終了 間隔
import {open,log,S} from './lib.mjs'; import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'; const [,,N,W,H,D,a,e,k='1']=process.argv; const {b,p}=await open(+W,+H); await p.evaluate(readFileSync(new URL('./scene.js',import.meta.url),'utf8')); mkdirSync(S+D,{recursive:true}); if(N==='bone') mkdirSync(S+D+'w',{recursive:true});
await p.evaluate(readFileSync(new URL('./clips.js',import.meta.url),'utf8')); const img='data:image/jpeg;base64,'+readFileSync(S+'still/h_final.jpg').toString('base64');
const n=await p.evaluate(([N,img])=>CL[N].init(img),[N,img]); const meta=[]; const put=(f,u)=>writeFileSync(f,Buffer.from(u.split(',')[1],'base64'));
for(let i=0;i<Math.min(+e,n||1e9);i++){ const cap=i>=+a&&(i-a)%k===0; const r=await p.evaluate(([N,i,cap])=>CL[N].frame(i,cap),[N,i,cap]); if(!cap) continue; const f=String(i).padStart(4,'0')+'.jpg'; put(`${S}${D}/${f}`,r.u); if(r.w) put(`${S}${D}w/${f}`,r.w); meta[i]=r.m; if(i%30===0) log(i); }
writeFileSync(S+D+'.json',JSON.stringify(meta)); await b.close();
