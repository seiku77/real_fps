import json,sys,numpy as np,soundfile as sf,torch,difflib
torch.set_num_threads(2)
from style_bert_vits2.nlp import bert_models
from style_bert_vits2.constants import Languages
from style_bert_vits2.tts_model import TTSModel
from pathlib import Path
import pyopenjtalk
q={x[0]:x for x in json.load(open('../video/script.json'))}
for k,x in q.items(): print(k,pyopenjtalk.g2p(x[-1],kana=True))
sys.stdout.flush()
bert_models.load_model(Languages.JP,'bert'); bert_models.load_tokenizer(Languages.JP,'bert')
from faster_whisper import WhisperModel
w=WhisperModel('whisper',device='cpu',compute_type='int8',cpu_threads=2); V='jvnv-M1-jp'
m=TTSModel(model_path=Path(f'm/{V}/jvnv-M1-jp_e158_s14000.safetensors'),config_path=Path(f'm/{V}/config.json'),style_vec_path=Path(f'm/{V}/style_vectors.npy'),device='cpu')
kn=lambda s: pyopenjtalk.g2p(s,kana=True).replace('、','').replace('。','').replace('?','')
for k in sys.argv[1:]:
    best=(0,); 
    for sd in range(2,5):
        torch.manual_seed(sd); sr,a=m.infer(text=q[k][-1],style='Neutral',style_weight=.6,sdp_ratio=.05,noise=.3,noise_w=.5,length=.97,line_split=False); a=a.astype(np.float32)/32768; sf.write('/dev/shm/x.wav',a,sr); h=''.join(x.text for x in w.transcribe('/dev/shm/x.wav',language='ja',beam_size=3)[0]); r=difflib.SequenceMatcher(None,kn(q[k][-1]),kn(h)).ratio(); best=max(best,(r,sd,h,a),key=lambda z:z[0])
    print(k,round(best[0],3),best[1],len(best[3])/sr,best[2],flush=True); sf.write(f'{V}/{k}.wav',best[3],sr)
