"""An original 16-bar miniature for felt keys, brushed paper, and a square wave."""

import numpy as np
from scipy.io.wavfile import write
from scipy.signal import butter, fftconvolve, sosfilt

rate = 48000
music = np.zeros((32 * rate, 2))
effects = np.zeros_like(music)
rng = np.random.default_rng(73)
tau = 2 * np.pi


def put(track, start, samples, pan=0):
    n = round(start * rate)
    block = track[n : n + len(samples)]
    block += np.outer(samples[: len(block)], np.sqrt([1 - pan, 1 + pan]))


def clock(duration):
    return np.arange(round(duration * rate)) / rate


def noise(t, lo, hi):
    bands = butter(2, [lo, hi], fs=rate, btype="bandpass", output="sos")
    return sosfilt(bands, rng.normal(size=len(t)))


def key(at, note, volume=0.1, tail=1, pan=0, bell=False):
    t = clock(2.4 * tail)
    phase = tau * 440 * 2 ** ((note - 69) / 12) * t
    attack = 1 - np.exp(-410 * t)
    strike = (0.39 if bell else 0.21) * np.exp(-12 * t) * np.sin(2.002 * phase)
    tone = np.sin(phase + strike) + 0.22 * np.sin(1.998 * phase) + 0.09 * np.sin(3.01 * phase)
    if bell:
        tone += 0.32 * np.sin(4.17 * phase) * np.exp(-9 * t)
    put(music, at, volume * attack * tone * np.exp(-3.9 * t / tail), pan)


def bass(at, note, volume, length):
    t = clock(length)
    phase = tau * (440 * 2 ** ((note - 69) / 12) * t + 0.21 * (1 - np.exp(-60 * t)))
    wave = np.sin(phase) + 0.29 * np.sin(2 * phase) + 0.19 * np.sin(3 * phase) * np.exp(-9 * t)
    env = (1 - np.exp(-120 * t)) * np.exp(-1.8 * t) * np.clip((length - t) / 0.08, 0, 1)
    put(music, at, volume * wave * env)


def beat(at, volume):
    t = clock(0.4)
    kick = np.sin(tau * (49 * t + 2.38 * (1 - np.exp(-47 * t))))
    put(music, at, volume * (kick + 0.24 * noise(t, 1300, 5500) * np.exp(-250 * t)) * np.exp(-14 * t))


def brush(at, volume, length=0.22, pan=0.12, high=False):
    t = clock(length)
    envelope = (1 - np.exp(-1800 * t)) * np.exp(-6 * t / length)
    sound = noise(t, 6400 if high else 1600, 14200)
    if not high:
        sound += 1.48 * np.sin(tau * 202 * t) * np.exp(-57 * t)
    put(music, at, volume * sound * envelope, pan)


def click(at, pan=0, size=1):
    # Paired impacts of the switch and its return spring.
    t = clock(0.18)
    for delay, strength, hz in [(0, 0.17, 428), (0.037, 0.08, 691)]:
        body = np.sin(tau * t * hz) + 0.57 * np.sin(tau * t * hz * 2.23)
        put(effects, at + delay, strength * size * 0.78 * (body + noise(t, 850, 6500)) * np.exp(-91 * t), pan)


def slide(end, duration, pan, amount):
    t = clock(duration)
    rise = np.sin(np.pi * t / duration) ** 2
    flutter = 0.84 + 0.14 * np.sin(tau * 49 * t) + 0.073 * np.sin(tau * 188 * t)
    put(
        effects,
        end - duration,
        amount * rise * flutter * (noise(t, 100, 1260) + 0.13 * noise(t, 2400, 7300)),
        pan,
    )


# The keyboard's four-note figure returns once as a game pickup, then in the logo.
chords = [
    (38, [54, 57, 61, 64]),
    (37, [52, 57, 59, 64]),
    (35, [54, 57, 61, 62]),
    (31, [50, 57, 59, 62]),
    (38, [54, 57, 61, 64]),
    (40, [55, 59, 62, 66]),
    (35, [54, 57, 61, 62]),
    (33, [52, 55, 59, 61]),
    (31, [54, 57, 59, 62]),
    (33, [52, 57, 59, 61]),
    (35, [54, 57, 61, 62]),
    (37, [52, 57, 59, 64]),
    (38, [54, 57, 61, 64]),
    (31, [50, 55, 59, 62]),
    (33, [52, 55, 59, 61]),
    (38, [54, 57, 61, 64]),
]
for i, (root, chord) in enumerate(chords):
    start = 2 * i
    level = [0.4, 0.72, 1, 1, 0.88, 0.91, 0.95, 0.84, 1, 1, 0.68, 0.71, 1, 1, 0.58, 0.67][i]
    # Slightly detuned stereo strings, with the higher harmonics dying away first.
    t = clock(3.24)
    env = (1 - np.exp(-7 * t)) * np.exp(-0.48 * t) * np.clip((3.24 - t) / 1.41, 0, 1)
    for j, note in enumerate(chord):
        freq = 440 * 2 ** ((note - 69) / 12)
        for side in [-1, 1]:
            phase = tau * (t * (freq + side * 0.48) + 0.012 * np.sin(tau * 4.8 * t + j))
            put(
                music,
                start + j * 0.016,
                level * 0.028 * env * (np.sin(phase) + 0.28 * np.sin(2 * phase)),
                side * 0.87,
            )
        key(start + j * 0.023, note, level * 0.048, 1.6, (j - 1.5) * 0.35)
    bass(start, root, level * 0.205, 1.16 if i in (0, 10, 14, 15) else 0.49)
    if i not in (0, 10, 14, 15):
        for off, pitch, vol, duration in [
            (0.75, 7, 0.114, 0.24),
            (1, 0, 0.141, 0.39),
            (1.625, 12, 0.091, 0.28),
        ]:
            bass(start + off, root + pitch, vol * level, duration)
        beat(start, level * 0.324)
        beat(start + 1, level * 0.25)
        for offset in [0.5, 1.5]:
            brush(start + offset, level * 0.068 * rng.uniform(0.71, 1.18))
        for j in range(8):
            brush(
                start + 0.25 * j + 0.011 * (j % 2),
                level * (0.027 + 0.024 * (j % 2)),
                0.129,
                -0.39 + j * 0.11,
                True,
            )
        if i % 2 == 0:
            beat(start + 1.746, 0.156 * level)
    if i in (2, 3, 6, 8, 9, 12, 13):
        for hit in [0.378, 0.87, 1.136, 1.877]:
            brush(start + hit, 0.026, 0.075, rng.uniform(0.25, 0.65), True)
        key(start + 0.38, chord[1] + 12, 0.038, 0.47, -0.49)
        key(start + 1.135, chord[2] + 12, 0.042, 0.44, 0.52)
        if i in (3, 9, 13):
            bass(start + 1.414, root + 5, 0.12, 0.14)
    if 1 < i < 14:
        for j, note in enumerate(chord):
            key(start + 0.75 + 0.012 * j, note, 0.026 * level, 0.44, 0.29)
            key(start + 1.627 + 0.009 * j, note, 0.018 * level, 0.43, -0.27)

phrases = [
    [(0, 74), (0.75, 76), (1.5, 81), (2.26, 76), (2.75, 73), (3.27, 69)],
    [(0.1, 66), (0.24, 69), (0.38, 73), (0.52, 76), (1.25, 78), (1.77, 76), (2.03, 74), (2.75, 71), (3.22, 69)],
    [(0, 74), (0.75, 76), (1.5, 81), (2.25, 79), (2.77, 78), (3.24, 76)],
    [(0, 73), (0.49, 74), (1.24, 78), (1.76, 76), (2.24, 73), (3.26, 71)],
    [(0, 71), (0.75, 74), (1.49, 81), (2.26, 76), (2.75, 73), (3.27, 69)],
    [(0, 66), (0.75, 69), (1.5, 73), (2.25, 76), (2.75, 81), (3.28, 83)],
    [(0, 86), (0.74, 81), (1.48, 78), (2.24, 74), (2.75, 71), (3.24, 74)],
    [(0.10, 69), (0.24, 73), (0.38, 76), (0.58, 81), (1.54, 76), (2.0, 74), (2.034, 81), (2.068, 86)],
]
for i, phrase in enumerate(phrases):
    for j, (off, pitch) in enumerate(phrase):
        key(
            4 * i + off,
            pitch,
            0.087 if i not in (3, 6) else 0.053,
            1.65 if i == 7 else 0.95,
            np.sin(j * 1.34) * 0.42,
            i in (0, 1, 6, 7),
        )

for at, pan in [(0.78, 0), (9.86, 0.23), (11.05, 0.36), (15.08, 0.18), (21.34, -0.31)]:
    click(at, pan, 1.45 if at < 1 else 0.94)
for at in [1.35, 3.97, 7.95, 10, 11.18, 15.86, 17.65, 19.65, 23.99, 27.96, 29.61]:
    slide(at, 0.57 if at not in (10, 11.18) else 0.23, -0.3, 0.169)
for at in [4, 28]:
    for i in range(4 if at == 4 else 3):
        slide(at + i * 0.14 + 0.22, 0.26, (i - 1.5) * 0.44, 0.125)
for at in [1.52, 17.68, 28.56, 29.59]:
    beat(at, 0.17)
    click(at, -0.12, 0.65)
for i, time in enumerate([24.92, 26.12, 27.12]):
    t = clock(0.235)
    pitch = (254 + 72 * i) * 2 ** (np.floor(t * 62) / 12)
    put(
        effects, time, 0.047 * np.sign(np.sin(tau * np.cumsum(pitch) / rate)) * np.sin(np.pi * t / 0.235) ** 1.4
    )
    if i < 2:
        for j in range(2):
            key([25.95, 26.98][i] + 0.071 * j, 83 + 3 * i + 7 * j, 0.106, 0.61, 0.44, True)

# Reverse swells rise through the front covers. Let the title arrive on its own.
for at in (4, 8, 16, 24, 28):
    t = clock(1.15)
    for pan in (-0.65, 0.65):
        air = noise(t, 700, 4500) * 0.08 * np.sin(np.pi * t * 0.8) ** 2
        low = np.sin(tau * (36 * t + 25 * t**3)) * 0.111
        put(effects, at - 1.135, (air + low) * np.clip(t**2, 0, 1) * np.clip((1.15 - t) / 0.19, 0, 1), pan)
# A short stereo room, a little tape saturation and a clean end.
for ch in (0, 1):
    t = clock(1.23)
    room = noise(t, 350, 6800) * np.exp(-5.4 * t) * (1 - np.exp(-65 * t))
    room[:1040] = 0
    room /= np.linalg.norm(room)
    music[:, ch] += 0.24 * fftconvolve(music[:, ch], room)[: len(music)]
mix = music + effects
mix *= np.minimum(1, (32 - clock(32)[:, None]) / 1.08) ** 2
mix = 0.95 * np.tanh(1.75 * mix)
peak = 20 * np.log10(np.max(np.abs(mix)))
rms = 10 * np.log10(np.mean(mix**2))
print(f"Peak {peak:.1f} dBFS, RMS {rms:.1f} dBFS")
write("tmp/film/score.wav", rate, (32767 * mix).astype("<i2"))
