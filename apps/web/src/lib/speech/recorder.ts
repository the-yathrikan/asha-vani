/**
 * MediaRecorder + Web Audio AnalyserNode: records audio for upload, detects 2 s of
 * silence after speech, and estimates signal-to-noise from loud vs quiet frames.
 */
export interface Recorder {
  stop(): Promise<{ blob: Blob | null; snrDb: number | null }>;
}

export interface RecorderOptions {
  silenceMs: number;
  onSilence: () => void;
  onLevel?: (level: number) => void;
}

const SPEECH_MIN_RMS = 0.015;

export function snrFromLevels(levels: number[]): number | null {
  if (levels.length < 10) return null;
  const sorted = [...levels].sort((a, b) => a - b);
  const p10 = Math.max(sorted[Math.floor(sorted.length * 0.1)]!, 1e-4);
  const p90 = sorted[Math.floor(sorted.length * 0.9)]!;
  return 20 * Math.log10(p90 / p10);
}

export async function startRecorder(opts: RecorderOptions): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(250);

  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const levels: number[] = [];
  let speechFrames = 0;
  let speechAt = 0;
  let silenced = false;
  const startedAt = performance.now();
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const rms = Math.sqrt(sum / buf.length);
    levels.push(rms);
    opts.onLevel?.(Math.min(1, rms * 8));
    // Ignore the first 400 ms mic-open transient and require >= 3 speech frames before arming silence auto-stop.
    if (performance.now() - startedAt > 400) {
      const floor = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.1)] ?? 0;
      if (rms > Math.max(SPEECH_MIN_RMS, floor * 2.5)) {
        speechFrames += 1;
        if (speechFrames >= 3) speechAt = performance.now();
      }
    }
    if (speechAt && !silenced && performance.now() - speechAt > opts.silenceMs) {
      silenced = true;
      opts.onSilence();
    }
  }, 100);

  return {
    stop: () =>
      new Promise((resolve) => {
        clearInterval(timer);
        const finish = () => {
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close();
          resolve({ blob: chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null, snrDb: snrFromLevels(levels) });
        };
        if (rec.state === 'inactive') finish();
        else {
          rec.onstop = finish;
          rec.stop();
        }
      }),
  };
}
