# 声・ゲームの効果音・うすい背景音を1本にする
import json,numpy as np,soundfile as sf,subprocess,os
from scipy.signal import resample_poly,butter,sosfilt,fftconvolve
from math import gcd
S='/tmp/claude-0/s/108157722971/scratchpad/'; R=48000; TL=json.load(open(S+'video/timeline.json')); N=int(TL['end']*R); rng=np.random.default_rng(7)
T={l['id']:l for l in TL['lines']}
# 声
v=np.zeros(N)
for l in TL['lines']:
    a,sr=sf.read(S+f"tts/jvnv-M1-jp/{l['id']}.wav"); a=a[l['i']:l['j']].copy(); n=int(.012*sr); a[:n]*=np.linspace(0,1,n); m=int(.06*sr); a[-m:]*=np.linspace(1,0,m)
    a=resample_poly(a,R//gcd(R,sr),sr//gcd(R,sr)); e=np.abs(a); a*=.105/np.sqrt(np.mean(a[e>.02]**2)); k=int(l['t']*R); v[k:k+len(a)]+=a[:N-k]
v=sosfilt(butter(2,75,'hp',fs=R,output='sos'),v)
# 効果音
subprocess.run(['ffmpeg','-v','error','-y','-i',S+'game/assets/sfx.mp3','-ac','1','-ar',str(R),S+'t/sfx.wav'],check=True); X,_=sf.read(S+'t/sfx.wav'); IX=json.load(open(S+'game/assets/sfx.json')); off=np.argmax(np.abs(X)>=.3)/R-.1
def hall(T60,n=1.3,a=.4):
    t=np.arange(int(n*R))/R; return np.stack([sosfilt(butter(1,2600,fs=R,output='sos'),rng.standard_normal(len(t)))*np.exp(-6.9*t/T60)*a for _ in 'lr'],1)*.03
def scene(name,t0,dur,indoor):
    L=np.zeros((N+R*4,2)); f=S+f'clip/{name}.json'
    if not os.path.exists(f): print('なし',name); return L[:N]
    for t,nm,g,rate,d,pan,ref,dl in json.load(open(f)):
        if t>dur: continue
        if nm.endswith('*'):
            k=nm[:-1]; c=[q for q in IX if q[:len(k)]==k and q[len(k):].isdigit()]
            if not c: continue
            nm=c[rng.integers(len(c))]
        if nm not in IX: continue
        s,ln=IX[nm]; a=X[max(0,int((s+off)*R)):int((s+off+ln)*R)]; r=max(.3,rate or 1)*(1+rng.uniform(-.05,.05)); a=np.interp(np.arange(0,len(a)-1,r),np.arange(len(a)),a); d=d or 0; ref=ref or 3
        att=1 if not d else ref/(ref+1.05*max(0,d-ref)); a=a*(g if g is not None else 1)*att
        if d>10: a=sosfilt(butter(1,max(600,19000*np.exp(-d/95)),fs=R,output='sos'),a)
        p=np.clip(pan or 0,-1,1)*.7; k=int((t0+t+(dl or 0)+d/343)*R); th=(p+1)*np.pi/4; L[k:k+len(a),0]+=a*np.cos(th)*1.2; L[k:k+len(a),1]+=a*np.sin(th)*1.2
    a0=int(t0*R); a1=min(len(L),int((t0+dur+3)*R)); seg=L[a0:a1]; h=hall(1.5 if indoor else .8,1.6); wet=np.stack([fftconvolve(seg[:,c],h[:,c])[:len(seg)] for c in (0,1)],1); L[a0:a1]+=wet*(1.0 if indoor else .45)
    s,ln=IX['amb']; am=X[int((s+off)*R):int((s+off+ln)*R)]; am=np.tile(am,int(dur/ln)+2)[:int(dur*R)]*(.12 if indoor else .32); L[a0:a0+len(am)]+=am[:,None][:len(L)-a0]
    t=np.arange(len(L))/R; return (L*(np.clip((t-t0)/.3,0,1)*np.clip((t0+dur+.8-t)/.8,0,1))[:,None])[:N]
z1=T['s8b']['t']-.35; fx=scene('yard',0,7.4,0)+scene('hall',z1,TL['end']-z1-.8,1)
fx=np.tanh(fx*.8)*.55
# 背景音: ゆっくり動く和音
t=np.arange(N)/R; pad=np.zeros((N,2)); CH=[(110,164.81,220,277.18),(98,146.83,220,293.66),(92.5,138.59,220,277.18),(98,146.83,196,246.94)]; D=9.2
for i in range(int(TL['end']/D)+2):
    c=i*D; a,b=int(max(0,(c-2.5)*R)),int(min(N,(c+D+2.5)*R))
    if a>=N: break
    u=t[a:b]-c; e=np.clip((u+2.5)/5,0,1); e=np.sin(e*np.pi/2)**2*np.sin(np.clip((D+2.5-u)/5,0,1)*np.pi/2)**2
    for j,f in enumerate(CH[i%4]):
        for q,(dt,ph) in enumerate(((-.18,0),(.21,1.7))):
            w=sum(np.sin(2*np.pi*(f*h+dt*h)*t[a:b]+ph*h)/h**2.2 for h in (1,2,3,4)); g=e*(.9 if j==0 else .6)*(1+.25*np.sin(2*np.pi*t[a:b]/(7+j)+ph)); pad[a:b,q]+=w*g*.7; pad[a:b,1-q]+=w*g*.3
pad*=.017*(np.clip((t-7)/4,0,1)*np.clip((TL['end']-.3-t)/3,0,1))[:,None]
# 声の間は他を下げる
env=np.abs(v); k=int(.02*R); env=np.convolve(env[::48],np.ones(200)/200,'same'); duck=np.interp(np.arange(N),np.arange(len(env))*48,np.clip(env/.03,0,1))
fx*=(1-.62*duck)[:,None]; pad*=(1-.45*duck)[:,None]
sf.write(S+'video/voice.wav',v,R); mix=v[:,None]+fx+pad; print('peaks',np.abs(v).max(),np.abs(fx).max(),np.abs(pad).max()); rms=lambda a:20*np.log10(np.sqrt(np.mean(a**2))+1e-9); m=(t>30)&(t<200); print('rms voice',rms(v[m]),'pad',rms(pad[m])); sf.write(S+'video/mix_raw.wav',mix,R,subtype='FLOAT')
e=subprocess.run(['ffmpeg','-hide_banner','-i',S+'video/mix_raw.wav','-af','ebur128','-f','null','-'],capture_output=True,text=True).stderr; I=float([l for l in e.splitlines() if 'I:' in l and 'LUFS' in l][-1].split()[1]); print('I',I)
subprocess.run(['ffmpeg','-v','error','-y','-i',S+'video/mix_raw.wav','-af',f'volume={-16-I}dB,alimiter=limit=.8:attack=3:release=60:level=0','-ar',str(R),S+'video/mix.wav'],check=True)
