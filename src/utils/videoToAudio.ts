/**
 * In-Browser Video-to-Audio Extractor & Converter Studio
 * Extracts crisp audio from MP4, MOV, WebM, M4V, 3GP videos (and audio clips)
 * 100% locally in the browser with trimming, loudness normalization, fade-in/out,
 * waveform visualization, WAV export, and MediaRecorder fallback for exotic video codecs.
 */

export interface DecodedMediaPreview {
  audioBuffer: AudioBuffer;
  duration: number;
  sampleRate: number;
  channels: number;
  waveform: number[];
}

export interface ConvertAudioOptions {
  startSec: number;
  endSec: number;
  normalize: boolean;
  fadeEdges: boolean;
  quality: 'standard' | 'compact'; // standard: 44.1kHz stereo, compact: 22.05kHz stereo
}

export interface ConvertedAudioResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  duration: number;
  sizeBytes: number;
}

export const MAX_CONVERTER_FILE_BYTES = 150 * 1024 * 1024; // 150 MB safety cap

function getAudioContextCtor(): typeof AudioContext {
  const ctor =
    typeof window !== 'undefined'
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!ctor) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการประมวลผลเสียง Web Audio');
  }
  return ctor;
}

/**
 * Generates normalized peak amplitudes (0.08 .. 1.0) for visual waveform scrubbing.
 */
export function buildWaveformPeaks(buffer: AudioBuffer, bars = 64): number[] {
  const channelData = buffer.getChannelData(0);
  const totalSamples = channelData.length;
  if (totalSamples === 0) return Array(bars).fill(0.15);

  const blockSize = Math.max(1, Math.floor(totalSamples / bars));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 250));
    let peak = 0;
    for (let j = start; j < end; j += step) {
      const abs = Math.abs(channelData[j]);
      if (abs > peak) peak = abs;
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return rawPeaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

/**
 * Fast native decode of audio track from video/audio File via Web Audio API.
 */
export async function decodeMediaFileForConversion(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<DecodedMediaPreview> {
  if (file.size > MAX_CONVERTER_FILE_BYTES) {
    throw new Error('ไฟล์ใหญ่เกิน 150 MB กรุณาเลือกคลิปที่มีขนาดเล็กกว่านี้');
  }

  onProgress?.(15, 'กำลังอ่านข้อมูลไฟล์...');
  const arrayBuffer = await file.arrayBuffer();

  onProgress?.(45, 'กำลังแยกแทร็กเสียงจากไฟล์...');
  const AudioCtx = getAudioContextCtor();
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    onProgress?.(85, 'กำลังสร้างกราฟคลื่นเสียง...');
    const waveform = buildWaveformPeaks(audioBuffer, 64);
    onProgress?.(100, 'พร้อมแปลงเป็นเพลงแล้ว');
    return {
      audioBuffer,
      duration: audioBuffer.duration,
      sampleRate: audioBuffer.sampleRate,
      channels: audioBuffer.numberOfChannels,
      waveform
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Renders trimmed, optionally normalized & faded audio through OfflineAudioContext and encodes 16-bit WAV.
 */
export async function renderAudioBufferToWav(
  sourceBuffer: AudioBuffer,
  options: ConvertAudioOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<ConvertedAudioResult> {
  const safeStart = Math.max(0, Math.min(options.startSec, Math.max(0, sourceBuffer.duration - 0.5)));
  const safeEnd = Math.max(safeStart + 0.5, Math.min(options.endSec, sourceBuffer.duration));
  const clipDuration = safeEnd - safeStart;

  const targetSampleRate = options.quality === 'compact' ? 22050 : Math.min(44100, sourceBuffer.sampleRate);
  const targetChannels = Math.min(2, Math.max(1, sourceBuffer.numberOfChannels));
  const totalFrames = Math.max(1, Math.ceil(clipDuration * targetSampleRate));

  onProgress?.(20, 'กำลังประมวลผลช่วงเสียงที่เลือก...');

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;

  if (!OfflineCtx) {
    throw new Error('เบราว์เซอร์ไม่รองรับ OfflineAudioContext');
  }

  const offlineCtx = new OfflineCtx(targetChannels, totalFrames, targetSampleRate);
  const sourceNode = offlineCtx.createBufferSource();
  sourceNode.buffer = sourceBuffer;

  const gainNode = offlineCtx.createGain();
  if (options.fadeEdges && clipDuration > 3) {
    const fadeSec = Math.min(1.8, clipDuration * 0.15);
    gainNode.gain.setValueAtTime(0.001, 0);
    gainNode.gain.linearRampToValueAtTime(1, fadeSec);
    gainNode.gain.setValueAtTime(1, Math.max(fadeSec, clipDuration - fadeSec));
    gainNode.gain.linearRampToValueAtTime(0.001, clipDuration);
  } else {
    gainNode.gain.setValueAtTime(1, 0);
  }

  sourceNode.connect(gainNode);
  gainNode.connect(offlineCtx.destination);
  sourceNode.start(0, safeStart, clipDuration);

  onProgress?.(55, 'กำลังเรนเดอร์ไฟล์เสียงคุณภาพสูง...');
  const rendered = await offlineCtx.startRendering();

  if (options.normalize) {
    onProgress?.(75, 'กำลังปรับระดับความดังอัตโนมัติ...');
    normalizeAudioBuffer(rendered, 0.9);
  }

  onProgress?.(88, 'กำลังเข้ารหัสไฟล์เสียง (.wav)...');
  const wavBlob = encodeAudioBufferToWav(rendered);

  onProgress?.(100, 'แปลงไฟล์เสียงเสร็จสมบูรณ์');
  return {
    blob: wavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    duration: rendered.duration,
    sizeBytes: wavBlob.size
  };
}

function normalizeAudioBuffer(buffer: AudioBuffer, targetPeak = 0.9) {
  let maxAmp = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > maxAmp) maxAmp = v;
    }
  }
  if (maxAmp < 0.0005 || Math.abs(maxAmp - targetPeak) < 0.02) return;
  const gain = Math.min(8, targetPeak / maxAmp);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const scaled = data[i] * gain;
      data[i] = scaled > 1 ? 1 : scaled < -1 ? -1 : scaled;
    }
  }
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Fallback real-time extractor for video codecs that Web Audio decodeAudioData cannot directly parse
 * (e.g., certain MKV or Opus/VP9 containers on specific browsers).
 */
export async function extractAudioViaMediaRecorderFallback(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ConvertedAudioResult> {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('เบราว์เซอร์ไม่รองรับการแยกเสียงจากไฟล์วิดีโอรูปแบบนี้');
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.playsInline = true;
  video.muted = false;
  video.volume = 0.0001; // Keep audio stream active without blasting user's speakers
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('ไม่สามารถเปิดไฟล์วิดีโอนี้ได้'));
    });

    const captureFn =
      (video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
        .captureStream ||
      (video as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;

    if (!captureFn) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับการดึงเสียงจากวิดีโอโดยตรง (แนะนำใช้ไฟล์ MP4 หรือ M4A)');
    }

    const fullStream = captureFn.call(video);
    const audioTracks = fullStream.getAudioTracks();
    if (audioTracks.length === 0) {
      throw new Error('ไม่พบแทร็กเสียงในไฟล์วิดีโอนี้');
    }

    const audioOnlyStream = new MediaStream(audioTracks);
    const preferredMimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const mimeType = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = mimeType
      ? new MediaRecorder(audioOnlyStream, { mimeType })
      : new MediaRecorder(audioOnlyStream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const totalDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 60;

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }));
      };
      recorder.onerror = () => reject(new Error('เกิดข้อผิดพลาดระหว่างการดึงเสียงจากวิดีโอ'));
    });

    recorder.start(250);
    video.playbackRate = 1.0;
    await video.play();

    const progressTimer = setInterval(() => {
      const pct = Math.min(96, Math.round((video.currentTime / totalDur) * 100));
      onProgress?.(pct, `กำลังดึงเสียงจากวิดีโอ... (${pct}%)`);
    }, 300);

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
    });

    clearInterval(progressTimer);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    audioOnlyStream.getTracks().forEach((t) => t.stop());

    const blob = await donePromise;
    const finalMime = blob.type || 'audio/webm';
    const ext = finalMime.includes('mp4') ? 'm4a' : 'webm';
    onProgress?.(100, 'แยกเสียงจากวิดีโอเรียบร้อยแล้ว');

    return {
      blob,
      mimeType: finalMime,
      extension: ext,
      duration: Math.round(totalDur),
      sizeBytes: blob.size
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
