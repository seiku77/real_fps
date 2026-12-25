"""Reader for the MakeHuman-derived .pack files (CC0) used to build the soldier mesh."""
import gzip, json, struct
import numpy as np

T = dict(Uint32Array='<u4', Float32Array='<f4', Uint8Array='u1', Int16Array='<i2', Uint16Array='<u2', Int32Array='<i4')

def load(path):
    b = gzip.decompress(open(path, 'rb').read())
    assert b[:4] == b'MHP1'
    n = struct.unpack('<I', b[4:8])[0]
    h = json.loads(b[8:8 + n].decode().rstrip(' \0'))
    base = (8 + n + 3) & ~3
    return h['meta'], {a['name']: np.frombuffer(b, T[a['type']], a['length'], base + a['offset']) for a in h['arrays']}
