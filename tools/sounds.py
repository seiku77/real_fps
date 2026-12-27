"""Synthesises every sound effect from scratch into one sprite. usage: sounds.py <assets>"""
import sys, json, subprocess, tempfile, os
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100; OUT = sys.argv[1]; R = np.random.default_rng(2)
n = lambda s: int(s * SR); T = lambda s: np.arange(n(s)) / SR; N = lambda s: R.standard_normal(n(s))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo / (SR / 2), min(hi, SR * .49) / (SR / 2)], 'band', output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f / (SR / 2), output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f / (SR / 2), 'high', output='sos'), x)
def ex(s, tau, a=0): t = T(s); return np.exp(-t / tau) * (1 if not a else 1 - np.exp(-t / a))
def put(b, x, at, g=1): i = n(at); m = min(len(x), len(b) - i); b[i:i + m] += x[:m] * g; return b
def nrm(x, p=.95): return x / (np.abs(x).max() + 1e-9) * p
def sat(x, d): return np.tanh(x * d) / np.tanh(d)
def ir(sec, taus, refl=(), seed=0):
    r = np.random.default_rng(seed); t = np.arange(n(sec)) / SR; y = np.zeros(len(t))
    for (lo, hi, tau, g) in taus: y += bp(r.standard_normal(len(t)), lo, hi) * np.exp(-t / tau) * g
    y *= 1 - np.exp(-t / .012)
    for d, g, f in refl: k = lp(r.standard_normal(n(.03)) * np.exp(-np.arange(n(.03)) / SR / .006), f); put(y, k, d, g)
    return y
YARD = ir(2.6, [(60, 400, .62, .5), (400, 1800, .42, .32), (1800, 6000, .20, .12)], [(.041, 2.2, 3800), (.077, 1.8, 3000), (.128, 1.5, 2400), (.205, 1.1, 1800), (.33, .8, 1300), (.52, .5, 900)], 1)
def gun(crackf, body, boom, dur, seed, tail=.5, mech=.25):
    global R; R = np.random.default_rng(seed); x = np.zeros(n(dur)); t = T(dur)
    put(x, hp(N(.004), 1500) * ex(.004, .0009), 0, 2.6)                                  # crack
    fr = lambda tau, s: (1 - np.arange(n(s)) / SR / tau) * np.exp(-np.arange(n(s)) / SR / tau)
    put(x, lp(fr(.0011, .02), 9000), .0004, 3.2); put(x, bp(N(.16), 700, crackf) * ex(.16, .020), .0006, 2.4); put(x, bp(N(.3), 160, 900) * ex(.3, .042), .001, 2.7 * body)
    f = 118 * np.exp(-t / .05) + 46; put(x, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .085), .0008, 1.5 * boom); put(x, lp(N(.5), 130) * ex(.5, .13), .002, 6 * boom)
    x = sat(x, 1.5); w = fftconvolve(x[:n(.25)], YARD)[:len(x)]; x = x + nrm(w, 1) * tail * np.minimum(1, t / .02)
    for k, (d, q) in enumerate(((.030, 2600), (.052, 3900), (.071, 2100))): put(x, bp(N(.03), q * .7, q * 1.5) * ex(.03, .004), d, mech)
    return nrm(sat(x, 1.25))
def far(x, cut): y = lp(x, cut, 2); y = np.concatenate([np.zeros(n(.004)), y])[:len(x)]; w = fftconvolve(y[:n(.3)], YARD)[:len(x)]; return nrm(y * .55 + nrm(w, 1) * .75)
def ring(fs, taus, dur, a=.0004, g=None): t = T(dur); return sum((g[i] if g else 1 / (i + 1)) * np.sin(2 * np.pi * f * t + i) * np.exp(-t / q) for i, (f, q) in enumerate(zip(fs, taus))) * (1 - np.exp(-t / a))
def click(f, q=.004, dur=.05, body=0): x = bp(N(dur), f * .6, min(f * 1.7, 18000)) * ex(dur, q); return x + ring([f * .9, f * 1.7], [q * 3, q * 2], dur) * .35 + (lp(N(dur), 300) * ex(dur, .012) * body if body else 0)
def seq(dur, ev): b = np.zeros(n(dur)); [put(b, x, at, g) for at, x, g in ev]; return b
S = {}
for i in range(3): S[f'rifle{i}'] = (gun(5200 + 500 * i, 1, 1, 1.5, 10 + i), .95)
for i in range(2): S[f'pistol{i}'] = (gun(6800 + 400 * i, .75, .55, 1.1, 20 + i, .42), .85)
for i in range(3): S[f'far{i}'] = (far(gun(4200, 1.1, 1.1, 1.9, 30 + i, .7, 0), 1500 + 300 * i), .8)
R = np.random.default_rng(5); t = T(3.4); x = np.zeros(n(3.4)); put(x, hp(N(.01), 800) * ex(.01, .002), 0, 3); put(x, lp(N(2.0), 900) * ex(2.0, .10), .0, 9); put(x, lp(N(3), 110) * ex(3, .42), .0, 16); put(x, np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t / .12) + 27) / SR) * np.exp(-t / .38), 0, 2.4); x = sat(x, 1.6); w = fftconvolve(x[:n(.6)], np.pad(YARD, (0, n(1.5))))[:len(x)]; x = x + nrm(w, 1) * .8
for i in range(46): put(x, bp(N(.05), 900, 5000) * ex(.05, .008), .35 + R.exponential(.5), .05 * R.uniform(.3, 1.4))
S['boom'] = (nrm(sat(x, 1.3)), 1)
S['crackby0'] = (nrm(seq(.35, [(0, hp(N(.006), 2500) * ex(.006, .0011), 3), (.001, bp(N(.3), 1200, 7000) * ex(.3, .035), .8)])), .8)
def whiz(f0, f1, dur): t = T(dur); f = f1 + (f0 - f1) / (1 + np.exp((t - dur * .4) * 60)); return nrm(bp(N(dur), 1500, 7000) * np.exp(-((t - dur * .4) / (dur * .16)) ** 2) + .5 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-((t - dur * .42) / (dur * .15)) ** 2) * .5)
S['whiz0'], S['whiz1'] = (whiz(4200, 1500, .30), .6), (whiz(3300, 1300, .36), .6)
for i in range(3): f = R.uniform(1400, 2600); t = T(.9); S[f'rico{i}'] = (nrm(np.sin(2 * np.pi * np.cumsum(f * (1 + .7 * np.exp(-t / .22)) * (1 + .03 * np.sin(2 * np.pi * R.uniform(18, 34) * t))) / SR) * np.exp(-t / .24) * (1 - np.exp(-t / .002)) + seq(.9, [(0, click(3400, .006), 1.4)])), .5)
for i in range(3): S[f'stone{i}'] = (nrm(seq(.5, [(0, hp(N(.02), 1800) * ex(.02, .003), 2), (0, bp(N(.2), 350, 2600) * ex(.2, .022), 2)] + [(.03 + R.exponential(.09), bp(N(.02), 2000, 7000) * ex(.02, .003), R.uniform(.1, .4)) for _ in range(9)])), .75)
for i in range(3): b = R.uniform(420, 760); S[f'metal{i}'] = (nrm(seq(1.0, [(0, click(3800, .003), 2), (0, ring([b, b * 2.32, b * 3.9, b * 5.6, b * 7.7], [.16, .20, .12, .08, .05], .9, g=[.9, 1, .8, .5, .4]), .8), (0, bp(N(.1), 200, 1500) * ex(.1, .014), 1.2)])), .7)
for i in range(2): S[f'wood{i}'] = (nrm(seq(.35, [(0, bp(N(.1), 250, 1700) * ex(.1, .013), 3), (0, ring([210 + 60 * i, 540, 930], [.03, .02, .012], .3), 1), (.004, hp(N(.06), 2500) * ex(.06, .009), .7)])), .75)
for i in range(2): S[f'dirt{i}'] = (nrm(seq(.5, [(0, lp(N(.2), 700) * ex(.2, .026), 5), (.005, bp(N(.35), 1500, 7000) * ex(.35, .06, .01), .45)])), .7)
for i in range(2): S[f'flesh{i}'] = (nrm(seq(.3, [(0, lp(N(.15), 420) * ex(.15, .024), 6), (.002, bp(N(.12), 700, 2600) * ex(.12, .015), 1.1), (.015, bp(N(.1), 400, 1200) * ex(.1, .02, .004), .8)])), .8)
S['steel'] = (nrm(seq(1.8, [(0, click(3000, .003), 2), (0, ring([842, 1377, 2263, 3125, 4190], [.55, .42, .30, .18, .11], 1.7, g=[1, .9, .7, .4, .3]), 1)])), .8)
for i in range(3): S[f'shell{i}'] = (nrm(seq(.7, [(a, ring([f, f * 1.51, f * 2.27], [.030, .022, .014], .15), g) for a, f, g in ((0, 4900 + 500 * i, 1), (.11 + .02 * i, 5300, .6), (.19 + .03 * i, 5000 + 300 * i, .35), (.245 + .03 * i, 5400, .2))])), .5)
def step(kind):
    if kind == 'grit': return nrm(seq(.32, [(0, lp(N(.1), 260) * ex(.1, .018, .002), 5)] + [(R.uniform(0, .13), bp(N(.015), 1800, 7000) * ex(.015, .003), R.uniform(.1, .5)) for _ in range(26)] + [(.09, bp(N(.12), 900, 4500) * ex(.12, .03, .01), .35)]))
    if kind == 'soft': return nrm(seq(.32, [(0, lp(N(.12), 200) * ex(.12, .025, .003), 6), (.01, bp(N(.25), 700, 3600) * ex(.25, .045, .012), .7), (.10, bp(N(.18), 900, 4200) * ex(.18, .04, .015), .4)]))
    return nrm(seq(.5, [(0, lp(N(.1), 300) * ex(.1, .02, .001), 4), (0, ring([165, 310, 522, 890], [.10, .08, .06, .04], .45, g=[1, .8, .5, .3]), .7), (.0, bp(N(.05), 1500, 5000) * ex(.05, .006), .5), (.08, bp(N(.1), 1000, 4000) * ex(.1, .02, .006), .25)]))
for k in ('grit', 'soft', 'metalstep'):
    for i in range(4): S[f'{k}{i}'] = (step(k), .55)
S['dry'] = (nrm(seq(.12, [(0, click(2600, .003), 1), (.004, click(1500, .005), .5)])), .5)
S['magout'] = (nrm(seq(.55, [(0, click(2300, .004), .8), (.05, bp(N(.18), 1500, 5000) * ex(.18, .06, .03), .35), (.15, click(1200, .007, .08, 3), .8)])), .6)
S['magin'] = (nrm(seq(.5, [(0, bp(N(.12), 1300, 4500) * ex(.12, .04, .02), .35), (.11, click(1500, .006, .1, 5), 1.2), (.125, click(3100, .004), .8)])), .75)
S['bolt'] = (nrm(seq(.6, [(0, click(1900, .005), .7), (.02, bp(N(.14), 1800, 6500) * ex(.14, .06, .03), .35), (.17, click(1300, .006, .1, 3), .8), (.26, click(2100, .006, .1, 5), 1.3), (.27, ring([1850, 3120], [.03, .02], .2), .3)])), .75)
S['boltrel'] = (nrm(seq(.3, [(0, click(2900, .003), .5), (.035, click(1800, .006, .1, 5), 1.3), (.04, ring([1850, 3120], [.03, .02], .2), .3)])), .75)
S['slide'] = (nrm(seq(.4, [(0, click(2400, .005), .8), (.02, bp(N(.08), 2200, 7000) * ex(.08, .03, .01), .3), (.13, click(2700, .005, .08, 3), 1.2)])), .7)
S['sel'] = (nrm(click(3400, .003)), .35); S['pin'] = (nrm(seq(.6, [(0, click(4200, .004), .8), (.05, ring([5200, 7400], [.05, .03], .3), .5), (.33, click(2300, .006), .7), (.34, ring([3900, 6100], [.06, .03], .25), .4)])), .5)
S['cloth0'] = (nrm(bp(N(.35), 700, 5200) * ex(.35, .09, .05) * (1 + .5 * lp(N(.35), 30) * 20)), .25); S['cloth1'] = (nrm(bp(N(.28), 500, 4200) * ex(.28, .07, .04)), .25); S['throw'] = (nrm(bp(N(.3), 500, 3500) * np.exp(-((T(.3) - .12) / .05) ** 2)), .35)
t = T(1.0); S['heart'] = (nrm(seq(1.0, [(0, np.sin(2 * np.pi * 52 * T(.2)) * ex(.2, .05, .01), 1), (.27, np.sin(2 * np.pi * 44 * T(.2)) * ex(.2, .06, .012), .75)])), .6)
def vox(f0s, dur, forms, br, seed):  # formant grunt
    r = np.random.default_rng(seed); t = T(dur); f = np.interp(t, np.linspace(0, dur, len(f0s)), f0s) * (1 + .02 * lp(r.standard_normal(len(t)), 25) * 30); ph = np.cumsum(f) / SR; src = (2 * (ph % 1) - 1); src = lp(src, 2600) + r.standard_normal(len(t)) * br; return nrm(sum(bp(src, c * .86, c * 1.16) * g for c, g in forms) * np.minimum(1, t / .015) * np.exp(-np.clip(t - dur * .35, 0, None) / (dur * .22)))
S['hurt0'] = (vox([150, 172, 120], .34, [(620, 1), (1150, .6), (2500, .25)], .25, 1), .6); S['hurt1'] = (vox([128, 158, 104], .40, [(560, 1), (980, .6), (2400, .22)], .3, 2), .6)
S['die0'] = (vox([165, 190, 130, 85], .85, [(640, 1), (1080, .6), (2450, .25)], .3, 3), .65); S['die1'] = (vox([130, 145, 100, 70], 1.0, [(540, 1), (900, .55), (2300, .2)], .4, 4), .65)
def radio(seed, k):  # squelch + unintelligible radio chatter
    r = np.random.default_rng(seed); ev = [(0, bp(r.standard_normal(n(.05)), 800, 3000), 1)]; at = .07
    for _ in range(k): d = r.uniform(.09, .2); f0 = r.uniform(105, 150); F = [(r.uniform(320, 750), 1), (r.uniform(950, 2100), .7), (2500, .3)]; ev.append((at, vox([f0, f0 * r.uniform(.9, 1.2), f0 * .9], d, F, .15, int(r.integers(1e6))), .8)); at += d * r.uniform(.75, 1.25)
    ev.append((at + .05, bp(r.standard_normal(n(.09)), 900, 3200) * np.exp(-np.arange(n(.09)) / SR / .04), 1.2)); x = seq(at + .2, ev); return nrm(sat(bp(x + .03 * r.standard_normal(len(x)), 420, 2900, 3), 2.5))
for i in range(5): S[f'radio{i}'] = (radio(50 + i, 5 + i % 3 * 2), .4)
S['hit'] = (nrm(seq(.09, [(0, bp(N(.06), 1500, 5000) * ex(.06, .008), 1), (0, np.sin(2 * np.pi * 1750 * T(.06)) * ex(.06, .012), .6)])), .35); S['kill'] = (nrm(seq(.2, [(0, np.sin(2 * np.pi * 1250 * T(.15)) * ex(.15, .03), 1), (.045, np.sin(2 * np.pi * 830 * T(.15)) * ex(.15, .045), 1)])), .35)
for i in range(3): R = np.random.default_rng(70 + i); t = T(.7); x = np.zeros(n(.7)); put(x, bp(N(.09), 900, 3600 + 300 * i) * ex(.09, .010), 0, 2.2); put(x, lp(N(.25), 620) * ex(.25, .034), .0004, 5); put(x, np.sin(2 * np.pi * np.cumsum(90 * np.exp(-t / .04) + 52) / SR) * np.exp(-t / .045), 0, .9); [put(x, bp(N(.03), q * .7, q * 1.5) * ex(.03, .004), d, .55) for d, q in ((.030, 2600), (.052, 3900), (.071, 2100))]; w = fftconvolve(x[:n(.12)], YARD)[:len(x)]; S[f'supp{i}'] = (nrm(sat(x + nrm(w, 1) * .10, 1.2)), .8)
for i in range(2): R = np.random.default_rng(80 + i); t = T(.5); x = np.zeros(n(.5)); put(x, bp(N(.07), 1300, 5200) * ex(.07, .007), 0, 2.2); put(x, lp(N(.2), 800) * ex(.2, .022), .0004, 4); [put(x, bp(N(.03), q * .7, q * 1.5) * ex(.03, .004), d, .7) for d, q in ((.024, 3100), (.047, 4200))]; w = fftconvolve(x[:n(.1)], YARD)[:len(x)]; S[f'suppp{i}'] = (nrm(sat(x + nrm(w, 1) * .08, 1.2)), .75)
S['beep'] = (nrm(np.sin(2 * np.pi * 1000 * T(.13)) * ex(.13, .08, .003)), .3)
# ---- Second World War weapons
def shot(f, body, boom, dur, seed, tail, mech, parts=(), g=.95): x = gun(f, body, boom, dur, seed, tail, 0); [put(x, bp(N(.03), q * .7, q * 1.5) * ex(.03, .004), d, mech * a) for d, q, a in parts]; return nrm(x), g
for i in range(2): S[f'garand{i}'] = shot(4500 + 400 * i, 1.35, 1.5, 1.8, 110 + i, .62, .22, ((.034, 1900, 1), (.071, 2700, 1.2), (.105, 1500, .9)), 1)
for i in range(2): S[f'kar{i}'] = shot(4200 + 400 * i, 1.45, 1.7, 2.0, 120 + i, .70, 0, (), 1)
for i in range(3): S[f'tommy{i}'] = shot(3300 + 350 * i, 1.15, .95, .9, 130 + i, .34, .32, ((.004, 1300, 1.1), (.040, 1700, 1), (.074, 1150, 1.2)), .88)
for i in range(3): S[f'mp40{i}'] = shot(4700 + 400 * i, .80, .55, .85, 140 + i, .32, .30, ((.004, 1700, 1), (.052, 2300, 1), (.098, 1500, 1.2)), .82)
for i in range(2): S[f'colt{i}'] = shot(4300 + 400 * i, 1.05, .85, 1.2, 150 + i, .46, .25, ((.030, 2400, 1), (.058, 1800, 1)), .92)
for i in range(2): S[f'arisaka{i}'] = shot(3900 + 400 * i, 1.40, 1.55, 2.0, 170 + i, .72, 0, (), 1)
for i in range(3): S[f'hyaku{i}'] = shot(5200 + 400 * i, .72, .42, .75, 180 + i, .28, .34, ((.004, 1900, 1.1), (.034, 2500, 1), (.062, 1700, 1.2)), .8)
for i in range(3): S[f'keiki{i}'] = shot(4000 + 350 * i, 1.30, 1.35, 1.3, 190 + i, .50, .36, ((.003, 1250, 1.2), (.036, 1650, 1), (.070, 1050, 1.3)), .96)
for i in range(2): S[f'nambu{i}'] = shot(5600 + 400 * i, .80, .48, 1.0, 200 + i, .36, .28, ((.028, 2700, 1), (.055, 2100, 1)), .84)
R = np.random.default_rng(160); S['ping'] = (nrm(seq(1.1, [(0, click(3600, .003), .9), (.012, ring([2790, 4630, 6980, 9350], [.30, .24, .13, .07], 1.05, g=[1, .85, .45, .25]), 1), (.012, ring([2830, 4590], [.22, .18], 1.0, g=[.5, .4]), 1)])), .62)
S['bup'] = (nrm(seq(.5, [(0, click(2100, .005, .08, 1), .9), (.03, click(1500, .005), .5), (.13, bp(N(.15), 1500, 6000) * ex(.15, .06, .03), .32), (.27, click(1350, .007, .1, 3), 1.2), (.275, ring([1650, 2870, 4100], [.04, .03, .02], .2), .25)])), .72)
S['bdn'] = (nrm(seq(.55, [(0, bp(N(.15), 1500, 6000) * ex(.15, .06, .03), .32), (.12, click(1700, .006, .1, 3), .9), (.23, click(1250, .007, .1, 4), 1.2), (.236, ring([1500, 2600, 3900], [.04, .03, .02], .2), .28), (.29, click(2500, .004), .45)])), .75)
S['clipin'] = (nrm(seq(.4, [(0, bp(N(.09), 1200, 4200) * ex(.09, .03, .015), .4), (.07, click(1150, .008, .12, 6), 1.2), (.085, click(2700, .004), .7)])), .75)
S['strip'] = (nrm(seq(.6, [(i * .045, click(1900 + 260 * i, .004, .06, 1), .6 + .1 * i) for i in range(5)] + [(0, bp(N(.26), 1300, 4800) * ex(.26, .12, .03), .3), (.25, click(1150, .007, .1, 4), 1.1)])), .7)
S['round'] = (nrm(seq(.35, [(0, click(2600, .004), .6), (.03, bp(N(.06), 1500, 5200) * ex(.06, .025, .01), .3), (.085, click(1500, .006, .09, 3), 1.1)])), .62)
# ---- weapons from the Cold War to the present
for i in range(3): S[f'akm{i}'] = shot(4100 + 400 * i, 1.30, 1.30, 1.6, 210 + i, .54, .30, ((.026, 1500, 1.2), (.058, 2100, 1), (.082, 1200, 1.1)), .97)
for i in range(3): S[f'mpv{i}'] = shot(5400 + 450 * i, .78, .50, .8, 220 + i, .30, .30, ((.018, 2300, 1), (.044, 3100, 1), (.062, 1900, 1)), .82)
for i in range(3): S[f'buck{i}'] = shot(2900 + 350 * i, 1.75, 2.1, 1.9, 230 + i, .66, 0, (), 1)
for i in range(2): S[f'svd{i}'] = shot(4400 + 400 * i, 1.45, 1.6, 2.0, 240 + i, .70, .22, ((.030, 1800, 1), (.066, 2500, 1.1), (.096, 1500, .9)), 1)
for i in range(3): S[f'saw{i}'] = shot(5000 + 400 * i, 1.05, 1.05, 1.2, 250 + i, .46, .34, ((.004, 1500, 1), (.030, 2700, 1), (.056, 1900, 1.1)), .94)
for i in range(2): S[f'magnum{i}'] = shot(5200 + 450 * i, 1.30, 1.25, 1.5, 260 + i, .56, 0, (), .98)
R = np.random.default_rng(270); t = T(2.2); x = np.zeros(n(2.2)); put(x, lp(N(.6), 900) * ex(.6, .06), 0, 8); put(x, lp(N(.8), 140) * ex(.8, .16), 0, 9); put(x, bp(N(1.9), 500, 5200) * np.exp(-T(1.9) / .42) * (1 - np.exp(-T(1.9) / .05)), .05, 1.0); x = sat(x, 1.4); w = fftconvolve(x[:n(.4)], YARD)[:len(x)]; S['rpg0'] = (nrm(x + nrm(w, 1) * .5), 1)
S['pumpb'] = (nrm(seq(.4, [(0, click(1700, .005, .08, 2), .8), (.02, bp(N(.12), 1100, 5200) * ex(.12, .05, .02), .5), (.11, click(1100, .008, .12, 7), 1.4), (.115, ring([1400, 2350, 3600], [.04, .03, .02], .2), .3)])), .85)
S['pumpf'] = (nrm(seq(.4, [(0, bp(N(.12), 1100, 5200) * ex(.12, .05, .02), .5), (.09, click(1300, .008, .12, 7), 1.5), (.096, ring([1650, 2700, 4000], [.04, .03, .02], .2), .3), (.12, click(2600, .004), .5)])), .88)
S['shellin'] = (nrm(seq(.35, [(0, bp(N(.10), 700, 3000) * ex(.10, .04, .02), .5), (.10, click(1250, .008, .1, 5), 1.1), (.115, click(2500, .004), .7)])), .68)
S['cylopen'] = (nrm(seq(.45, [(0, click(2700, .004), .8), (.06, click(1500, .007, .1, 3), 1), (.065, ring([1900, 3300, 5100], [.07, .05, .03], .3), .3)] + [(.15 + i * .016, ring([3900 + 210 * i], [.02], .1), .25) for i in range(7)])), .65)
S['cylshut'] = (nrm(seq(.35, [(i * .013, ring([4100 + 180 * i], [.015], .08), .25) for i in range(6)] + [(.09, click(1600, .006, .1, 5), 1.3), (.095, ring([2100, 3500], [.05, .03], .2), .3)])), .75)
S['brass'] = (nrm(seq(.9, [(R.uniform(0, .34), ring([f, f * 1.52, f * 2.3], [.035, .025, .015], .15), R.uniform(.4, 1)) for f in R.uniform(3700, 5600, 13)])), .5)
S['breako'] = (nrm(seq(.45, [(0, click(1500, .006, .1, 4), 1), (.05, bp(N(.10), 900, 3600) * ex(.10, .04, .02), .4), (.14, click(1000, .010, .14, 8), 1.2), (.145, ring([980, 1720, 2900], [.05, .04, .03], .25), .3)])), .8)
S['breaks'] = (nrm(seq(.4, [(0, bp(N(.08), 900, 3600) * ex(.08, .03, .015), .3), (.07, click(1050, .010, .14, 9), 1.6), (.076, ring([1250, 2150, 3400], [.06, .04, .03], .25), .4), (.09, click(2700, .004), .5)])), .9)
S['coverup'] = (nrm(seq(.45, [(0, click(2200, .005), .9), (.05, ring([720, 1290, 2140], [.05, .04, .03], .25), .4), (.17, click(1100, .009, .12, 5), 1)])), .7)
S['coverdn'] = (nrm(seq(.4, [(.03, click(1000, .010, .14, 8), 1.5), (.034, ring([690, 1240, 2080, 3300], [.07, .05, .04, .02], .3), .5), (.06, click(2400, .004), .6)])), .85)
# ---- MG42, StG44, P08, PPSh-41, BAR, PKM, M79
for i in range(3): S[f'mg42{i}'] = shot(5600 + 400 * i, 1.10, 1.00, .95, 310 + i, .40, .30, ((.003, 1700, 1), (.020, 2500, 1), (.036, 1500, 1.2)), .98)
for i in range(3): S[f'stg{i}'] = shot(4500 + 350 * i, 1.10, 1.05, 1.3, 320 + i, .48, .30, ((.022, 1700, 1.1), (.052, 1350, 1.1), (.094, 1900, 1)), .93)
for i in range(2): S[f'luger{i}'] = shot(6200 + 400 * i, .85, .58, 1.1, 330 + i, .42, .26, ((.018, 3300, 1.1), (.040, 2500, 1), (.062, 3000, .9)), .88)
for i in range(3): S[f'ppsh{i}'] = shot(5900 + 400 * i, .85, .60, .85, 340 + i, .32, .32, ((.003, 1600, 1), (.030, 2300, 1), (.056, 1500, 1.2)), .86)
for i in range(3): S[f'barr{i}'] = shot(4100 + 350 * i, 1.35, 1.45, 1.5, 350 + i, .56, .32, ((.003, 1250, 1.1), (.044, 1700, 1), (.088, 1100, 1.3)), .98)
for i in range(3): S[f'pkm{i}'] = shot(4700 + 350 * i, 1.20, 1.25, 1.3, 360 + i, .50, .34, ((.003, 1400, 1), (.034, 2200, 1.1), (.066, 1300, 1.2)), .97)
R = np.random.default_rng(370); t = T(1.1); x = np.zeros(n(1.1)); put(x, np.sin(2 * np.pi * np.cumsum(150 * np.exp(-t / .035) + 92) / SR) * np.exp(-t / .060) * (1 - np.exp(-t / .0012)), 0, 3); put(x, bp(N(.2), 180, 1300) * ex(.2, .022), 0, 2.2); put(x, click(1500, .005, .08, 3), .030, .35); x = sat(x, 1.3); w = fftconvolve(x[:n(.2)], YARD)[:len(x)]; S['thump0'] = (nrm(x + nrm(w, 1) * .22 * np.minimum(1, t / .02)), .92)
S['dud'] = (nrm(seq(.5, [(0, click(900, .010, .14, 9), 1.6), (.012, ring([410, 960, 1730], [.05, .03, .02], .3), .5), (.16, click(1100, .008, .1, 5), .5), (.25, click(1000, .008, .1, 4), .3)])), .8)
# ---- Panzerfaust (black powder, open at both ends), the discharger on the ground, the hopper gun
R = np.random.default_rng(380); t = T(2.0); x = np.zeros(n(2.0)); put(x, lp(N(.5), 1400) * ex(.5, .05), 0, 9); put(x, lp(N(.9), 180) * ex(.9, .20), 0, 10); put(x, bp(N(1.1), 300, 2600) * np.exp(-T(1.1) / .20) * (1 - np.exp(-T(1.1) / .012)), .02, 1.4); x = sat(x, 1.6); w = fftconvolve(x[:n(.4)], YARD)[:len(x)]; S['faust0'] = (nrm(x + nrm(w, 1) * .45), 1)
S['leaf'] = (nrm(seq(.35, [(0, click(3200, .003), .6), (.05, bp(N(.07), 2000, 6000) * ex(.07, .03, .02), .25), (.12, click(1700, .006, .08, 3), 1.2), (.126, ring([2300, 3900], [.03, .02], .15), .25)])), .6)
R = np.random.default_rng(390); t = T(1.2); x = np.zeros(n(1.2)); put(x, np.sin(2 * np.pi * np.cumsum(120 * np.exp(-t / .05) + 68) / SR) * np.exp(-t / .11) * (1 - np.exp(-t / .0015)), 0, 3.4); put(x, bp(N(.3), 140, 1100) * ex(.3, .035), 0, 2.6); put(x, ring([520, 870, 1430], [.10, .07, .04], .4), .012, .35); x = sat(x, 1.35); w = fftconvolve(x[:n(.2)], YARD)[:len(x)]; S['juteki0'] = (nrm(x + nrm(w, 1) * .28 * np.minimum(1, t / .02)), .94)
S['droptube'] = (nrm(seq(.55, [(0, bp(N(.3), 900, 4200) * np.exp(-((T(.3) - .15) / .07) ** 2), .35), (.29, click(520, .016, .2, 10), 1.5), (.296, ring([340, 620, 1010], [.07, .05, .03], .25), .5)])), .7)
for i in range(3): S[f'taisho{i}'] = shot(5200 + 400 * i, 1.00, .90, 1.2, 400 + i, .46, .40, ((.003, 1900, 1.1), (.024, 2900, 1), (.052, 1600, 1.3), (.078, 2300, .8)), .92)

# ---- support, gas cylinders, rewards
R = np.random.default_rng(300); t = T(1.25); f = 2300 * np.exp(-t * .95); x = np.sin(2 * np.pi * np.cumsum(f * (1 + .006 * np.sin(2 * np.pi * 31 * t))) / SR) * .5 + bp(N(1.25), 700, 3200) * .55; S['incoming'] = (nrm(x * np.clip(t / 1.05, 0, 1) ** 1.8 * np.clip((1.25 - t) / .12, 0, 1)), .85)
t = T(.9); S['gas'] = (nrm(bp(N(.9), 1800, 9000) * np.clip(t / .02, 0, 1) * np.exp(-t * 1.2) + lp(N(.9), 500) * 1.6 * np.exp(-t * 3)), .7)
def bell(f, d, g=1): t = T(d); return g * sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t / (d * q)) for k, a, q in ((1, 1, .30), (2, .42, .18), (3.01, .20, .10), (4.2, .08, .06)))
S['chime'] = (nrm(seq(1.1, [(0, bell(659, .9), .8), (.10, bell(988, .9), 1)])), .42); S['perk'] = (nrm(seq(1.2, [(0, bell(392, .9), 1), (.07, bell(587, .9), .9), (.14, bell(784, 1.0), 1), (0, lp(N(.2), 300) * ex(.2, .05), 2)])), .5); S['streak'] = (nrm(seq(.4, [(0, bell(740, .35), 1), (.045, bell(1109, .33), .8)])), .36)
# looping ambience: wind through a yard, distant birds, creaking sheet metal
R = np.random.default_rng(99); L = 24.0; m = n(L); w = R.standard_normal(m + n(2)); g = np.interp(np.arange(m + n(2)) / SR, np.arange(0, 28, 1.7), R.uniform(.35, 1, len(np.arange(0, 28, 1.7)))); a = lp(w, 260) * g * 2.4 + bp(w, 260, 900) * g ** 2 * .7 + bp(np.random.default_rng(3).standard_normal(len(w)), 2000, 6000) * g ** 3 * .05
for _ in range(16):
    at = R.uniform(0, L - 1.5); f = R.uniform(2700, 4600)
    for k in range(R.integers(2, 7)): d = R.uniform(.05, .11); t = T(d); put(a, np.sin(2 * np.pi * np.cumsum(f * (1 + R.uniform(-.18, .18) * np.sin(np.pi * t / d))) / SR) * np.sin(np.pi * t / d) ** 2, at + k * R.uniform(.10, .17), R.uniform(.006, .022))
for _ in range(5): at = R.uniform(0, L - 2); t = T(.9); f = R.uniform(170, 420); put(a, bp(np.sign(np.sin(2 * np.pi * np.cumsum(f * (1 + .25 * np.sin(2 * np.pi * t * R.uniform(.6, 1.4)))) / SR)), 300, 1900) * np.sin(np.pi * t / .9) ** 2, at, .028)
k = n(2); a[:k] = a[:k] * np.linspace(0, 1, k) ** .5 + a[m:m + k] * np.linspace(1, 0, k) ** .5; S['amb'] = (nrm(a[:m]), .8)
mk = np.zeros(n(.25)); mk[n(.1):n(.1) + 60] = .9  # sync marker: lets the player cancel decoder padding
buf, idx, at = [mk], {}, len(mk)
for k, (x, g) in S.items(): x = x * g; f = min(n(.004), len(x) // 4); k != 'amb' and x.__setitem__(slice(-f, None), x[-f:] * np.linspace(1, 0, f)); idx[k] = [round(at / SR, 5), round(len(x) / SR, 5)]; pad = np.zeros(n(.06)); buf += [x, pad]; at += len(x) + len(pad)
pcm = (np.clip(np.concatenate(buf), -1, 1) * 32767).astype('<i2'); p = os.path.join(tempfile.mkdtemp(), 's.raw'); pcm.tofile(p)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', p, '-codec:a', 'libmp3lame', '-b:a', '128k', f'{OUT}/sfx.mp3'], check=True); json.dump(idx, open(f'{OUT}/sfx.json', 'w')); print(len(S), 'sounds', round(at / SR, 1), 's', os.path.getsize(f'{OUT}/sfx.mp3'))
