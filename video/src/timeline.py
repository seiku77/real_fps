# 文ごとの開始時刻を決める(前後の無音を切ってから並べる)
import json,soundfile as sf,numpy as np,os
H=os.path.dirname(os.path.abspath(__file__)); V=H+'/../tts/jvnv-M1-jp/'
GAP={'op2':1.0,'op3':.7,'s1a':2.4,'s1b':.6,'s1c':.6,'s2a':.9,'s2d':.6,'s3a':.9,'s3b':.7,'s3c':.7,'s4a':.9,'s4b':.7,'s4c':.7,'s4d':.7,'s4e':.7,'s5a':.9,'s5d':.8,'s6a':.9,'s6b':.7,'s6c':.9,'s6d':.8,'s6e':.8,'s6f':.8,'s7a':1.0,'s7b':.7,'s7c':.8,'s8a':1.0,'s8b':.8}
t=0.; o=[]
for q in json.load(open(H+'/script.json')):
    a,sr=sf.read(V+q[0]+'.wav'); nz=np.where(np.abs(a)>.012)[0]; i,j=max(0,nz[0]-int(.03*sr)),min(len(a),nz[-1]+int(.12*sr)); d=(j-i)/sr
    t+=GAP.get(q[0],.45) if o else 1.1; o.append(dict(id=q[0],t=round(t,3),d=round(d,3),text=q[1],i=i,j=j)); t+=d
json.dump(dict(lines=o,end=round(t+4.6,2)),open(H+'/timeline.json','w'),ensure_ascii=False,indent=0)
for l in o: print(l['id'],l['t'],l['d'])
print('end',t+4.6)
