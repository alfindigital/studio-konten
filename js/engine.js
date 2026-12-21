// Memutar potongan klip ke canvas, dan merekamnya jadi berkas video secara real time.
import { fitRect, pickMime, extensionFor, framesStalled, longestGap } from './pembuka.js';
import { fixWebmDuration, videoTimes } from './webm.js';
import { alignTracks } from './mp4.js';

export const supportedMime = () => (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream
  ? '' : pickMime((m) => MediaRecorder.isTypeSupported(m)));

const once = (el, event, ms = 8000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => done(new Error('Klip tidak bisa dibaca browser ini.')), ms);
  const ok = () => done();
  const fail = () => done(new Error('Klip tidak bisa dibaca browser ini. Coba MP4 (H.264) atau WebM.'));
  function done(err) {
    clearTimeout(timer);
    el.removeEventListener(event, ok);
    el.removeEventListener('error', fail);
    if (err) reject(err); else resolve();
  }
  el.addEventListener(event, ok);
  el.addEventListener('error', fail);
});

// Membuka video dari perangkat. Rekaman browser kadang tanpa durasi, jadi dihitung dulu.
export async function openVideo(file) {
  const el = document.createElement('video');
  const url = URL.createObjectURL(file);
  const close = () => { el.pause(); el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); };
  try {
    el.preload = 'auto';
    el.playsInline = true;
    const ready = once(el, 'loadedmetadata');
    el.src = url;
    await ready;
    if (!Number.isFinite(el.duration)) {
      const changed = once(el, 'durationchange');
      el.currentTime = 1e9;
      await changed;
      el.currentTime = 0;
    }
    if (!Number.isFinite(el.duration) || !el.videoWidth) throw new Error('Berkas ini bukan video yang bisa dibaca browser ini.');
  } catch (err) {
    close();
    throw err;
  }
  return { el, url, close };
}

export function fileRuntime(file, audio, output) {
  let video;
  let node;
  return {
    async seek(t) {
      if (!video) {
        video = await openVideo(file);
        node = audio.createMediaElementSource(video.el);
        node.connect(output);
      }
      const el = video.el;
      if (Math.abs(el.currentTime - t) > 0.001 || el.readyState < 2) {
        const done = once(el, 'seeked');
        el.currentTime = t;
        await done;
      }
    },
    play: () => video.el.play(),
    pause: () => video?.el.pause(),
    time: () => video.el.currentTime,
    ended: () => video.el.ended,
    draw(g, W, H, mode) {
      const el = video.el;
      const r = fitRect(el.videoWidth, el.videoHeight, W, H, mode);
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.drawImage(el, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    },
    dispose() { node?.disconnect(); video?.close(); video = null; },
  };
}

// Sumber yang digambar oleh kode (contoh dan animasi angka), jamnya sendiri.
export function drawnRuntime({ duration, tone, paint }, audio, output) {
  let base = 0;
  let startedAt = null;
  let osc = null;
  const time = () => Math.min(duration, startedAt === null ? base : base + (performance.now() - startedAt) / 1000);
  const pause = () => {
    base = time();
    startedAt = null;
    if (osc) { osc.stop(); osc.disconnect(); osc = null; }
  };
  return {
    async seek(t) { pause(); base = t; },
    async play() {
      if (tone && output) {
        osc = audio.createOscillator();
        const gain = audio.createGain();
        gain.gain.value = 0.12;
        osc.frequency.value = tone;
        osc.connect(gain).connect(output);
        osc.start();
      }
      startedAt = performance.now();
    },
    pause,
    time,
    ended: () => time() >= duration,
    draw: (g, W, H) => paint(g, time(), W, H),
    dispose: pause,
  };
}

export function paintClip(clip) {
  return (g, t, W, H) => {
    const u = Math.min(W, H) / 720;
    g.fillStyle = clip.color;
    g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.font = `700 ${58 * u}px "Bahnschrift", "Arial Narrow", system-ui, sans-serif`;
    g.fillText(clip.title, W / 2, H * 0.28, W * 0.9);
    g.font = `400 ${34 * u}px system-ui, sans-serif`;
    g.fillText(clip.sub, W / 2, H * 0.28 + 70 * u, W * 0.9);
    g.font = `700 ${150 * u}px "Bahnschrift", "Arial Narrow", system-ui, sans-serif`;
    g.fillText(t.toFixed(1).replace('.', ','), W / 2, H * 0.58);
    g.fillStyle = '#f5c400';
    g.fillRect(W * 0.1, H * 0.72, (W * 0.8 * t) / clip.duration, 16 * u);
  };
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

// Kalau browser menahan suara, resume() tidak pernah selesai. Jangan ikut menunggu selamanya.
export async function startAudio(audio, signal, ms = 3000) {
  let timer;
  let stop;
  try {
    await Promise.race([
      audio.resume(),
      new Promise((resolve) => { timer = setTimeout(resolve, ms); }),
      new Promise((resolve, reject) => { stop = () => reject(signal.reason); signal.addEventListener('abort', stop); }),
    ]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
  signal.throwIfAborted();
  if (audio.state !== 'running') throw new Error('Browser menahan suara untuk halaman ini. Tekan tombolnya sekali lagi.');
}

// segments: [{ rt, from, to }]. Selesai setelah potongan terakhir habis.
export async function runSegments({ segments, canvas, fit, signal, onProgress, recorder, onSwitch }) {
  const g = canvas.getContext('2d');
  const total = segments.reduce((n, s) => n + s.to - s.from, 0);
  for (const s of segments) await s.rt.seek(s.from);
  let done = 0;
  let active = 0;
  let since = 0;
  try {
    for (let i = 0; i < segments.length; i += 1) {
      const { rt, from, to } = segments[i];
      signal.throwIfAborted();
      rt.draw(g, canvas.width, canvas.height, fit);
      await rt.play();
      signal.throwIfAborted();
      onSwitch?.(i);
      if (recorder) { if (recorder.state === 'inactive') recorder.start(500); else recorder.resume(); }
      since = performance.now();
      let lastFrame = since;
      let lastMove = since;
      let previous = rt.time();
      for (;;) {
        await frame();
        signal.throwIfAborted();
        const now = performance.now();
        const t = rt.time();
        if (t !== previous) { previous = t; lastMove = now; }
        if (recorder && (now - lastFrame > 700 || now - lastMove > 1500)) throw new Error('Gambar tersendat saat merekam, jadi hasilnya tidak disimpan. Tutup aplikasi lain lalu coba lagi.');
        if (!recorder && now - lastMove > 8000) throw new Error('Pemutaran berhenti.');
        lastFrame = now;
        rt.draw(g, canvas.width, canvas.height, fit);
        onProgress?.(Math.min(total, done + Math.max(0, t - from)), total);
        if (t >= to - 0.005 || rt.ended()) break;
      }
      active += performance.now() - since;
      if (recorder && i < segments.length - 1) recorder.pause();
      rt.pause();
      done += to - from;
    }
  } finally {
    for (const s of segments) s.rt.pause();
  }
  return active / 1000;
}

async function measure(blob) {
  const video = await openVideo(blob);
  const seconds = video.el.duration;
  video.close();
  return seconds;
}

// make(audio, output) -> segments. Hasil hanya dikembalikan kalau lolos pemeriksaan.
export async function recordVideo({ make, width, height, fit, signal, onProgress, canvas }) {
  const mime = supportedMime();
  if (!mime) throw new Error('Browser ini tidak bisa merekam video dari halaman. Coba Chrome atau Edge terbaru.');
  if (document.hidden) throw new Error('Buka tab ini di depan dulu, baru ekspor.');
  const abort = new AbortController();
  const stop = (message) => abort.abort(new Error(message));
  const hidden = () => { if (document.hidden) stop('Tab disembunyikan saat merekam, jadi hasilnya tidak disimpan. Biarkan tab ini terlihat sampai selesai.'); };
  const cancelled = () => abort.abort(signal.reason);
  document.addEventListener('visibilitychange', hidden);
  signal.addEventListener('abort', cancelled);
  const audio = new AudioContext();
  let segments = [];
  let recorder = null;
  let stream = null;
  try {
    signal.throwIfAborted();
    await startAudio(audio, abort.signal);
    const output = audio.createMediaStreamDestination();
    // sumber senyap supaya trek suara selalu ada, juga untuk klip tanpa suara
    const silence = audio.createConstantSource();
    silence.offset.value = 0;
    silence.connect(output);
    silence.start();
    canvas.width = width;
    canvas.height = height;
    segments = make(audio, output);
    for (const s of segments) await s.rt.seek(s.from);
    segments[0].rt.draw(canvas.getContext('2d'), width, height, fit);
    stream = canvas.captureStream(30);
    for (const track of output.stream.getAudioTracks()) stream.addTrack(track);
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => stop('Perekaman gagal di browser ini.');
    const expected = segments.reduce((n, s) => n + s.to - s.from, 0);
    const active = await runSegments({ segments, canvas, fit, signal: abort.signal, onProgress, recorder });
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.stop();
    await stopped;
    abort.signal.throwIfAborted();
    if (Math.abs(active - expected) > 0.45) throw new Error('Perekaman tidak berjalan lancar, jadi hasilnya tidak disimpan. Tutup aplikasi lain lalu coba lagi.');
    let blob = new Blob(chunks, { type: mime.split(';')[0] });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // diperiksa dari berkas jadi: perekam bisa membeku walau gambar di layar lancar
    const stalled = 'Video hasil rekaman membeku di tengah jalan, jadi tidak disimpan. Coba ekspor sekali lagi.';
    if (extensionFor(mime) === 'webm') {
      const times = videoTimes(bytes);
      if (times.length < 2 || framesStalled(longestGap(times), Math.max(times[0], expected - times[times.length - 1]))) throw new Error(stalled);
      blob = new Blob([fixWebmDuration(bytes, active * 1000)], { type: 'video/webm' });
    } else {
      const found = alignTracks(bytes, expected);
      if (found && framesStalled(found.longest, found.missing)) throw new Error(stalled);
      blob = new Blob([bytes], { type: 'video/mp4' });
    }
    if (!blob.size) throw new Error('Hasil rekaman kosong.');
    const seconds = await measure(blob);
    if (Math.abs(seconds - expected) > 0.5) throw new Error('Panjang hasil rekaman tidak sesuai, jadi tidak disimpan. Coba lagi.');
    return { blob, mime, seconds };
  } finally {
    document.removeEventListener('visibilitychange', hidden);
    signal.removeEventListener('abort', cancelled);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    for (const s of segments) s.rt.dispose();
    await audio.close();
  }
}

// Pemutar pratinjau: satu pada satu waktu.
export function createPlayer(canvas) {
  let session = null;
  const stop = () => {
    if (!session) return;
    const s = session;
    session = null;
    s.abort.abort();
  };
  async function play({ make, fit, muted, onProgress, onSwitch, onEnd, onError }) {
    stop();
    const audio = new AudioContext();
    const gain = audio.createGain();
    gain.gain.value = muted ? 0 : 1;
    gain.connect(audio.destination);
    const own = { abort: new AbortController(), gain };
    session = own;
    let segments = [];
    try {
      await startAudio(audio, own.abort.signal);
      segments = make(audio, gain);
      await runSegments({ segments, canvas, fit, signal: own.abort.signal, onProgress, onSwitch });
      onEnd?.();
    } catch (err) {
      if (!own.abort.signal.aborted) onError?.(err);
    } finally {
      for (const s of segments) s.rt.dispose();
      await audio.close();
      if (session === own) session = null;
    }
  }
  return { play, stop, mute(on) { if (session) session.gain.gain.value = on ? 0 : 1; }, get playing() { return session !== null; } };
}
