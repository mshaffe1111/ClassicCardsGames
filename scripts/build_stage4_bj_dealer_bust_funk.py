"""
Rebuild blackjack_dealer_bust.mp3 into a NON-BRASS joyful live Funk slap-bass & electric
rhythm-guitar groove chord + heavy 14g clay-chip payout cascade + warm wooden table knock!
Eliminates the last brass-timbre duplication beside blackjack_natural_21.mp3.
Atomic write via C: temp -> os.replace().
"""
import os, subprocess, tempfile
import numpy as np
from scipy import signal
from scipy.io import wavfile

REPO = r'c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames'
CACHE = os.path.join(REPO, 'artifacts', 'chamber-audio-cache')
FUNK_SRC = os.path.join(CACHE, 'stage4_eclectic', '19_funk_make_funk.mp3')
OUT_PATH = os.path.join(REPO, 'public', 'audio', 'sfx', 'blackjack_dealer_bust.mp3')
CHIP_SWEEP = os.path.join(REPO, 'public', 'audio', 'sfx', 'chip_pot_sweep.mp3')
CHIP_SPLASH = os.path.join(REPO, 'public', 'audio', 'sfx', 'chip_splash.mp3')
SR = 44100

def load_stereo(path, start_s=0.0, dur_s=None):
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tf:
        tmp = tf.name
    try:
        cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error']
        if start_s > 0:
            cmd += ['-ss', f'{start_s:.3f}']
        cmd += ['-i', path]
        if dur_s is not None:
            cmd += ['-t', f'{dur_s:.3f}']
        cmd += ['-ar', str(SR), '-ac', '2', '-c:a', 'pcm_f32le', tmp]
        subprocess.run(cmd, check=True)
        _, x = wavfile.read(tmp)
        x = x.astype(np.float32)
        if x.ndim == 1:
            x = np.column_stack([x, x])
        return x
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)

def bq_hp(x, fc, order=2):
    sos = signal.butter(order, fc / (SR / 2), btype='highpass', output='sos')
    return signal.sosfilt(sos, x, axis=0)

def bq_lp(x, fc, order=2):
    sos = signal.butter(order, fc / (SR / 2), btype='lowpass', output='sos')
    return signal.sosfilt(sos, x, axis=0)

def rms_db(x):
    return 20.0 * np.log10(np.sqrt(np.mean(x**2)) + 1e-12)

def phone_rms_db(x):
    sos = signal.butter(4, [250 / (SR/2), 4500 / (SR/2)], btype='bandpass', output='sos')
    y = signal.sosfilt(sos, x, axis=0)
    return rms_db(y)

# Scan 19_funk_make_funk.mp3 for crisp percussive slap-bass + rhythm guitar groove hit
funk_scan = load_stereo(FUNK_SRC, 0.0, 28.0)
# Take a clean upbeat funky groove phrase starting right on a tight downbeat transient
# Let's inspect candidate downbeats between 10s and 24s where bass+guitar kick in cleanly
seg = load_stereo(FUNK_SRC, 13.80, 3.0)
# Find crispest local attack peak in first 0.6s for <4ms onset alignment
mono = np.mean(seg, axis=1)
env = np.abs(mono)
win = int(0.012 * SR)
# Search for high-energy transient burst
best_i = 0
best_score = -1.0
for i in range(int(0.02*SR), int(0.90*SR), int(0.004*SR)):
    pre = np.sqrt(np.mean(mono[max(0, i-int(0.025*SR)):i]**2) + 1e-12)
    post = np.sqrt(np.mean(mono[i:i+int(0.035*SR)]**2) + 1e-12)
    score = (post - pre) * (post ** 0.5)
    if score > best_score:
        best_score = score
        best_i = i

# Back up 2ms before transient so onset is <4ms crisp!
start_i = max(0, best_i - int(0.002 * SR))
dur_n = int(1.68 * SR)
groove = seg[start_i:start_i + dur_n].copy()
if len(groove) < dur_n:
    groove = np.pad(groove, ((0, dur_n - len(groove)), (0, 0)))

# Shape groove: punchy open studio funk, gentle HPF 75Hz + air LPF 13.5kHz, smooth musical decay
groove = bq_hp(groove, 75.0, 2)
groove = bq_lp(groove, 13500.0, 2)
t = np.arange(dur_n) / SR
fade_in = np.clip(t / 0.003, 0.0, 1.0)
fade_out = np.where(t < 1.05, 1.0, np.clip((1.68 - t) / 0.63, 0.0, 1.0) ** 1.65)
groove *= (fade_in * fade_out)[:, None]
groove /= (np.sqrt(np.mean(groove**2)) + 1e-12)
groove *= 10 ** (-21.0 / 20.0)

# Layer joyful clay-chip payout cascade + splash right at +0.08s & +0.26s
sweep = load_stereo(CHIP_SWEEP)
splash = load_stereo(CHIP_SPLASH)
out = groove.copy()

def mix_in(dst, src, offset_s, gain):
    o = int(offset_s * SR)
    n = min(len(src), len(dst) - o)
    if n > 0:
        dst[o:o+n] += src[:n] * gain

mix_in(out, splash, 0.015, 0.52)
mix_in(out, sweep, 0.24, 0.48)

# Gentle master soft-ceiling to target phoneRMS ~ -21.8 dB and true peak <= -2.5 dBFS
cur_p = phone_rms_db(out)
out *= 10 ** ((-21.8 - cur_p) / 20.0)
pk = np.max(np.abs(out))
ceil = 10 ** (-2.8 / 20.0)
if pk > ceil:
    out *= (ceil / pk)

# Atomic encode @ 160 kbps CBR stereo -q 0 via C: temp -> os.replace
with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tfw:
    tmp_wav = tfw.name
with tempfile.NamedTemporaryFile(suffix='.mp3', delete=False, dir=tempfile.gettempdir()) as tfm:
    tmp_mp3 = tfm.name
try:
    wavfile.write(tmp_wav, SR, out.astype(np.float32))
    subprocess.run([
        'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
        '-i', tmp_wav, '-c:a', 'libmp3lame', '-b:a', '160k', '-q:a', '0', '-ar', str(SR), '-ac', '2',
        tmp_mp3
    ], check=True)
    # Copy atomically via same-volume replace or shutil -> os.replace inside target dir only after fully written?
    # Wait: NEVER leave .tmp in public/! On same C: drive, tempfile.gettempdir() IS on C:, so os.replace is 100% atomic!
    os.replace(tmp_mp3, OUT_PATH)
    print(f"BUILT {OUT_PATH} | size={os.path.getsize(OUT_PATH)/1024:.1f} KB | fullRMS={rms_db(out):.2f} dB | phoneRMS={phone_rms_db(out):.2f} dB | pk={20*np.log10(np.max(np.abs(out))+1e-12):.2f} dBFS | start_i={start_i/SR:.3f}s")
finally:
    if os.path.exists(tmp_wav): os.remove(tmp_wav)
    if os.path.exists(tmp_mp3): os.remove(tmp_mp3)
