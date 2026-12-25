"""Renders the film's music: an original 16-bar piano loop, played on real piano samples.

  npm pack @audio-samples/piano-velocity4 @audio-samples/piano-velocity6 @audio-samples/piano-velocity8
  (unpack them as <dir>/v4, <dir>/v6 and <dir>/v8)
  python3 tools/music.py <dir> src/data/music.mp3

Needs numpy, scipy and ffmpeg. Samples: Salamander Grand Piano by Alexander Holm, CC BY 3.0.
"""
import subprocess, sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy.signal import butter, resample, sosfiltfilt

SAMPLES, OUT = Path(sys.argv[1]), sys.argv[2]
RATE, BEAT = 44100, 60 / 63
# Spare music on both sides of the loop, so the padding that MP3 adds never falls inside it.
ROLL = 0.5
NAMES = {'C': 0, 'Db': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'A': 9, 'Bb': 10, 'B': 11}
midi = lambda name: NAMES[name[:-1]] + 12 * (int(name[-1]) + 1)

# Left hand: (beats, notes from low to high). Right hand: (note, beats), four beats to a bar.
LEFT = [
    (4, 'F2 C3 A3 C4 E4'), (4, 'E2 C3 G3 C4 E4'), (4, 'D2 A2 F3 A3 E4'), (4, 'C2 A2 F3 A3 C4'),
    (4, 'Bb1 F2 D3 F3 A3'), (4, 'A1 F2 C3 F3 A3'), (4, 'G2 D3 Bb3 D4 F4'), (4, 'C2 G2 E3 Bb3 D4'),
    (4, 'A1 E2 C3 G3 C4'), (4, 'D2 A2 F3 C4 E4'), (4, 'G1 D2 Bb2 F3 A3'), (4, 'C2 G2 E3 Bb3 D4'),
    (4, 'A1 F2 C3 E3 A3'), (2, 'Bb1 F2 D3 F3 A3'), (2, 'Bb1 F2 Db3 F3 G3'), (4, 'C2 A2 F3 A3 C4'), (2, 'C2 G2 F3 Bb3 D4'), (2, 'C2 G2 E3 Bb3 D4'),
]
RIGHT = """A4 1.5 C5 .5 E5 2  D5 1 C5 1 G4 2  F5 1.5 E5 .5 C5 2  A4 1 C5 1 A4 2
D5 1.5 C5 .5 A4 2  C5 1 A4 1 F4 2  Bb4 1 D5 1 F5 1 A5 1  G5 2 E5 1 D5 1
C5 1.5 E5 .5 G5 2  F5 1 E5 1 A4 2  D5 1.5 F5 .5 A5 2  G5 1 E5 1 D5 2
C5 1.5 D5 .5 A5 2  F5 1 D5 1 Db5 2  C5 1 F4 1 A4 2  G4 2 Bb4 1 G4 1""".split()
RIGHT = [(midi(n), float(b)) for n, b in zip(RIGHT[::2], RIGHT[1::2])]
BEATS = sum(b for b, _ in LEFT)
assert BEATS == 64 == sum(b for _, b in RIGHT)
LENGTH = round(BEATS * BEAT * RATE)
rnd = np.random.default_rng(7)


@lru_cache(None)
def sample(note: int, layer: int) -> np.ndarray:
    keys = [(o + 1) * 12 + n for o in range(1, 7) for n in (0, 3, 6, 9)]
    near = min(keys, key=lambda k: abs(k - note))
    name = {0: 'C', 3: 'D#', 6: 'F#', 9: 'A'}[near % 12] + str(near // 12 - 1)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', next((SAMPLES / f'v{layer}').rglob(f'{name}v{layer}.ogg')), '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-'], check=True, capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2)
    return resample(x, round(len(x) / 2 ** ((note - near) / 12)))


def add(bus: np.ndarray, x: np.ndarray, at: float) -> None:
    np.add.at(bus, (round(at * RATE) + np.arange(len(x))) % LENGTH, x)


def key(bus: np.ndarray, note: int, at: float, held: float, level: float, layer: int) -> None:
    x = sample(note, layer).copy() * level
    t = np.arange(len(x)) / RATE
    x *= np.minimum(1, np.exp(-(t - held) / 0.22))[:, None]
    add(bus, x * np.minimum(1, (len(x) - np.arange(len(x))) / 4000)[:, None], at + rnd.normal(0, 0.007) + 0.02)


piano, strings = np.zeros((LENGTH, 2)), np.zeros((LENGTH, 2))
beat = 0.0
for beats, notes in LEFT:
    tones = [midi(n) for n in notes.split()]
    for i, tone in enumerate([0, 1, 2, 3, 4, 3, 2, 3][: beats * 2]):
        at = (beat + i / 2) * BEAT
        key(piano, tones[tone], at, beats * BEAT - i / 2 * BEAT + 0.1, (0.62 if i == 0 else 0.4 + 0.05 * np.sin(i)) * rnd.uniform(0.9, 1.06), 4)
    # A quiet string section under the piano, swelling with every chord.
    span = beats * BEAT + 1.4
    t = np.arange(round(span * RATE)) / RATE
    env = np.clip(t / 1.3, 0, 1) ** 1.5 * np.clip((span - t) / 1.4, 0, 1) ** 1.5
    for note in {n + 12 if n < 57 else n for n in tones[2:]}:
        for side in range(2):
            for _ in range(4):
                f = 440 * 2 ** ((note - 69) / 12) * 2 ** (rnd.normal(0, 5) / 1200)
                phase = 2 * np.pi * f * t + 0.03 * f / 5.2 * np.sin(2 * np.pi * rnd.uniform(4.8, 5.6) * t + rnd.uniform(0, 6)) + rnd.uniform(0, 6)
                tone = sum(np.sin(k * phase) / k ** 1.7 for k in range(1, 9))
                add(strings[:, side:side + 1], (tone * env * 0.006)[:, None], beat * BEAT)
    beat += beats
beat = 0.0
for i, (note, beats) in enumerate(RIGHT):
    swell = 0.85 + 0.25 * np.sin(np.pi * ((beat / 16) % 1))
    late = rnd.uniform(0.005, 0.025)
    key(piano, note, beat * BEAT + late, beats * BEAT + 0.25, 1.15 * swell, 8 if beats >= 1.5 else 6)
    if 32 <= beat < 56: key(piano, note - 12, beat * BEAT + late + 0.02, beats * BEAT + 0.2, 0.42 * swell, 6)
    beat += beats

# A warm hall: noise that dies away, faster in the treble.
n = round(3.2 * RATE); t = np.arange(n) / RATE
low = sosfiltfilt(butter(2, 1500, fs=RATE, output='sos'), rnd.normal(size=(n, 2)), axis=0)
high = sosfiltfilt(butter(2, [1500, 7000], 'bandpass', fs=RATE, output='sos'), rnd.normal(size=(n, 2)), axis=0)
hall = (low * np.exp(-t / 0.55)[:, None] + 0.5 * high * np.exp(-t / 0.3)[:, None]) * np.clip(t / 0.02, 0, 1)[:, None]
hall /= np.sqrt((hall ** 2).sum(axis=0))
spectrum = lambda x: np.fft.rfft(x, LENGTH, axis=0)
dry = piano + strings
mix = dry + np.fft.irfft(spectrum(piano * 0.34 + strings * 0.5) * spectrum(hall), LENGTH, axis=0)
f = np.fft.rfftfreq(LENGTH, 1 / RATE)
# Round off the hammers and leave the lowest rumble out.
shape = 1 / np.sqrt(1 + (f / 6500) ** 4) * (f / 45) ** 2 / (1 + (f / 45) ** 2) * (1 + 0.35 * np.exp(-(np.log2(np.maximum(f, 1) / 900) / 1.2) ** 2))
mix = np.fft.irfft(np.fft.rfft(mix, axis=0) * shape[:, None], LENGTH, axis=0)
mix *= 0.105 / np.sqrt((mix ** 2).mean())
mix = np.tanh(mix * 1.05) / 1.05

print('rms by part', *(f'{20 * np.log10(np.sqrt((p ** 2).mean()) + 1e-9):.1f}' for p in (piano, strings)), 'peak', round(abs(mix).max(), 2), 'loop', LENGTH / RATE)
roll = round(ROLL * RATE)
whole = np.concatenate([mix[-roll:], mix, mix[:roll]]).astype(np.float32)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-', '-ar', '32000', '-c:a', 'libmp3lame', '-b:a', '80k', '-metadata', 'title=Ahmad Touza', OUT], input=whole.tobytes(), check=True)
