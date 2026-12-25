"""Pocket. Sixteen bars at 120 BPM for Postrove.

Run from the repository root. All instruments, record scratches and mechanical
sounds are synthesized here. The two-bar demonstration uses the same hi-hat
patch as the record, without a room return or any other instruments than a pulse.
"""

import numpy as np
from scipy.io.wavfile import write
from scipy.interpolate import PchipInterpolator
from scipy.signal import butter, fftconvolve, iirpeak, lfilter, sosfilt

sr, tau = 48000, 2 * np.pi
rng = np.random.default_rng(9358)
drums = np.zeros((sr * 32, 2))
band, room = np.zeros_like(drums), np.zeros_like(drums)
duck = np.ones(len(drums))


def clock(seconds):
    return np.arange(round(seconds * sr)) / sr


def rms(x):
    return np.sqrt(np.mean(x * x))


def window(t, attack=.002, release=.018):
    return (1 - np.exp(-t / attack)) * np.minimum(1, (t[-1] - t) / release)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def filter_band(x, lo, hi):
    return sosfilt(butter(2, [lo, hi], fs=sr, btype='band', output='sos'), x)


def noise(t, lo, hi):
    x = filter_band(rng.standard_normal(len(t)), lo, hi)
    return x / rms(x)


def mode(x, frequency, width):
    return lfilter(*iirpeak(frequency, frequency / width, fs=sr), x)


def hit(at, wave, level, pan=0, send=.14, bus=band):
    # Level measures the front of the sound. Preserve the decay and crest.
    start = round(at * sr)
    end = start + len(wave)
    frame = np.outer(wave, np.sqrt([1 - pan, 1 + pan])) * (level / rms(wave[:2400]))
    bus[start:end] += frame
    if send:
        room[start:end] += send * frame


def kick(at, strength=1, dry=False):
    t = clock(.41)
    phase = tau * (49 * t + 2.17 * (1 - np.exp(-48*t)) + .8 * (1 - np.exp(-420*t)))
    skin = np.sin(phase) + .2 * np.sin(1.99*phase + .45) * np.exp(-20*t)
    beater = noise(t, 900, 6400) * .22 * np.exp(-310*t)
    body = np.tanh(1.55*skin) * np.exp(-10*t)
    hit(at, (body + beater) * window(t, .0002), .385*strength, 0, 0 if dry else .045, drums)
    gain = 1 - (.64 if at>=20 else .52) * strength * np.exp(-12*t)
    i = round(at * sr)
    duck[i:i+len(t)] *= gain


def snare(at, strength=1, dry=False):
    t = clock(.32)
    phase = tau * (183*t + .99 * (1 - np.exp(-61*t)))
    body = (np.sin(phase) + .51*np.sin(1.73*phase)) * np.exp(-34*t)
    wire = noise(t, 950, 9200)
    skin = noise(t, 400, 2400)
    rattle = (wire + .5*skin) * np.exp(-19*t)
    # Three loose handclaps just behind the snare.
    clap = sum(np.where(t > d, np.exp(-(t-d)*135), 0) for d in [.005, .014, .026])
    out = body + .47*rattle + .38*skin*clap
    hit(at, np.tanh(1.4*out)*window(t, .00015), .237*strength, -.03, 0 if dry else .26, drums)


def hat(at, strength=1, opened=False, dry=False):
    t = clock(.198 if opened else .099)
    # Two inharmonic plates, the pedal closing, then the sand of the wash.
    bronze = sum(np.sin(tau*f*t + rng.uniform(0, tau)) for f in
                 [3951, 4910, 6177, 6530, 7333, 7639, 8925, 9500, 10133, 12811])
    edge = .1 * bronze + .69*noise(t, 5230, 13800)
    pedal = .5*noise(t, 2350, 8150) * np.exp(-155*t)
    env = np.exp(-t * (15 if opened else 47)) * window(t, .00013, .011)
    hit(at, (edge + pedal)*env, .069*strength, .13, 0 if dry else .09, drums)


def rim(at, pan, strength):
    t = clock(.127)
    wood = sum(a*np.sin(tau*t*f) for f, a in [(814, 1), (1380, .57), (1982, .65)])
    x = (wood+.72*noise(t, 940, 5400)) * np.exp(-65*t) * window(t, .00016)
    hit(at, x, .053*strength, pan, .26, drums)


def groove(at, count=16, swung=False, level=1, dry=False):
    # Each 250 ms pair stays on the grid. Shift only its second stroke.
    second = .25 * (.58 if swung else .50)
    for step in range(count):
        pair, off = divmod(step, 2)
        velocity = .52 if swung and off else 1
        full_band = swung and not dry
        hat(
            at + .25 * pair + second * off,
            level * velocity * (1.18 if full_band else 1),
            opened=full_band and step in (2, 10),
            dry=dry,
        )


def pocket(at, dry=False, level=1):
    for step in [0, 6, 8, 14]:
        kick(at + step/8, level * (.86 if step==6 else 1), dry)
    for step in [4, 12]:
        snare(at + step/8, level, dry)


def string(t, note, bend, pick, bridge, decay):
    # Pluck and pickup positions independently null partials on the string.
    phase = tau * np.cumsum(hz(note + bend)) / sr
    out = np.zeros(len(t))
    for n in range(1, 23):
        if n*hz(note) > 14000:
            break
        gain = np.sin(n*np.pi*pick)*np.sin(n*np.pi*bridge) / n**1.45
        out += gain*np.sin(phase*n*(1 + .00007*n*n)) * np.exp(-(decay + .20*n*n)*t)
    return out


def bass(at, note, length, strength=1, slide=0):
    t = clock(length)
    bend = .55*np.exp(-78*t) + slide*np.exp(-28*t)
    slap = 12 <= at < 16 or at >= 20
    pluck = string(t, note, bend, rng.uniform(.095, .17) if slap else .235, .24, 1.5)
    amp = np.tanh(pluck * (6.8 if slap else 3.1)) + .57*np.sin(tau*np.cumsum(hz(note+bend))/sr)
    if slap:
        fuzz = np.tanh(8*filter_band(pluck, 170, 2900))
        amp += .46*filter_band(fuzz, 130, 3300) + .31*mode(fuzz, 893, 510)
        strength *= 1.12
    touch = .29 * noise(t, 700, 4700) * np.exp(-210*t)
    hit(at, (amp+touch)*window(t, .0011, .028), .203*strength, 0, .025)


# Rootless Rhodes voicings. A chromatic turnaround leads back to G minor.
GM, C13, EB, D7 = [53, 57, 58, 62], [52, 58, 62, 69], [55, 58, 62, 65], [54, 60, 65, 69]


def keys(at, chord, length, strength=1, pan=-.24):
    for j, note in enumerate(chord):
        t = clock(length)
        phi = tau*hz(note + rng.uniform(-.03, .03))*t
        bark = (.21+.53*strength)*np.exp(-12*t)*np.sin(2.001*phi)
        tine = (np.sin(phi + bark) + .27*np.sin(2*phi)
                + .14*np.sin(5.04*phi)*np.exp(-14*t))
        pickup = np.tanh(1.6*tine + .13) - np.tanh(.13)
        tremolo = 1 + .088*np.sin(tau*5.7*(t+at))
        out = pickup*tremolo*np.exp(-2.9*t)*window(t, .0015, .035)
        hit(at+.0041*j, out, strength*.059*rng.uniform(.86, 1.10), pan+.095*j, .22)


def guitar(at, note, length, strength, pan, bend=.19):
    t = clock(length)
    fret = bend*np.exp(-45*t) + .08*np.sin(tau*6*t)
    pluck = string(t, note, fret, .19, .12, 4)
    touch = .15*noise(t, 780, 4300)*np.exp(-86*t)
    tone = np.tanh(10.5*pluck + touch)
    sweep = 1 - np.exp(-32*t)
    wah = (1-sweep)*mode(tone, 2600, 800) + sweep*mode(tone, 1030, 580)
    amp = np.tanh(1.8*(tone*.28 + wah)) + .28*mode(tone, 2200, 1300)
    out = filter_band(amp, 180, 6000)*window(t, .0005, .015)
    hit(at, out, .063*strength, pan, .21)
    hit(at+.018, out, .020*strength, -pan, .16)


def chank(at, chord, length=.11, strength=1, pan=.58):
    # Play the close upper voices as a quick muted upstroke.
    shape = [chord[2], chord[3], chord[0]+12] if chord is GM else [chord[1], chord[3], chord[2]+12]
    for j, note in enumerate(reversed(shape)):
        guitar(at+.007*j, note, length, strength*rng.uniform(.75, 1.05), pan)


def mouth(note, duration, slide=0, vowel=0):
    # Uneven glottal closures, changing vocal tract and a breath at the lips.
    t = clock(duration)
    bend = slide*np.exp(-t*31) + .26*np.sin(tau*5.65*t)*np.minimum(1, t*7)
    bend -= 2.4*np.maximum(0, (t-duration+.038)/.038)**2
    phase = np.cumsum(hz(note+bend) * (1 + .008*noise(t, 14, 82))) / sr % 1
    throat = np.where(phase < .51, np.sin(np.pi*phase/.51),
              np.where(phase<.68, -3*np.sin(np.pi*(phase-.51)/.17), 0))
    throat += .16*noise(t, 250, 5600)

    def tract(peaks):
        x = throat
        for f, bw in zip(peaks, [121, 146, 206, 233, 281]):
            r = np.exp(-np.pi*bw/sr)
            x = lfilter([1-r], [1, -2*r*np.cos(tau*f/sr), r*r], x)
        x = x + 18*np.diff(x, prepend=0)
        return x/rms(x)

    shapes = [(432, 936, 2396, 3488, 4330), (840, 1335, 2655, 3710, 4540),
              (370, 2122, 2835, 3500, 4400), (643, 1720, 2570, 3620, 4550)]
    a, b = [(0, 1), (1, 2), (2, 1), (3, 0)][vowel]
    ramp = np.minimum(1, t/min(.14, .63*duration))
    blend = .5-.5*np.cos(np.pi*ramp)
    voiced = tract(shapes[a])*(1-blend) + tract(shapes[b])*blend
    hiss = noise(t, 2800, 5400) * (.054 + .31*np.exp(-108*t))
    out = np.tanh(voiced*.91) + hiss
    return out * window(t, .003, .029) * np.exp(-1.92*t)


def hook(at, note, length, strength=1, bend=-.6, vowel=0, pan=0):
    a = mouth(note, length, bend, vowel)
    hit(at, a, .112*strength, pan-.19, .3)
    hit(at+.012, mouth(note-11.9, length, bend, vowel), .073*strength, pan+.41, .21)
    hit(at+.375, a, .026*strength, -.56, .13)


def spin(at, seconds, pitch, cuts):
    # A record scrub under a crossfader. Silence the sample as the disc stops.
    sample = mouth(pitch, .48, -3)
    t = clock(seconds)
    sample += .11*noise(clock(.48), 600, 4600)
    path = PchipInterpolator(np.linspace(0, seconds, len(cuts)), cuts)
    gain = np.minimum(1, np.abs(path.derivative()(t))*2.5)
    out = np.interp(path(t)*sr, np.arange(len(sample)), sample)
    hit(at, out * gain*window(t, .004, .029), .084, -.22, .19)


def strings(at, note, duration, slide, pan):
    # Bowed pickups, slightly scattered in time and vibrato.
    for i in range(4):
        t = clock(duration)
        move = slide*np.exp(-t*12) + .19*np.sin(tau*rng.uniform(5, 6.7)*t + i)
        phi = tau*np.cumsum(hz(note + move + rng.uniform(-.13, .13))) / sr
        bow = sum(np.sin(phi*n) / (n**1.16) for n in range(1, 14))
        body = bow + mode(bow, 2200, 1200) + .074*noise(t, 1800, 6500)
        hit(at+i*.009, body*window(t, .019, .072), .018, pan*(-1)**i, .38)


def switch(at, weight, pan):
    # Finger, housing, bottom-out, spring return. Two different materials.
    for delay, pitch, level in [(0, 301, .98), (.006, 766, .71), (.071, 1350, .46)]:
        t = clock(.093)
        impact = noise(t, 810, 7100)*np.exp(-365*t)
        shell = sum(np.sin(tau*f*pitch*t) for f in (1, 2.36, 4.69))
        snap = impact + shell*.65*np.exp(-170*t)
        hit(at+delay, snap*window(t, .00007), .047*weight*level, pan, .11, drums)


def paper(at, length, sign):
    # Thin sheets break into many small, irregular flexes under the fingers.
    for i in range(6):
        t = clock(.085)
        pulses = (rng.random(len(t)) < .006) * rng.standard_normal(len(t))
        grain = mode(pulses, rng.uniform(1100, 4400), 1700)
        body = (.67*noise(t, 430, 3300) + .56*grain/rms(grain)) * np.exp(-50*t)
        hit(at+length*(i/6)**1.5, body*window(t, .0002), .046*(1-.09*i), sign*(i/5-.5), .14, drums)


# 0–4. The record sticks. The last sixteenth loses speed under a fingertip.
pocket(0, dry=True)
groove(0, dry=True)
t = clock(.125)
i = round(1.875*sr)
for ch in range(2):
    stop = np.interp(sr*t*(1-t/.25), np.arange(len(t)), drums[i:i+len(t), ch])
    drums[i:i+len(t), ch] = stop * window(t, .0001, .026)
drums[2*sr:4*sr] = 0
spin(2.48, .41, 62, [.38, .27, .10, .025, .103, .14, .065])
switch(2, 1.12, .18)
switch(3, .82, -.19)
switch(5.875, 1.27, .32)
switch(8.5, 1.04, -.31)
switch(11.5, .86, .43)
paper(12, .22, 1)
paper(14, .34, -1)
chank(3.375, D7, .10, .91)
rim(3.5, .5, 1.1)
spin(3.61, .32, 65, [.035, .12, .027, .20, .27])

# 4–8. Wurlitzer and guitar trade sixteenths over a half-empty drum part.
for at, chord, root in [(4, GM, 31), (6, C13, 36)]:
    kick(at, .91)
    kick(at+.75, .74)
    snare(at+.5, .80)
    snare(at+1.5, .86)
    for j in (0, 2, 3, 5, 7, 8, 10, 11, 13, 14):
        hat(at+j/8, .56)
    keys(at, chord, .31)
    keys(at+.757, chord, .16, .86)
    keys(at+1.132, chord, .27, .89)
    chank(at+.37, chord)
    chank(at+1.625, chord, .086, .71)
    bass(at+.005, root, .31, .87)
    bass(at+.88, root+12, .18, .63)
    bass(at+1.25, root, .29, .8)
guitar(4.88, 62, .18, 1.85, .28, -2)
guitar(5.25, 65, .21, 1.62, .15, 1)
guitar(5.755, 67, .30, 1.58, .27, -1)
bass(7.707, 37, .09, .61)
bass(7.873, 38, .10, .58)

# 8–12. Four replies: voice, muted guitar, tines, bowed strings.
for j, (root, chord) in enumerate([(31, GM), (36, C13), (39, EB), (38, D7)]):
    a = 8+j
    kick(a, .82)
    snare(a+.5, .37 if j in (0, 3) else .69)
    bass(a, root, .28, .92, -2.1)
    keys(a, chord, .12, .77)
    rim(a+.626, (-1)**j*.52, .84)
    hat(a+.25, .66)
    hat(a+.75, .61)
hook(8, 67, .21, .92, -4, 2, pan=-.34)
hook(8.375, 65, .10, .68, 1, pan=-.3)
chank(9, C13, .18, 1.66, .41)
chank(9.244, C13, .079, 1.1, .46)
chank(9.623, C13, .098, .86, .37)
keys(10, [67, 70, 74, 77], .34, 1.15, -.49)
keys(10.62, [65, 67, 70, 74], .15, .85, -.27)
strings(11, 78, .37, 3, .7)
strings(11.25, 77, .14, 1, .4)
strings(11.69, 74, .23, 3, .75)

# 12–16. Pull the part apart, then leave only the clock.
for at, chord, root in [(12, GM, 31), (14, C13, 36)]:
    pocket(at, level=.8)
    groove(at, level=.68)
    keys(at+.13, chord, .32, .86)
    keys(at+.88, chord, .13, .92)
    chank(at+.62, chord, .13, 1.02)
    bass(at, root, .51, .81)
    bass(at+.745, root+10, .109, .62)
    bass(at+1, root, .31, .89, 2.4)
bass(13.304, 43, .12, .87, 3)
bass(13.493, 41, .16, .96, -2)
bass(13.718, 38, .21, .83, 2)
chank(13.744, GM, .144, .81, -.7)
strings(14.25, 76, .33, -2, .56)
strings(14.651, 79, .18, -2, .55)
strings(14.89, 81, .38, -3, .6)
chank(14.88, C13, .11, .97)
keys(15.25, D7, .16, .94)
spin(15.48, .43, 65, [.03, .27, .11, .045, .17, .38])

# 16–20. The A/B test: 125/125 ms, then 145/105 ms. No room or pump.
drums[16*sr:] = 0
for start, length, swing in [(16, 16, False), (18, 14, True)]:
    groove(start, length, swing, dry=True)
    for i in range(4):
        t = clock(.15)
        pulse = (np.sin(tau*61*t)+.41*np.sin(tau*122*t))*np.exp(-27*t)*window(t, .001)
        hit(start+i*.5, pulse, .165, 0, 0, drums)

# 20–28. Same kick and snare grid as bar one, only the hats move.
for j, chord in enumerate([GM, C13, EB, D7]):
    a = 20+2*j
    pocket(a)
    groove(a, swung=True)
    for x in [.396, .89, 1.661]:
        rim(a+x, .4 if j%2 else -.51, .89)
    for x, d, v in [(0, .2, 1.03), (.756, .14, .78), (1.148, .23, .88)]:
        keys(a+x, chord, d, v)
    for x in [.143, .64, 1.39, 1.748]:
        chank(a+x, chord, .076 if x<1 else .13, .94 if x<1 else 1.03, (-1)**j*.66)
    snare(a+1.375, .24)

for j, notes in enumerate([
    [
        (0, 31, .33, 0), (.39, 43, .13, -3), (.75, 41, .12, 0), (.90, 43, .12, 0),
        (1, 31, .33, 2), (1.50, 34, .11, 0), (1.66, 35, .22, 0)
    ],
    [
        (0, 36, .17, 0), (.247, 36, .10, 0), (.399, 48, .13, -3), (.753, 46, .15, 0),
        (1.01, 36, .46, 2), (1.65, 34, .19, 0), (1.89, 38, .09, 0)
    ],
    [
        (0, 39, .52, -2), (.65, 39, .11, 0), (.89, 46, .14, -1),
        (1.14, 39, .33, 0), (1.64, 46, .12, 0), (1.76, 45, .12, 0)
    ],
    [
        (0, 38, .31, -2), (.40, 50, .14, 0), (.75, 36, .13, 0), (.90, 38, .28, 2),
        (1.4, 33, .11, 0), (1.64, 36, .12, 0), (1.77, 38, .18, -1)
    ],
]):
    for x, n, d, slide in notes:
        bass(20+2*j+x, n, d, 1 if n<41 else .78, slide)

# A three-note scoop answered in the lower register.
for x, note, length, bend in [
    (0, 62, .25, -2.4), (.395, 65, .17, .7), (.647, 67, .39, -1.3),
    (1.14, 70, .125, -1), (1.39, 69, .10, .5), (1.65, 67, .26, 1),
    (2.25, 64, .22, -.8), (2.65, 62, .13, .5), (2.88, 60, .32, .87),
    (3.39, 55, .14, -2.3), (3.64, 57, .13, .83), (3.79, 58, .18, -.82),
    (4, 62, .28, -2.6), (4.395, 65, .17, .7), (4.647, 67, .40, -1.5),
    (5.14, 70, .13, -2), (5.397, 74, .32, -1), (5.756, 70, .19, 2),
    (6, 69, .37, 1.1), (6.646, 66, .12, .9), (6.89, 65, .13, 1),
    (7.14, 62, .33, .66), (7.64, 60, .13, -1), (7.79, 57, .19, .5),
]:
    hook(20+x, note, length, 1.06, bend, vowel=int(x*4)%4)
for x, n, d in [(0, 74, .22), (.395, 77, .15), (.647, 79, .50), (2.61, 76, .36),
              (3.5, 72, .28), (3.79, 74, .23), (4, 82, .41), (4.645, 79, .52),
              (5.399, 86, .39), (6, 81, .56), (6.647, 78, .21), (7.14, 74, .53)]:
    strings(20+x, n, d, -2.2, .89)
for x, n in [(1.65, 67), (2.25, 64), (3.39, 60), (3.64, 62), (5.14, 70), (6.65, 66), (7.14, 62)]:
    guitar(20+x, n, .22, 1.21, -.57, -1.7)

# 28–32. Drop the needle back on the three-note identity and let it breathe.
spin(28, .56, 62, [.04, .15, .30, .07, .02, .14, .22, .35])
rim(28.645, -.25, .83)
chank(28.75, D7, .1, .92)
for a, n in [(29, 62), (29.395, 65), (29.647, 67)]:
    hook(a, n, .21 if a<29.6 else .47, .97, -2)
    keys(a, [n-12, n-5, n+7], .11, .72)
kick(29, .69)
bass(29, 38, .21, .8)
rim(29.397, .19, .83)
bass(29.649, 31, 1.02, 1.09, -2)
kick(29.649, .97)
keys(29.652, [53, 57, 58, 62, 67], 1.87, 1.0)
chank(29.655, GM, .6, 1)
keys(30.15, [64, 67, 74], 1.22, .56, .18)

# The room is fed by the instruments, not the teaching solo. Tape bus saturation.
mix = drums + band*duck[:, None]
for ch in range(2):
    t = clock(.93)
    impulse = noise(t, 250, 7300) * np.exp(-7*t) * (1-np.exp(-36*t))
    impulse[:int(sr*.014)] = 0
    impulse /= np.linalg.norm(impulse)
    reflection = fftconvolve(room[:, ch], impulse)[:len(mix)]
    reflection[16*sr:20*sr] = 0
    mix[:, ch] += reflection
mix = sosfilt(butter(2, 25, fs=sr, btype='highpass', output='sos'), mix, axis=0)
# Open up the stereo field on the drop. The centered kick and bass stay put.
width = np.interp(
    clock(32),
    [0, 2, 2.1, 15.9, 16, 19.75, 20, 27.95, 28.20, 29, 29.64, 32],
    [0, 0, .27, .27, 0, 0, .78, .78, .30, .3, .59, .59],
)
side = (mix[:, 0] - mix[:, 1]) * .5
spread = width * sosfilt(butter(2, 210, fs=sr, btype="highpass", output="sos"), side)
mix[:, 0] += spread
mix[:, 1] -= spread
mix = .781 * np.tanh(1.31 * mix)
# Leave the final eighth of the demonstration completely clear, even after FX.
for edge in [16, 19.75, 32]:
    span = .027 if edge!=32 else .56
    mix[round((edge-span)*sr):round(edge*sr)] *= np.linspace(1, 0, round(span*sr))[:, None]
mix[round(19.75*sr):20*sr] = 0
print(f'Peak {20*np.log10(np.max(np.abs(mix))):.2f} dBFS, RMS {20*np.log10(rms(mix)):.2f} dBFS')
write('tmp/film/score.wav', sr, np.rint(32767*mix).astype('<i2'))
