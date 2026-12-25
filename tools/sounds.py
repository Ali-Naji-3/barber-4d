"""Renders every foreground sound of the film into one file, and writes where each one sits.

  python3 tools/sounds.py public/data/sounds.mp3 src/ui/sounds.json

Needs numpy, scipy and ffmpeg. Everything here is made from scratch. Nothing is sampled.
"""
import json, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt

OUT, MAP = sys.argv[1:3]
RATE, GAP = 44100, 0.2
rnd = np.random.default_rng(3)
time = lambda s: np.arange(round(s * RATE)) / RATE
noise = lambda s: rnd.normal(size=round(s * RATE))
band = lambda x, lo, hi, order=2: sosfilt(butter(order, [lo, hi], 'bandpass', fs=RATE, output='sos'), x)
level = lambda x, rms: x * rms / np.sqrt((x ** 2).mean())
peak = lambda x, p: x * p / abs(x).max()


def ring(seconds, modes):
    """A struck object: (frequency, strength, seconds to die away) for each way it can vibrate."""
    t = time(seconds)
    return sum(a * np.sin(2 * np.pi * f * t + rnd.uniform(0, 6)) * np.exp(-t / d) for f, a, d in modes) * np.minimum(1, t / 0.0006)


def lay(total, *parts):
    out = np.zeros(round(total * RATE))
    for at, x in parts:
        i = round(at * RATE); n = min(len(x), len(out) - i); out[i:i + n] += x[:n]
    return out * np.minimum(1, (len(out) - np.arange(len(out))) / (0.02 * RATE))


def wrap(x, seconds):
    """Folds what runs past the end back to the start, so the loop has no seam."""
    n = round(seconds * RATE); out = np.zeros(n)
    for i in range(0, len(x), n): out[:len(x[i:i + n])] += x[i:i + n]
    return out


def machine(seconds, rate, modes, hum, hiss):
    """A clipper: blades that strike twice in every turn, in a case that rings, over the hum of the motor."""
    n, t = round(seconds * RATE), time(seconds)
    hits = np.zeros(n)
    for k in range(round(seconds * rate * 2)):
        hits[round((k / (rate * 2) + rnd.normal(0, 0.00006)) * RATE) % n] += (1 if k % 2 else 0.72) * rnd.uniform(0.85, 1.1)
    body = ring(0.12, modes); body = np.pad(body, (0, n - len(body)))
    case = np.fft.irfft(np.fft.rfft(hits) * np.fft.rfft(body), n)
    motor = sum(np.sin(2 * np.pi * rate * k * t + k) / k ** 1.1 for k in range(1, 7))
    air = wrap(band(noise(seconds * 2), 1800, 7500), seconds) * (0.4 + 0.6 * abs(np.sin(2 * np.pi * rate * t)))
    return level(level(case, 1) + hum * level(motor, 1) + hiss * level(air, 1), 0.16)


def neon(seconds):
    t = time(seconds)
    buzz = sum(np.sin(2 * np.pi * 120 * k * t + k * k) / k ** 0.8 for k in range(2, 26))
    return level(buzz * (1 + 0.12 * np.sin(2 * np.pi * t * 2 / seconds) + 0.08 * np.sin(2 * np.pi * t * 5 / seconds)), 0.1)


def crackle(seconds):
    """Hair giving way under the blade."""
    out = np.zeros(round(seconds * 1.1 * RATE))
    for _ in range(round(seconds * 150)):
        grain = band(noise(0.012), 2500, 8500) * np.exp(-time(0.012) / 0.002) * rnd.lognormal(0, 0.7); i = rnd.integers(0, round(seconds * RATE)); out[i:i + len(grain)] += grain
    return level(wrap(out, seconds), 0.08)


def shimmer(seconds):
    """Soft glassy notes from the key the piano plays in."""
    out = np.zeros(round((seconds + 1.6) * RATE))
    for _ in range(46):
        f = 440 * 2 ** ((rnd.choice([77, 79, 81, 84, 86, 89, 91, 93]) - 69) / 12); t = time(1.5)
        note = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.35) * np.minimum(1, t / 0.03) * rnd.uniform(0.3, 1); i = rnd.integers(0, round(seconds * RATE)); out[i:i + len(note)] += note
    return level(wrap(out, seconds), 0.1)


def bell(f):
    return ring(1.5, [(f, 1, 0.5), (f * 1.006, 0.5, 0.45), (f * 2.01, 0.55, 0.3), (f * 2.77, 0.4, 0.2), (f * 4.1, 0.25, 0.12), (f * 5.4, 0.12, 0.06)])


def clunk(size):
    body = ring(0.5, [(310 * size, 0.9, 0.05), (742 * size, 1, 0.08), (1330 * size, 0.7, 0.07), (2140 * size, 0.45, 0.05), (3390 * size, 0.25, 0.03)])
    return body + lay(0.5, (0, 1.4 * band(noise(0.05), 700, 6000) * np.exp(-time(0.05) / 0.006)))


def snip():
    t = time(0.075); slide = band(noise(0.075), 3200, 9000) * (t / 0.075) ** 1.6 * (1 + 0.5 * np.sin(2 * np.pi * 190 * t))
    shut = ring(0.22, [(3150, 0.6, 0.02), (4420, 1, 0.035), (6180, 0.8, 0.03), (8240, 0.4, 0.02)]) + lay(0.22, (0, band(noise(0.02), 1500, 9000) * np.exp(-time(0.02) / 0.003)))
    return lay(0.34, (0, level(slide, 0.16)), (0.07, peak(shut, 0.9)))


def hiss():
    t = time(1.0); air = band(noise(1.0), 900, 5200) * np.minimum(1, t / 0.05) * np.exp(-t / 0.28)
    return lay(1.0, (0, level(air, 0.2)), (0, 0.5 * np.sin(2 * np.pi * 95 * t) * np.exp(-t / 0.09)))


def harp():
    out = []
    for i, note in enumerate([65, 69, 72, 76, 79, 84, 88]):
        f = 440 * 2 ** ((note - 69) / 12); t = time(2.6)
        out.append((i * 0.075, sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (0.9 + 0.8 * k)) / k ** 1.8 for k in range(1, 6)) * np.minimum(1, t / 0.004)))
    return lay(3.0, *out)


LOOPS = {
    'neon': neon(2),
    'clipper': machine(2, 100, [(640, 0.8, 0.008), (1180, 1, 0.007), (2050, 0.7, 0.005), (3300, 0.4, 0.003)], 0.5, 0.22),
    'trimmer': machine(2, 135, [(1250, 0.7, 0.006), (2350, 1, 0.005), (3900, 0.6, 0.003), (5600, 0.3, 0.002)], 0.25, 0.3),
    'crackle': crackle(3),
    'shimmer': shimmer(4),
}
CUES = {
    'bell': peak(lay(1.9, (0, bell(1396.9)), (0.17, 0.75 * bell(1396.9)), (0.36, 0.4 * bell(1396.9))), 0.7),
    'hiss': peak(hiss(), 0.7),
    'part': peak(clunk(1), 0.75),
    'lock': peak(lay(0.7, (0, clunk(0.8)), (0.11, 1.2 * clunk(0.62)), (0.11, 1.1 * np.sin(2 * np.pi * 82 * time(0.3)) * np.exp(-time(0.3) / 0.06))), 0.85),
    'click': peak(ring(0.12, [(1650, 0.8, 0.01), (2900, 1, 0.008), (4700, 0.5, 0.005)]), 0.6),
    'snip': peak(snip(), 0.75),
    'drawn': peak(harp(), 0.6),
    'tick': peak(ring(0.06, [(1100, 1, 0.006), (2300, 0.5, 0.004)]), 0.5),
}
out, where, at = [], {'loops': {}, 'cues': {}}, 0.0
for name, x in LOOPS.items():
    roll = round(0.1 * RATE)
    x = 0.85 * np.tanh(x / 0.85)
    out += [x[-roll:], x, x[:roll], np.zeros(round(GAP * RATE))]
    where['loops'][name] = [round(at + 0.1, 4), round(at + 0.1 + len(x) / RATE, 4)]; at += 0.2 + len(x) / RATE + GAP
for name, x in CUES.items():
    out += [np.zeros(round(0.03 * RATE)), x, np.zeros(round(GAP * RATE))]
    where['cues'][name] = [round(at, 4), round(0.06 + len(x) / RATE, 4)]; at += 0.03 + len(x) / RATE + GAP
whole = np.concatenate(out).astype(np.float32)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', OUT], input=whole.tobytes(), check=True)
with open(MAP, 'w') as f: f.write(json.dumps(where, indent=2) + '\n')
print(round(at, 1), 'seconds, peak', round(abs(whole).max(), 2))
