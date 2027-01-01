"""Makes every instrument and noise the home page plays, from nothing but arithmetic. No recording goes in.

python3 home/tools/bake-sounds.py        needs numpy and ffmpeg

Writes one file with all of them in a row (public/home/sound/band.m4a) and the list of where each one lies (voyage/sound/takes.js).
The file opens with a click, because browsers cut a different sliver off the front of a compressed file: the page looks for the click and counts from there.
"""
import hashlib
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

RATE = 44100
HOME = Path(__file__).resolve().parents[1]
GAP = 0.06  # silence between two takes, in seconds
LEAD_IN, CLICK_AT = 0.3, 0.1
rng = np.random.default_rng(7)


# ---- small tools ----
def hertz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def time(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def noise(seconds):
    return rng.standard_normal(int(seconds * RATE))


def fall(t, half):
    return 0.5 ** (t / half)


def band(x, low=None, high=None, slope=4):
    """Keeps what lies between two frequencies, with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / RATE) + 1e-9
    gain = np.ones_like(f)
    if low:
        gain /= np.sqrt(1 + (low / f) ** (2 * slope))
    if high:
        gain /= np.sqrt(1 + (f / high) ** (2 * slope))
    return np.fft.irfft(np.fft.rfft(x) * gain, len(x))


def swing_phase(frequency):
    """The running angle of a tone whose pitch changes."""
    return 2 * np.pi * np.cumsum(frequency) / RATE


def warm(x, drive=1.4):
    return np.tanh(x * drive) / np.tanh(drive)


def done(x, attack=0.002, release=0.05, peak=0.9):
    """Soft first and last moments, and a known loudness."""
    a, r = max(2, int(attack * RATE)), int(release * RATE)
    x = x - np.mean(x)
    x[:a] *= np.linspace(0, 1, a)
    x[-r:] *= np.linspace(1, 0, r) ** 2
    return x * (peak / np.max(np.abs(x)))


# ---- instruments ----
def keys(note):
    """An electric piano: a soft tine, rounder as it fades."""
    f, t = hertz(note), time(2.6)
    bark = 1.5 * fall(t, 0.16) + 0.22
    body = np.sin(2 * np.pi * f * t + bark * np.sin(2 * np.pi * f * t))
    tine = np.sin(2 * np.pi * f * t + 0.5 * fall(t, 0.03) * np.sin(2 * np.pi * 14 * f * t))
    knock = band(noise(2.6), 200, 1400) * fall(t, 0.006) * 0.16
    length = 0.62 * (261 / f) ** 0.35
    return done(warm((body * 0.7 + tine * 0.32 * fall(t, 0.2)) * fall(t, length) + knock, 1.2), 0.003, 0.3)


def felt(note):
    """A piano with felt on its hammers, two strings a hair apart."""
    f, t = hertz(note), time(2.8)
    x = np.zeros_like(t)
    for n in range(1, 15):
        stretched = f * n * np.sqrt(1 + 0.00035 * n * n)
        if stretched > 7000:
            break
        loud = n ** -1.75 * abs(np.sin(n * np.pi * 0.13)) * 3
        for off in (0.9994, 1.0005):
            x += loud * np.sin(2 * np.pi * stretched * off * t + n) * fall(t, 0.9 * (261 / f) ** 0.4 / n ** 0.75)
    hammer = band(noise(2.8), 80, 700) * fall(t, 0.012) * 0.5
    return done(x + hammer, 0.006, 0.4)


def bass(note):
    """A double bass, plucked with a finger."""
    f, t = hertz(note), time(1.5)
    bend = swing_phase(f * (1 + 0.012 * fall(t, 0.03)))
    x = np.zeros_like(t)
    for n in range(1, 13):
        loud = abs(np.sin(n * np.pi * 0.19)) / n ** 1.25
        x += loud * np.sin(n * bend + n * 0.7) * fall(t, 0.42 / n ** 0.62)
    growl = band(x, 500, 1600) * 0.5
    finger = band(noise(1.5), 90, 900) * fall(t, 0.01) * 0.35
    return done(warm(x + growl + finger, 1.5), 0.004, 0.25)


def buzzing(note, seconds, top, sweep, ring):
    """A string that lies on a flat bridge, as on a sitar or a tanpura: its brightness slides down through the overtones."""
    f, t = hertz(note), time(seconds)
    x, centre = np.zeros_like(t), 2.2 + top * fall(t, sweep)
    for n in range(1, 46):
        tone = f * n * np.sqrt(1 + 0.00003 * n * n)
        if tone > 11000:
            break
        near = np.exp(-((np.log(n) - np.log(centre)) ** 2) / 0.32)
        x += (near * 0.9 + 0.5 / n ** 1.3) * np.sin(2 * np.pi * tone * t + n * n * 0.37) * fall(t, ring / n ** 0.22)
    return x


def sitar(note):
    t = time(2.1)
    nail = band(noise(2.1), 2200, 8000) * fall(t, 0.004) * 1.2
    pull = buzzing(note, 2.1, 13, 0.14, 0.42)
    return done(warm(pull + nail, 0.5), 0.001, 0.4)


def tanpura(note):
    return done(buzzing(note, 4.6, 17, 0.7, 1.3), 0.02, 1.2)


def flute(note):
    """A bamboo flute: it slides up into the note, and shakes only once it has settled."""
    f, t = hertz(note), time(2.7)
    shake = np.clip((t - 0.35) / 0.5, 0, 1) * 0.0085 * np.sin(2 * np.pi * 5.1 * t)
    bend = swing_phase(f * 2 ** ((-0.7 * fall(t, 0.022)) / 12) * (1 + shake))
    swell = 1 - 0.14 * np.clip((t - 0.35) / 0.5, 0, 1) * (0.5 + 0.5 * np.sin(2 * np.pi * 5.1 * t + 0.8))
    x = np.zeros_like(t)
    for n, loud in enumerate((1, 0.34, 0.2, 0.07, 0.035), 1):
        x += loud * np.sin(n * bend)
    air = band(noise(2.7), f * 0.9, f * 3.2)
    air = air / np.std(air) * (0.035 + 0.16 * fall(t, 0.03))
    return done((x * swell + air) * np.minimum(1, t / 0.05), 0.02, 0.5)


def vibes(note):
    f, t = hertz(note), time(2.5)
    x = np.sin(2 * np.pi * f * t) * fall(t, 0.75) + 0.3 * np.sin(2 * np.pi * 3.98 * f * t) * fall(t, 0.13) + 0.07 * np.sin(2 * np.pi * 9.9 * f * t) * fall(t, 0.03)
    mallet = band(noise(2.5), 300, 2500) * fall(t, 0.005) * 0.12
    return done(x * (1 - 0.2 * (0.5 + 0.5 * np.sin(2 * np.pi * 4.6 * t))) + mallet, 0.002, 0.4)


# ---- drums ----
def kick():
    t = time(0.4)
    return done(warm(np.sin(swing_phase(47 + 92 * fall(t, 0.016))) * fall(t, 0.075) + band(noise(0.4), 60, 2200) * fall(t, 0.004) * 0.3, 2), 0.001)


def snare():
    t = time(0.34)
    skin = (np.sin(2 * np.pi * 188 * t) + 0.6 * np.sin(2 * np.pi * 331 * t)) * fall(t, 0.028)
    return done(warm(skin * 0.8 + band(noise(0.34), 1300, 8500) * fall(t, 0.045) * 0.55, 1.6), 0.001)


def rim():
    t = time(0.16)
    return done(sum(a * np.sin(2 * np.pi * f * t) * fall(t, h) for f, a, h in ((435, 0.8, 0.012), (1680, 1, 0.009), (2710, 0.4, 0.005))) + band(noise(0.16), 900, 5000) * fall(t, 0.004) * 0.5, 0.0005, 0.03)


def brush():
    t = time(0.3)
    return done(band(noise(0.3), 1500, 7500, 2) * np.minimum(1, t / 0.03) * fall(t, 0.07), 0.01)


METAL = np.array([2.0, 3.0, 4.16, 5.43, 6.79, 8.21]) * 205


def metal(seconds, low, half):
    t = time(seconds)
    plate = sum(np.sign(np.sin(2 * np.pi * f * t + i)) for i, f in enumerate(METAL))
    return band(plate * 0.3 + noise(seconds) * 0.8, low) * fall(t, half)


def ride():
    t = time(1.7)
    hum = sum(np.sin(2 * np.pi * f * t + i * 1.7) * fall(t, h) for i, (f, h) in enumerate(((2960, 0.12), (4115, 0.2), (5380, 0.26), (6840, 0.3), (8420, 0.24), (9930, 0.2), (3530, 0.3), (7450, 0.34))))
    return done(hum * 0.22 + band(noise(1.7), 5200, 13000) * (0.28 * fall(t, 0.008) + 0.06 * fall(t, 0.3)), 0.0005, 0.5)


def shaker():
    t = time(0.13)
    return done(band(noise(0.13), 4800, 12000) * np.minimum(1, t / 0.022) * fall(t, 0.022), 0.004, 0.03)


def snap():
    t = time(0.24)
    return done(sum(band(noise(0.24), 1500, 3900) * (t > d) * fall(np.maximum(0, t - d), 0.012) for d in (0, 0.007, 0.013)) + 0.4 * band(noise(0.24), 900, 2600) * fall(t, 0.04), 0.001)


# ---- tabla, tuned to D ----
def drumhead(parts, seconds, knock=0.0, knock_band=(900, 4500)):
    t = time(seconds)
    return sum(a * np.sin(2 * np.pi * 293.7 * r * t + r) * fall(t, h) for r, a, h in parts) + band(noise(seconds), *knock_band) * fall(t, 0.005) * knock


def tabla_na():
    return done(drumhead(((1, 0.25, 0.05), (2, 0.9, 0.11), (3, 0.8, 0.13), (4, 0.34, 0.07), (5, 0.16, 0.04)), 0.6, 0.7), 0.0005, 0.1)


def tabla_tin():
    return done(drumhead(((1, 0.9, 0.2), (2.01, 0.5, 0.14), (3, 0.12, 0.06)), 0.8, 0.25), 0.001, 0.15)


def tabla_te():
    return done(drumhead(((1.5, 0.35, 0.012), (2.3, 0.3, 0.008)), 0.12, 1.3, (500, 3000)), 0.0005, 0.03)


def tabla_ge():
    t = time(0.75)
    f = 74 + 34 * np.clip((t - 0.03) / 0.22, 0, 1) ** 0.7 + 60 * fall(t, 0.006)
    return done(warm(np.sin(swing_phase(f)) * fall(t, 0.16) + 0.28 * np.sin(2 * swing_phase(f)) * fall(t, 0.08) + band(noise(0.75), 80, 700) * fall(t, 0.006) * 0.4, 1.3), 0.001, 0.12)


# ---- what the pictures sound like ----
def swell():
    return done(metal(1.9, 3600, 0.42)[::-1].copy() + band(noise(1.9), 2400, 9000)[::-1] * fall(time(1.9), 0.35)[::-1] * 0.4, 0.2, 0.02)


def crash():
    t = time(2.6)
    return done(metal(2.6, 2600, 0.42) + band(noise(2.6), 1800, 11000) * fall(t, 0.5) * 0.4, 0.001, 0.8)


def boom():
    t = time(3.0)
    return done(warm(np.sin(swing_phase(33 + 62 * fall(t, 0.09))) * fall(t, 0.55) + band(noise(3.0), 30, 240) * fall(t, 0.35) * 1.1, 1.8), 0.003, 0.8)


def strike():
    t = time(1.5)
    sparks = np.zeros_like(t)
    for at in rng.uniform(0, 0.5, 46) ** 1.6:
        i = int(at * RATE)
        sparks[i:i + 60] += rng.standard_normal(60) * rng.uniform(0.3, 1)
    return done(band(sparks, 2600) + band(noise(1.5), 900, 9000) * fall(t, 0.035) * 0.6 + 0.3 * np.sin(2 * np.pi * 2349 * t) * fall(t, 0.22), 0.001, 0.4)


def shimmer():
    t = time(2.4)
    x = np.zeros_like(t)
    for i, at in enumerate(np.linspace(0, 1.1, 22)):
        f, s = hertz(86 + [0, 7, 12, 14, 19, 21, 26, 28][(i * 5) % 8]), np.maximum(0, t - at)
        x += (t > at) * np.sin(2 * np.pi * f * s) * fall(s, 0.16) * (0.4 + 0.6 * np.sin(i * 1.9) ** 2)
    return done(x, 0.002, 0.6)


def lamp():
    t = time(0.7)
    return done(band(noise(0.7), 300, 3200) * fall(t, 0.007) + 0.35 * np.sin(2 * np.pi * 118 * t) * fall(t, 0.03) + 0.05 * np.sign(np.sin(2 * np.pi * 100 * t)) * fall(t, 0.18), 0.0005, 0.2)


def key_press():
    t = time(0.2)
    down = band(noise(0.2), 250, 2600) * fall(t, 0.007) + 0.5 * np.sin(2 * np.pi * 210 * t) * fall(t, 0.011)
    s = np.maximum(0, t - 0.085)
    return done(down + (t > 0.085) * band(noise(0.2), 900, 4600) * fall(s, 0.004) * 0.45, 0.0005, 0.04)


def coin():
    t = time(2.0)
    ring = sum(a * np.sin(2 * np.pi * f * t) * fall(t, h) for f, a, h in ((3120, 1, 0.3), (3134, 0.5, 0.3), (5230, 0.7, 0.22), (7760, 0.45, 0.14), (10350, 0.2, 0.08)))
    return done(ring * (0.72 + 0.28 * np.sin(swing_phase(7 + 16 * t))) + band(noise(2.0), 2500) * fall(t, 0.003), 0.0005, 0.5)


def flap():
    t = time(0.07)
    return done(band(noise(0.07), 700, 5200) * fall(t, 0.006) + 0.5 * np.sin(2 * np.pi * 520 * t) * fall(t, 0.008), 0.0005, 0.02)


def servo():
    t = time(0.75)
    f = 190 + 260 * np.sin(np.pi * np.clip(t / 0.7, 0, 1)) ** 0.7
    return done(band(np.sign(np.sin(swing_phase(f))) * 0.5 + np.sin(swing_phase(f * 3.01)) * 0.5, 320, 2600) * np.sin(np.pi * np.clip(t / 0.75, 0, 1)) ** 0.4, 0.03, 0.08)


def latch():
    t = time(0.8)
    return done(sum(a * np.sin(2 * np.pi * f * t + f) * fall(t, h) for f, a, h in ((212, 0.9, 0.05), (547, 0.7, 0.08), (1291, 0.5, 0.06), (2417, 0.3, 0.05), (3655, 0.2, 0.03))) + band(noise(0.8), 500, 6000) * fall(t, 0.008) * 0.9, 0.0005, 0.2)


def clap():
    t = time(0.35)
    return done(warm(band(noise(0.35), 500, 4200) * fall(t, 0.009) + (np.sin(2 * np.pi * 620 * t) + 0.6 * np.sin(2 * np.pi * 1130 * t)) * fall(t, 0.016), 1.8), 0.0005, 0.1)


def whoosh():
    seconds, t = 1.6, time(1.6)
    x, size = noise(seconds), 2048
    out, window = np.zeros(len(x) + size), np.hanning(size)
    for i in range(0, len(x) - size, size // 4):
        k = i / len(x)
        centre = 260 + 2600 * np.sin(np.pi * k) ** 2
        out[i:i + size] += band(x[i:i + size] * window, centre * 0.6, centre * 1.6, 2)
    return done(out[:len(x)] * np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 1.6, 0.1, 0.2)


def riser():
    t = time(3.4)
    k = t / 3.4
    tone = sum(np.sin(swing_phase(hertz(38 + 12 * o) * 2 ** (k * 1.0))) * np.sin(np.pi * np.clip((o + k) / 5, 0, 1)) for o in range(5))
    return done((tone * 0.5 + band(noise(3.4), 400, 7000) * k ** 2 * 0.5) * k ** 1.5, 0.3, 0.03)


def plunge():
    t = time(3.6)
    k = t / 3.6
    tone = sum(np.sin(swing_phase(hertz(86 - 12 * o) * 2 ** (-k * 1.6))) * np.sin(np.pi * np.clip((o + k) / 6, 0, 1)) for o in range(6))
    return done(tone * np.sin(np.pi * np.clip(k, 0, 1)) ** 0.6 + band(noise(3.6), 40, 300) * k * 0.9, 0.2, 0.8)


def chirp():
    t = time(0.42)
    two = [np.where((t > a) & (t < a + 0.12), np.sin(np.pi * np.clip((t - a) / 0.12, 0, 1)) ** 1.2, 0) * np.sin(swing_phase(lo + (hi - lo) * np.clip((t - a) / 0.12, 0, 1) ** 0.6)) for a, lo, hi in ((0.02, 2500, 4300), (0.2, 3900, 2900))]
    return done(two[0] + two[1] * 0.8, 0.004, 0.04)


def projector():
    t = time(1.6)
    ticks = np.zeros_like(t)
    for i, at in enumerate(np.arange(0, 1.6, 1 / 18)):
        j = int(at * RATE)
        ticks[j:j + 420] += rng.standard_normal(420)[: len(ticks) - j] * fall(np.arange(420) / RATE, 0.003)[: len(ticks) - j] * (1 if i % 2 else 0.6)
    return done(band(ticks, 500, 4200) * np.sin(np.pi * np.clip(t / 1.6, 0, 1)) ** 0.5, 0.05, 0.2)


def drip():
    t = time(0.6)
    return done(np.sin(swing_phase(330 + 620 * np.clip(t / 0.09, 0, 1) ** 2)) * fall(t, 0.055) + 0.2 * np.sin(2 * np.pi * 1318 * t) * fall(t, 0.12), 0.004, 0.15)


def stamp():
    t = time(0.5)
    return done(warm(np.sin(swing_phase(78 + 70 * fall(t, 0.01))) * fall(t, 0.06) + band(noise(0.5), 120, 1500) * fall(t, 0.014) * 0.7, 1.6), 0.001, 0.15)


def pass_by():
    t = time(2.4)
    x = (t - 1.1) * 62
    away, towards = np.sqrt(x * x + 90), -x / np.sqrt(x * x + 90)
    f = 148 * 343 / (343 - 62 * towards)
    motor = sum(np.sin(n * swing_phase(f)) / n ** 0.8 for n in range(1, 16))
    return done(band(warm(motor, 0.8) + noise(2.4) * 0.5, 90, 3600, 2) / away ** 1.3, 0.15, 0.4)


def beep():
    t = time(0.22)
    return done((np.sin(2 * np.pi * 1174.7 * t) + 0.2 * np.sin(2 * np.pi * 2349.3 * t)) * fall(t, 0.04), 0.002, 0.05)


PITCHED = {
    'keys': (keys, range(41, 82, 5)), 'felt': (felt, range(41, 86, 5)), 'bass': (bass, range(28, 53, 4)), 'sitar': (sitar, range(50, 87, 4)),
    'flute': (flute, range(60, 91, 5)), 'vibes': (vibes, range(55, 91, 6)), 'tanpura': (tanpura, (38, 45, 50)),
}
PLAIN = {
    'kick': kick, 'snare': snare, 'rim': rim, 'brush': brush, 'hat': lambda: done(metal(0.12, 7000, 0.014), 0.0005, 0.03), 'open': lambda: done(metal(0.5, 6500, 0.09), 0.0005, 0.12),
    'ride': ride, 'shaker': shaker, 'snap': snap, 'na': tabla_na, 'tin': tabla_tin, 'te': tabla_te, 'ge': tabla_ge,
    'swell': swell, 'crash': crash, 'boom': boom, 'strike': strike, 'shimmer': shimmer, 'lamp': lamp, 'key': key_press, 'coin': coin, 'flap': flap, 'servo': servo, 'latch': latch,
    'clap': clap, 'whoosh': whoosh, 'riser': riser, 'plunge': plunge, 'chirp': chirp, 'projector': projector, 'drip': drip, 'stamp': stamp, 'car': pass_by, 'beep': beep,
}


def main():
    track, places, at = [np.zeros(int(LEAD_IN * RATE))], {}, LEAD_IN
    track[0][int(CLICK_AT * RATE)] = 1.0
    track[0][int(CLICK_AT * RATE) + 1] = -1.0

    def add(x):
        nonlocal at
        place = [round(at - CLICK_AT, 4), round(len(x) / RATE, 3)]
        track.extend((x, np.zeros(int(GAP * RATE))))
        at += (len(x) + int(GAP * RATE)) / RATE
        return place

    for name, (make, notes) in PITCHED.items():
        places[name] = {note: add(make(note)) for note in notes}
    for name, make in PLAIN.items():
        places[name] = {0: add(make())}

    sound = (np.clip(np.concatenate(track), -1, 1) * 32000).astype('<i2')
    target = HOME / 'public/home/sound/band.m4a'
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        raw = Path(folder) / 'band.wav'
        with wave.open(str(raw), 'wb') as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(RATE)
            out.writeframes(sound.tobytes())
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(raw), '-c:a', 'aac', '-b:a', '88k', '-movflags', '+faststart', str(target)], check=True)
    lines = ',\n'.join(f'  {name}: {json.dumps(where).replace(chr(34), "")}' for name, where in places.items())
    (HOME / 'voyage/sound/takes.js').write_text(
        '// Made by tools/bake-sounds.py: where every sound lies in home/sound/band.m4a, in seconds after its opening click, and how long it is.\n'
        '// The number in front is the note it was made at, 0 for sounds without one.\n'
        '// The address changes with the sound, so a browser never pairs an old file with new places.\n'
        f"export const FILE = 'home/sound/band.m4a?v={hashlib.md5(target.read_bytes()).hexdigest()[:8]}';\n"
        f'export const TAKES = {{\n{lines},\n}};\n')
    print(f'{at:.0f} seconds, {target.stat().st_size / 1e6:.2f} MB, {sum(len(p) for p in places.values())} takes')


main()
