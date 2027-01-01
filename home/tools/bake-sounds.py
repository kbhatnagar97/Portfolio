"""Makes every instrument and noise the home page plays, from nothing but arithmetic. No recording goes in.

python3 home/tools/bake-sounds.py        needs numpy and ffmpeg

Writes one file with all of them in a row (public/home/sound/band.m4a) and the list of where each one lies (voyage/sound/takes.js).
The file opens with a click, because browsers cut a different sliver off the front of a compressed file: the page looks for the click and counts from there.

The band is a groove band: drums and hand drums modelled as skins and shells, a log drum and a round bass, an electric piano with tines,
a plucked guitar, kalimba, marimba, a small horn section and a pad that can be held for ever. What repeats a lot comes in several takes, so no two strokes are the same.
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
GAP = 0.04  # silence between two takes, in seconds
LEAD_IN, CLICK_AT = 0.3, 0.1
BITRATE = '128k'
PAD_LOOP, PAD_EDGE = 2.0, 0.15  # the pad is one round that joins its own start, with a little of itself on both sides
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


def bump(x, centre, width, decibels):
    """Lifts or lowers the region around one frequency, as the body of an instrument does. width is in octaves."""
    f = np.fft.rfftfreq(len(x), 1 / RATE) + 1e-9
    gain = 10 ** (decibels / 20 * np.exp(-(np.log2(f / centre) / width) ** 2))
    return np.fft.irfft(np.fft.rfft(x) * gain, len(x))


def swing_phase(frequency):
    """The running angle of a tone whose pitch changes."""
    return 2 * np.pi * np.cumsum(frequency) / RATE


def warm(x, drive=1.4):
    return np.tanh(x * drive) / np.tanh(drive)


def later(x, seconds):
    """The same sound a moment later, in a frame of the same length."""
    n = int(seconds * RATE)
    return np.concatenate((np.zeros(n), x[:len(x) - n])) if n else x


def doubled(x, depth=0.0012, speed=0.7, share=0.5):
    """A second copy that wanders a little in time, which is what a chorus pedal does."""
    i = np.arange(len(x))
    away = (0.006 + depth * np.sin(2 * np.pi * speed * i / RATE)) * RATE
    return x + share * np.interp(i - away, i, x, left=0)


def done(x, attack=0.002, release=0.05, peak=0.9):
    """Soft first and last moments, and a known loudness."""
    a, r = max(2, int(attack * RATE)), int(release * RATE)
    x = x - np.mean(x)
    x[:a] *= np.linspace(0, 1, a)
    x[-r:] *= np.linspace(1, 0, r) ** 2
    return x * (peak / np.max(np.abs(x)))


def modes(parts, seconds, base=1.0, bend=None):
    """A struck skin or bar: tones that are not in tune with each other, each dying at its own speed. parts: (ratio, loudness, half life)."""
    t = time(seconds)
    angle = swing_phase(base * (bend if bend is not None else np.ones_like(t)))
    return sum(a * np.sin(r * angle + 1.3 * i) * fall(t, h) for i, (r, a, h) in enumerate(parts))


def slap_of(seconds, low, high, half, loud=1.0):
    """The hand, stick or bead that sets it off."""
    return band(noise(seconds), low, high) * fall(time(seconds), half) * loud


# ---- keys, strings, bars ----
def tines(note, hard):
    """An electric piano. A soft touch is round and bell like, a hard one barks: the harder the hammer, the more the tone bends itself."""
    f, t = hertz(note), time(2.2)
    touch = 1.0 if hard else 0.4
    lower = (262 / f) ** 0.3
    bark = (0.25 + 2.3 * touch * fall(t, 0.2 * lower)) * lower
    angle = 2 * np.pi * f * t
    bar = np.sin(angle + bark * np.sin(angle)) + (0.3 + 0.3 * touch) * np.sin(2 * angle + 0.6 * bark * np.sin(angle)) * fall(t, 0.3)
    high = 14 if 14 * f < 9000 else 7
    bell = np.sin(high * angle + 0.4 * np.sin(angle)) * fall(t, 0.045 + 0.02 * touch) * (0.22 + 0.4 * touch)
    hammer = slap_of(2.2, 150, 1200, 0.006, 0.1 + 0.22 * touch)
    x = (bar * 0.8 + bell) * (0.82 * fall(t, 0.55 * lower) + 0.18 * fall(t, 1.6)) + hammer
    return done(warm(x + 0.12 * x * x, 0.9 + 0.7 * touch), 0.002, 0.3, 0.9 if hard else 0.62)


def pad(note):
    """Many soft strings a hair apart, as one round that joins its own start so it can be held for ever."""
    f, count = hertz(note), int(PAD_LOOP * RATE)
    spectrum = np.zeros(count // 2 + 1, complex)
    for cents in (-9, -4, 0, 5, 10):
        for n in range(1, 40):
            tone = f * n * 2 ** (cents / 1200)
            if tone > 6000:
                break
            k = int(round(tone * PAD_LOOP))
            spectrum[k] += np.exp(2j * np.pi * rng.random()) / n ** 1.4 / (1 + (tone / 2600) ** 2) ** 0.5
    x = np.fft.irfft(spectrum, count)
    edge = int(PAD_EDGE * RATE)
    return np.concatenate((x[-edge:], x, x[:edge])) * (0.8 / np.max(np.abs(x)))


def small_speaker(angle, t, half):
    """Overtones of a bass note between 250 and 900 Hz. A phone cannot play the note itself, but the ear builds it from these."""
    f = np.gradient(angle) * RATE / (2 * np.pi)
    out = np.zeros_like(t)
    for n in range(3, 22):
        centre = f[-1] * n
        if 230 < centre < 950:
            out += np.sin(n * angle + n) / n ** 0.5
    return out * fall(t, half) * 0.2


def sub(note):
    """A round bass with nothing but its low end and a little warmth."""
    f, t = hertz(note), time(1.0)
    angle = swing_phase(f * (1 + 0.03 * fall(t, 0.012)))
    x = np.sin(angle) + 0.22 * np.sin(2 * angle) * fall(t, 0.25) + 0.08 * np.sin(3 * angle) * fall(t, 0.12)
    return done(warm(x * fall(t, 0.45), 1.5) + small_speaker(angle, t, 0.3) + slap_of(1.0, 200, 900, 0.004, 0.08), 0.006, 0.2)


def log_drum(note):
    """A log drum: the low wooden knock that is bass and drum at once."""
    f, t = hertz(note), time(0.8)
    angle = swing_phase(f * 2 ** (5 * fall(t, 0.011) / 12))
    hollow = np.sin(angle + 1.1 * fall(t, 0.07) * np.sin(2 * angle))
    x = hollow * fall(t, 0.24) + 0.3 * np.sin(2 * angle) * fall(t, 0.1) + 0.12 * np.sin(3.02 * angle) * fall(t, 0.05)
    return done(warm(x, 2.1) + small_speaker(angle, t, 0.2) + slap_of(0.8, 350, 2200, 0.003, 0.3), 0.002, 0.15)


def guitar(note, muted=False):
    """A clean electric guitar, picked near the bridge and heard through two pickups, with a little chorus.
    muted: the palm lies on the strings, so the note is a short dry knock with its pitch still in it."""
    seconds = 0.3 if muted else 1.0
    f, t = hertz(note), time(seconds)
    # a picked string is pulled sharp for a moment and then settles
    f = f * (1 + 0.004 * fall(t, 0.025))
    ring = (0.045 if muted else 0.5) * (330 / hertz(note)) ** 0.35
    x = np.zeros_like(t)
    for n in range(1, 60):
        stiff = n * np.sqrt(1 + 0.00012 * n * n)
        if hertz(note) * stiff > (3500 if muted else 9500):
            break
        pick, pickups = abs(np.sin(n * np.pi * 0.14)), abs(np.sin(n * np.pi * 0.23)) + 0.35 * abs(np.sin(n * np.pi * 0.09))
        for off in (0.9996, 1.0005):
            x += pick * pickups / n * np.sin(swing_phase(f * stiff * off) + n * 0.9) * fall(t, ring / n ** (1.1 if muted else 0.7))
    x = bump(band(x, 110, 5200, 2), 2400, 0.8, 5)
    plectrum = slap_of(seconds, 1800, 6500, 0.0025, 0.35 * np.max(np.abs(x))) + slap_of(seconds, 300, 1200, 0.008, (0.3 if muted else 0.08) * np.max(np.abs(x)))
    return done(doubled(warm(x / np.max(np.abs(x)) * 1.2 + plectrum, 1.1)), 0.001, 0.05 if muted else 0.2)


def kalimba(note):
    """A thumb piano: a steel tongue with one high sour overtone, a thumbnail, and a bottle top that rattles along."""
    f, t = hertz(note), time(1.1)
    x = np.sin(2 * np.pi * f * t) * fall(t, 0.36 * (523 / f) ** 0.3) + 0.12 * np.sin(2 * np.pi * 2.01 * f * t) * fall(t, 0.2)
    if 5.93 * f < 14000:
        x += 0.24 * np.sin(2 * np.pi * 5.93 * f * t) * fall(t, 0.05)
    rattle = band(np.sign(np.sin(2 * np.pi * f * t)), 3200, 9000, 2) * fall(t, 0.11) * 0.05
    return done(x + rattle + slap_of(1.1, 1600, 6000, 0.003, 0.2), 0.001, 0.25)


def marimba(note):
    """A wooden bar over a tube: the bar is tuned so its second tone lies two octaves up, and the tube makes the low ones bloom."""
    f, t = hertz(note), time(0.8)
    ring = 0.2 * (262 / f) ** 0.55
    x = np.sin(2 * np.pi * f * t) * fall(t, ring) + 0.28 * np.sin(2 * np.pi * 3.93 * f * t) * fall(t, ring * 0.3) + 0.09 * np.sin(2 * np.pi * 9.6 * f * t) * fall(t, 0.02)
    return done(x * np.minimum(1, 0.55 + t / 0.03) + slap_of(0.8, 250, 1400, 0.004, 0.22), 0.001, 0.2)


def horns(note, seconds, swells):
    """Three muted horns. A stab opens bright and closes at once, a swell grows out of breath. They start a hair apart and a hair flat, as people do:
    breath comes before the note, each scoops up into it, the shake of the lips comes late, and a stab falls off at its end."""
    f, t = hertz(note), time(seconds)
    if swells:
        loud = np.minimum(1, (t / (seconds * 0.86)) ** 1.7) * np.clip((seconds - t) / 0.12, 0, 1)
    else:
        loud = np.minimum(1, t / 0.022) * (0.5 + 0.5 * fall(t, 0.1)) * np.clip((seconds - t) / 0.11, 0, 1)
    x, air = np.zeros_like(t), np.zeros_like(t)
    for player, (cents, wait, shake) in enumerate(((-9, 0.0, 5.1), (0, 0.011, 5.6), (7, 0.024, 4.7))):
        mine = later(loud, wait) * (1, 0.85, 0.9)[player]
        scoop = -0.6 * fall(t, 0.022 + 0.008 * player)
        drop = 0 if swells else -1.6 * np.clip((t - (seconds - 0.13)) / 0.13, 0, 1) ** 2
        lips = 0.0045 * np.clip((t - 0.28) / 0.3, 0, 1) * np.sin(2 * np.pi * shake * t + player)
        angle = swing_phase(f * 2 ** ((cents / 100 + scoop + drop) / 12) * (1 + lips))
        # the louder a horn is blown, the more overtones it has
        bright, one = 1.0 + 8.5 * mine ** 1.5 + (0 if swells else 3 * fall(t, 0.04)), np.zeros_like(t)
        for n in range(1, 40):
            if f * n > 10000:
                break
            one += np.sin(n * angle + n * 0.4 + player) / n * np.exp(-(n - 1) / bright)
        x += one * mine
        air += later(slap_of(seconds, 1500, 6500, 0.03, 1.0), max(0, wait - 0.01)) + band(noise(seconds), 1800, 7000, 3) * mine
    x = x / np.max(np.abs(x)) + air / np.max(np.abs(air)) * (0.035 if swells else 0.05)
    muted = bump(band(x, 330, 7500, 2), 1500, 0.9, 7)
    return done(warm(muted / np.max(np.abs(muted)), 1.3), 0.004, 0.06)


# ---- the kit ----
def kick(hard):
    """A clean click, then a deep body that is gone before the bass needs the room."""
    t = time(0.35)
    body = np.sin(swing_phase(50 + (105 if hard else 70) * fall(t, 0.017))) * fall(t, 0.085)
    click = slap_of(0.35, 1500, 5500, 0.0018, 0.5 if hard else 0.2) + slap_of(0.35, 90, 900, 0.006, 0.25)
    return done(warm(body, 1.9 if hard else 1.4) + click, 0.0008, 0.08, 0.9 if hard else 0.6)


def rim(turn):
    """A rim and a block of wood in one: the stroke that says the clave."""
    t = time(0.12)
    tune = 1 + 0.018 * turn
    wood = sum(a * np.sin(2 * np.pi * f * tune * t + f) * fall(t, h) for f, a, h in ((835, 0.8, 0.013), (1710, 1, 0.01), (2590, 0.5, 0.006)))
    return done(wood + slap_of(0.12, 1200, 6000, 0.0025, 0.45), 0.0005, 0.03)


def claps(turn):
    """Several pairs of hands that never quite agree."""
    t = time(0.3)
    x = np.zeros_like(t)
    for wait in ((0, 0.009, 0.019, 0.028), (0, 0.007, 0.016, 0.031, 0.04))[turn]:
        x += later(slap_of(0.3, 800, 3600, 0.005, rng.uniform(0.7, 1)), wait)
    return done(warm(x + slap_of(0.3, 700, 2600, 0.045, 0.45), 1.5), 0.0005, 0.1)


def snap(turn):
    t = time(0.2)
    return done(sum(later(slap_of(0.2, 1500 + 200 * turn, 3900, 0.012), d) for d in (0, 0.007, 0.013)) + slap_of(0.2, 900, 2600, 0.04, 0.4), 0.001, 0.05)


def beads(seconds, count, spread, low, high, gourd=0.0):
    """Many small things that land one after another: a gourd in a net of beads, or seeds in a tube."""
    t, x = time(seconds), np.zeros(int(seconds * RATE))
    for at in np.sort(rng.beta(2, 3, count)) * spread:
        i, grain = int(at * RATE), rng.standard_normal(180) * fall(np.arange(180) / RATE, 0.0009) * rng.uniform(0.4, 1)
        x[i:i + 180] += grain[:len(x) - i]
    body = gourd * np.sin(2 * np.pi * 196 * t) * fall(t, 0.02)
    return band(x, low, high, 2) * fall(t, spread * 0.8) + body


def shekere(turn):
    return done(beads(0.16, (34, 26, 44)[turn], (0.035, 0.028, 0.045)[turn], 2800, 9500, (0, 0, 0.5)[turn]), 0.001, 0.04)


def shaker(turn):
    return done(beads(0.1, (30, 22, 38)[turn], (0.026, 0.018, 0.03)[turn], 5200, 12500), 0.001, 0.03)


METAL = np.array([2.0, 3.0, 4.16, 5.43, 6.79, 8.21]) * 205


def metal(seconds, low, half):
    t = time(seconds)
    plate = sum(np.sign(np.sin(2 * np.pi * f * t + i)) for i, f in enumerate(METAL))
    return band(plate * 0.3 + noise(seconds) * 0.8, low) * fall(t, half)


def snare():
    t = time(0.25)
    skin = (np.sin(2 * np.pi * 196 * t) + 0.6 * np.sin(2 * np.pi * 338 * t)) * fall(t, 0.026)
    return done(warm(skin * 0.8 + slap_of(0.25, 1300, 8500, 0.04, 0.55), 1.6), 0.001)


def bell(low):
    """A pair of iron bells, held in the hand so they do not ring long."""
    f = 587 if low else 880
    return done(modes(((1, 1, 0.09), (1.5, 0.35, 0.06), (2.71, 0.5, 0.05), (4.18, 0.3, 0.03), (5.4, 0.15, 0.02)), 0.25, f) + slap_of(0.25, 2000, 8000, 0.002, 0.3), 0.0005, 0.06)


# ---- hand drums: a skin over a shell. The hand decides which of the skin's tones are let out ----
def skin_bend(seconds, by, half):
    return 1 + by * fall(time(seconds), half)


def conga(f, turn, ring):
    """An open tone: the whole skin sings."""
    tune = f * (1 + 0.006 * turn)
    x = modes(((1, 1, ring), (1.66, 0.42, ring * 0.6), (2.0, 0.3, ring * 0.5), (2.44, 0.2, ring * 0.35), (2.92, 0.1, ring * 0.25)), 0.42, tune, skin_bend(0.42, 0.05, 0.012))
    return done(warm(x, 1.2) + slap_of(0.42, 400, 3000, 0.004, 0.5 - 0.1 * turn), 0.0008, 0.1)


def conga_slap(turn):
    """A slap: fingers pin the skin, so only its high tones jump out."""
    x = modes(((1, 0.18, 0.02), (2.44, 0.8, 0.03), (3.1, 1, 0.025), (3.9, 0.6, 0.018), (5.2, 0.3, 0.012)), 0.25, 233 * (1 + 0.01 * turn))
    return done(x + slap_of(0.25, 1500, 6500, 0.005, 0.9), 0.0004, 0.06)


def conga_tip(turn):
    """Heel and fingertips, the quiet strokes that keep the time."""
    x = modes(((0.92, 1, 0.022), (1.66, 0.3, 0.012)), 0.12, 233 * (1 - 0.03 * turn))
    return done(x + slap_of(0.12, 300, 1600 + 500 * turn, 0.006, 0.8), 0.001, 0.03)


def talking_drum(start, end):
    """A drum held under the arm: a squeeze pulls the cords and the note bends while it sounds."""
    t = time(0.45)
    bend = start + (end - start) * np.clip(t / 0.17, 0, 1) ** 0.8 + 18 * fall(t, 0.006)
    x = modes(((1, 1, 0.12), (1.51, 0.5, 0.08), (2.1, 0.28, 0.05), (2.9, 0.12, 0.03)), 0.45, 1.0, bend)
    return done(warm(x, 1.4) + slap_of(0.45, 1000, 5000, 0.003, 0.5), 0.0006, 0.1)


def djembe(kind, turn=0):
    """A goblet drum. bass: the palm in the middle. tone: fingers at the edge. slap: the same, let fly."""
    if kind == 'bass':
        return done(warm(modes(((1, 1, 0.13), (2.3, 0.2, 0.04)), 0.4, 74, skin_bend(0.4, 0.35, 0.01)), 1.5) + slap_of(0.4, 150, 900, 0.008, 0.3), 0.001, 0.1)
    if kind == 'tone':
        return done(modes(((1, 1, 0.075), (1.59, 0.5, 0.05), (2.14, 0.3, 0.04), (2.65, 0.16, 0.03)), 0.3, 312 * (1 + 0.008 * turn), skin_bend(0.3, 0.04, 0.01)) + slap_of(0.3, 500, 3500, 0.004, 0.5), 0.0006, 0.08)
    return done(modes(((1, 0.2, 0.02), (2.65, 0.7, 0.03), (3.5, 1, 0.028), (4.6, 0.6, 0.02)), 0.25, 312) + slap_of(0.25, 2000, 8000, 0.004, 1.0), 0.0004, 0.06)


# ---- what the pictures sound like ----
def swell():
    return done(metal(1.9, 3600, 0.42)[::-1].copy() + band(noise(1.9), 2400, 9000)[::-1] * fall(time(1.9), 0.35)[::-1] * 0.4, 0.2, 0.02)


def crash():
    t = time(1.8)
    return done(metal(1.8, 2600, 0.36) + band(noise(1.8), 1800, 11000) * fall(t, 0.4) * 0.4, 0.001, 0.6)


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


def crowd_clap():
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


# ---- the list. Instruments with a pitch are made every few notes and bent to the ones between ----
PITCHED = {
    'rhodes': (lambda note: tines(note, False), range(48, 79, 6)), 'bark': (lambda note: tines(note, True), range(48, 79, 6)),
    'pad': (pad, range(48, 73, 6)), 'sub': (sub, range(28, 49, 4)), 'log': (log_drum, range(28, 53, 4)),
    'guitar': (guitar, range(52, 85, 4)), 'chuck': (lambda note: guitar(note, True), range(64, 89, 8)), 'kalimba': (kalimba, range(60, 91, 5)), 'marimba': (marimba, range(48, 84, 5)),
    'horns': (lambda note: horns(note, 0.6, False), range(57, 78, 4)), 'brass': (lambda note: horns(note, 1.4, True), range(57, 78, 5)),
}
# Drums that are struck again and again come in several takes, and the page goes round them
TURNS = {
    'kick': [lambda: kick(True), lambda: kick(False)], 'rim': [lambda: rim(0), lambda: rim(1)], 'claps': [lambda: claps(0), lambda: claps(1)], 'snap': [lambda: snap(0), lambda: snap(1)],
    'shekere': [lambda: shekere(0), lambda: shekere(1), lambda: shekere(2)], 'shaker': [lambda: shaker(0), lambda: shaker(1), lambda: shaker(2)],
    'hat': [lambda: done(metal(0.08, 7000, 0.012), 0.0005, 0.02), lambda: done(metal(0.08, 7600, 0.01), 0.0005, 0.02)],
    'conga': [lambda: conga(233, 0, 0.11), lambda: conga(233, 1, 0.1)], 'tumba': [lambda: conga(156, 0, 0.15), lambda: conga(156, 1, 0.14)],
    'slap': [lambda: conga_slap(0), lambda: conga_slap(1)], 'tip': [lambda: conga_tip(0), lambda: conga_tip(1)], 'djembe': [lambda: djembe('tone', 0), lambda: djembe('tone', 1)],
}
PLAIN = {
    'openhat': lambda: done(metal(0.35, 6500, 0.07), 0.0005, 0.1), 'snare': snare, 'bell': lambda: bell(False), 'bellLow': lambda: bell(True),
    'talkLow': lambda: talking_drum(108, 102), 'talkUp': lambda: talking_drum(112, 168), 'talkHigh': lambda: talking_drum(172, 166), 'talkDown': lambda: talking_drum(168, 114),
    'djun': lambda: djembe('bass'), 'djslap': lambda: djembe('slap'),
    'swell': swell, 'crash': crash, 'boom': boom, 'strike': strike, 'shimmer': shimmer, 'lamp': lamp, 'key': key_press, 'coin': coin, 'flap': flap, 'servo': servo, 'latch': latch,
    'clap': crowd_clap, 'whoosh': whoosh, 'riser': riser, 'plunge': plunge, 'chirp': chirp, 'projector': projector, 'drip': drip, 'stamp': stamp, 'car': pass_by, 'beep': beep,
}


def encode(raw, target):
    """Apple's own encoder keeps the first moment of a drum sharper. Where it is missing, the one every ffmpeg has."""
    for codec in ('aac_at', 'aac'):
        if subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(raw), '-c:a', codec, '-b:a', BITRATE, '-movflags', '+faststart', str(target)]).returncode == 0:
            return
    raise SystemExit('ffmpeg could not write the sound file')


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
    for name, makers in TURNS.items():
        places[name] = {turn: add(make()) for turn, make in enumerate(makers)}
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
        encode(raw, target)
    lines = ',\n'.join(f'  {name}: {json.dumps(where).replace(chr(34), "")}' for name, where in places.items())
    (HOME / 'voyage/sound/takes.js').write_text(
        '// Made by tools/bake-sounds.py: where every sound lies in home/sound/band.m4a, in seconds after its opening click, and how long it is.\n'
        '// The number in front is the note it was made at. For drums it counts the takes of the same stroke.\n'
        '// The address changes with the sound, so a browser never pairs an old file with new places.\n'
        f"export const FILE = 'home/sound/band.m4a?v={hashlib.md5(target.read_bytes()).hexdigest()[:8]}';\n"
        f'export const PAD_ROUND = [{PAD_EDGE}, {PAD_LOOP}]; // where the pad\'s endless round begins inside its take, and how long it is\n'
        f'export const TAKES = {{\n{lines},\n}};\n')
    print(f'{at:.0f} seconds, {target.stat().st_size / 1e6:.2f} MB, {sum(len(p) for p in places.values())} takes')


main()
