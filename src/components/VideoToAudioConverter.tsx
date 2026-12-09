import React, { useState, useRef, useEffect } from 'react';
import {
  Film,
  Scissors,
  Play,
  Square,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  SlidersHorizontal,
  Volume2,
  Plus,
  RotateCcw
} from 'lucide-react';
import {
  DecodedMediaPreview,
  ConvertedAudioResult,
  decodeMediaFileForConversion,
  renderAudioBufferToWav,
  extractAudioViaMediaRecorderFallback,
  formatFileSize,
  MAX_CONVERTER_FILE_BYTES
} from '../utils/videoToAudio';
import { saveCustomAudio } from '../utils/audioStorage';
import { soundManager } from '../utils/audio';

interface ConvertedTrackPayload {
  id: string;
  title: string;
  artist: string;
  src: string;
  duration: number;
}

interface Props {
  onTrackAdded: (track: ConvertedTrackPayload) => void;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const VideoToAudioConverter: React.FC<Props> = ({ onTrackAdded }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [decoded, setDecoded] = useState<DecodedMediaPreview | null>(null);
  const [fallbackResult, setFallbackResult] = useState<ConvertedAudioResult | null>(null);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('แปลงจากคลิปวิดีโอ');
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);
  const [normalize, setNormalize] = useState(true);
  const [fadeEdges, setFadeEdges] = useState(true);
  const [quality, setQuality] = useState<'standard' | 'compact'>('compact');

  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewPosSec, setPreviewPosSec] = useState(0);
  const [lastConverted, setLastConverted] = useState<{
    result: ConvertedAudioResult;
    fileName: string;
  } | null>(null);

  const stopPreview = () => {
    if (previewTimerRef.current) {
      clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
      } catch {}
      previewSourceRef.current = null;
    }
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    setIsPreviewPlaying(false);
  };

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const resetStudio = () => {
    stopPreview();
    setSelectedFile(null);
    setDecoded(null);
    setFallbackResult(null);
    setLastConverted(null);
    setTitle('');
    setArtist('แปลงจากคลิปวิดีโอ');
    setStartSec(0);
    setEndSec(0);
    setErrorMsg(null);
    setSuccessMsg(null);
    setProgressPct(0);
    setStatusLabel('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    stopPreview();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLastConverted(null);
    setFallbackResult(null);
    setDecoded(null);

    if (file.size > MAX_CONVERTER_FILE_BYTES) {
      setErrorMsg('ไฟล์ใหญ่เกิน 150 MB กรุณาเลือกคลิปที่มีขนาดเล็กกว่านี้');
      return;
    }

    const cleanName = file.name.replace(/\.[^/.]+$/, '').trim().slice(0, 120) || 'เพลงจากคลิปวิดีโอ';
    setSelectedFile(file);
    setTitle(cleanName);
    setArtist(file.type.startsWith('video/') ? 'แปลงจากคลิปวิดีโอ' : 'แปลงจากไฟล์เสียง');

    setBusy(true);
    setProgressPct(10);
    setStatusLabel('กำลังเตรียมไฟล์...');

    try {
      const preview = await decodeMediaFileForConversion(file, (pct, label) => {
        setProgressPct(pct);
        setStatusLabel(label);
      });
      setDecoded(preview);
      setStartSec(0);
      setEndSec(Math.max(1, Number(preview.duration.toFixed(1))));
      setPreviewPosSec(0);
      setQuality(preview.duration > 180 ? 'compact' : 'standard');
      setBusy(false);
      setStatusLabel('');
    } catch {
      // Fallback to MediaRecorder stream extraction for video codecs not natively parsed by decodeAudioData
      if (file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v|3gp)$/i.test(file.name)) {
        try {
          setStatusLabel('กำลังใช้โหมดดึงเสียงจากวิดีโอแบบสตรีม...');
          const extracted = await extractAudioViaMediaRecorderFallback(file, (pct, label) => {
            setProgressPct(pct);
            setStatusLabel(label);
          });
          setFallbackResult(extracted);
          setBusy(false);
          setStatusLabel('');
          return;
        } catch (fallbackErr: any) {
          setBusy(false);
          setStatusLabel('');
          setErrorMsg(
            fallbackErr?.message ||
              'ไม่สามารถแยกเสียงจากไฟล์นี้ได้ กรุณาลองไฟล์ MP4, MOV, WebM หรือ M4A'
          );
          return;
        }
      }

      setBusy(false);
      setStatusLabel('');
      setErrorMsg('ไม่สามารถถอดรหัสเสียงจากไฟล์นี้ได้ กรุณาลองไฟล์ MP4, MOV, MP3 หรือ WAV');
    }
  };

  const handleTogglePreview = async () => {
    if (!decoded) return;
    soundManager.playClick();

    if (isPreviewPlaying) {
      stopPreview();
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      previewCtxRef.current = ctx;

      const src = ctx.createBufferSource();
      src.buffer = decoded.audioBuffer;
      src.connect(ctx.destination);
      previewSourceRef.current = src;

      const safeStart = Math.max(0, Math.min(startSec, decoded.duration - 0.5));
      const safeDur = Math.max(0.5, Math.min(endSec, decoded.duration) - safeStart);
      const startedAt = ctx.currentTime;

      setIsPreviewPlaying(true);
      setPreviewPosSec(safeStart);

      src.onended = () => {
        stopPreview();
      };

      src.start(0, safeStart, safeDur);

      previewTimerRef.current = setInterval(() => {
        if (!previewCtxRef.current) return;
        const elapsed = previewCtxRef.current.currentTime - startedAt;
        const current = safeStart + elapsed;
        if (current >= safeStart + safeDur) {
          stopPreview();
        } else {
          setPreviewPosSec(current);
        }
      }, 100);
    } catch {
      stopPreview();
      setErrorMsg('ไม่สามารถเล่นตัวอย่างเสียงได้ในขณะนี้');
    }
  };

  const handleConvertAndAdd = async () => {
    if (!selectedFile) return;
    soundManager.playClick();
    stopPreview();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      let result: ConvertedAudioResult;

      if (decoded) {
        result = await renderAudioBufferToWav(
          decoded.audioBuffer,
          {
            startSec,
            endSec,
            normalize,
            fadeEdges,
            quality
          },
          (pct, label) => {
            setProgressPct(pct);
            setStatusLabel(label);
          }
        );
      } else if (fallbackResult) {
        result = fallbackResult;
      } else {
        throw new Error('ยังไม่ได้เลือกไฟล์');
      }

      const finalTitle = title.trim().slice(0, 140) || 'เพลงจากคลิปวิดีโอ';
      const finalArtist = artist.trim().slice(0, 100) || 'แปลงจากคลิปวิดีโอ';
      const trackId = `converted_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const downloadName = `${finalTitle.replace(/[^\wก-๙\s-]/g, '').trim() || 'converted_song'}.${result.extension}`;

      setProgressPct(95);
      setStatusLabel('กำลังบันทึกลงคลังเพลงในเครื่อง...');
      await saveCustomAudio(result.blob, downloadName, trackId);

      const blobUrl = URL.createObjectURL(result.blob);
      setLastConverted({ result, fileName: downloadName });

      onTrackAdded({
        id: trackId,
        title: finalTitle,
        artist: finalArtist,
        src: blobUrl,
        duration: Math.max(1, Math.round(result.duration))
      });

      setBusy(false);
      setStatusLabel('');
      setSuccessMsg(`แปลงและเพิ่ม "${finalTitle}" (${formatFileSize(result.sizeBytes)}) เรียบร้อยแล้ว`);
    } catch (err: any) {
      setBusy(false);
      setStatusLabel('');
      setErrorMsg(err?.message || 'เกิดข้อผิดพลาดระหว่างการแปลงเสียง');
    }
  };

  const handleDownloadConverted = () => {
    if (!lastConverted) return;
    soundManager.playClick();
    const url = URL.createObjectURL(lastConverted.result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = lastConverted.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const clipDuration = decoded ? Math.max(0.5, endSec - startSec) : fallbackResult?.duration || 0;

  return (
    <div className="space-y-3.5">
      {/* Intro card */}
      <div className="p-3.5 rounded-2xl bg-white/6 border border-white/10 space-y-1">
        <div className="text-xs font-bold text-white flex items-center gap-1.5">
          <Film className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>แปลงคลิปวิดีโอเป็นเพลง (ไม่มีโฆษณา 100%)</span>
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          เลือกคลิปจากเครื่อง (MP4, MOV, WebM, คลิปสั้น หรือไฟล์เสียง) เพื่อแยกเสียง ตัดท่อนที่ไม่ต้องการ ปรับความดัง แล้วเพิ่มเข้าเครื่องเล่นได้ทันที
        </p>
      </div>

      {/* File input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.webm,.m4v,.mkv,.3gp,.mp3,.m4a,.wav,.ogg,.flac"
        onChange={handleSelectFile}
        className="hidden"
      />

      {!selectedFile ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[124px] p-5 rounded-2xl border border-dashed border-white/25 bg-white/5 hover:bg-white/10 hover:border-emerald-400/60 transition flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
        >
          <div className="h-11 w-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
            <Film className="h-5 w-5" />
          </div>
          <div className="text-xs sm:text-sm font-bold text-white">
            แตะเพื่อเลือกคลิปวิดีโอหรือไฟล์เสียงจากเครื่อง
          </div>
          <div className="text-[11px] text-zinc-400">
            MP4 · MOV · WebM · M4A · MP3 · WAV (สูงสุด 150 MB)
          </div>
        </button>
      ) : (
        <div className="p-3.5 rounded-2xl bg-white/6 border border-white/12 space-y-3.5">
          {/* Selected file summary header */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{selectedFile.name}</div>
              <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                <span>{formatFileSize(selectedFile.size)}</span>
                {decoded && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      ยาว {formatClock(decoded.duration)}
                    </span>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={resetStudio}
              className="h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-zinc-300 hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>เปลี่ยนไฟล์</span>
            </button>
          </div>

          {/* Progress indicator while decoding or rendering */}
          {busy && (
            <div className="space-y-1.5 py-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{statusLabel || 'กำลังประมวลผลเสียง...'}</span>
                </span>
                <span className="font-mono tabular-nums">{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-200"
                  style={{ width: `${Math.max(5, progressPct)}%` }}
                />
              </div>
            </div>
          )}

          {/* Waveform + Trim Controls (available when Web Audio decoded) */}
          {decoded && !busy && (
            <div className="space-y-3">
              {/* Waveform visual */}
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/10 space-y-2">
                <div className="h-14 flex items-center gap-[2px]">
                  {decoded.waveform.map((peak, idx) => {
                    const barTime = (idx / decoded.waveform.length) * decoded.duration;
                    const inRange = barTime >= startSec && barTime <= endSec;
                    const isPassed =
                      isPreviewPlaying && barTime >= startSec && barTime <= previewPosSec;
                    return (
                      <div
                        key={idx}
                        className={`flex-1 rounded-full transition-colors ${
                          isPassed
                            ? 'bg-white'
                            : inRange
                            ? 'bg-emerald-400/90'
                            : 'bg-zinc-700/60'
                        }`}
                        style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300 tabular-nums">
                  <span>เริ่ม {formatClock(startSec)}</span>
                  <span className="text-emerald-300 font-bold">
                    ความยาวที่เลือก {formatClock(clipDuration)}
                  </span>
                  <span>จบ {formatClock(endSec)}</span>
                </div>
              </div>

              {/* Trim Start & End Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="flex items-center justify-between text-[11px] font-bold text-zinc-300">
                    <span className="flex items-center gap-1">
                      <Scissors className="h-3 w-3 text-emerald-400" />
                      จุดเริ่มเพลง
                    </span>
                    <span className="font-mono tabular-nums">{formatClock(startSec)}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.5, decoded.duration - 1)}
                    step={0.5}
                    value={startSec}
                    onChange={(e) => {
                      const next = parseFloat(e.target.value);
                      setStartSec(Math.min(next, Math.max(0, endSec - 1)));
                    }}
                    className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-emerald-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="flex items-center justify-between text-[11px] font-bold text-zinc-300">
                    <span className="flex items-center gap-1">
                      <Scissors className="h-3 w-3 text-rose-400" />
                      จุดจบเพลง
                    </span>
                    <span className="font-mono tabular-nums">{formatClock(endSec)}</span>
                  </label>
                  <input
                    type="range"
                    min={Math.min(decoded.duration, startSec + 1)}
                    max={decoded.duration}
                    step={0.5}
                    value={endSec}
                    onChange={(e) => {
                      const next = parseFloat(e.target.value);
                      setEndSec(Math.max(next, Math.min(decoded.duration, startSec + 1)));
                    }}
                    className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-rose-400"
                  />
                </div>
              </div>

              {/* Preview & Enhancement Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    isPreviewPlaying
                      ? 'bg-rose-500 hover:bg-rose-600 text-white'
                      : 'bg-white/12 hover:bg-white/20 text-white'
                  }`}
                >
                  {isPreviewPlaying ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-white" />
                      <span>หยุดฟังตัวอย่าง</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-white" />
                      <span>ลองฟังช่วงที่ตัด</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setNormalize((v) => !v)}
                  className={`min-h-[40px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition border ${
                    normalize
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      : 'bg-white/6 border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>ปรับเสียงดังอัตโนมัติ</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFadeEdges((v) => !v)}
                  className={`min-h-[40px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition border ${
                    fadeEdges
                      ? 'bg-sky-500/20 border-sky-400/45 text-sky-200'
                      : 'bg-white/6 border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Fade เข้า-ออก</span>
                </button>

                <button
                  type="button"
                  onClick={() => setQuality((q) => (q === 'standard' ? 'compact' : 'standard'))}
                  className="min-h-[40px] px-3 rounded-xl text-[11px] font-bold bg-white/8 hover:bg-white/15 border border-white/10 text-zinc-200 cursor-pointer transition"
                >
                  คุณภาพ: {quality === 'standard' ? 'ชัดสูง 44.1kHz' : 'ประหยัดพื้นที่ 22kHz'}
                </button>
              </div>
            </div>
          )}

          {/* Track Name & Artist Inputs */}
          {(decoded || fallbackResult) && !busy && (
            <div className="space-y-3 pt-1 border-t border-white/10">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    ชื่อเพลง:
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="ตั้งชื่อเพลง"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white/8 border border-white/15 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    ศิลปิน / แหล่งที่มา:
                  </label>
                  <input
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="ชื่อศิลปิน"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white/8 border border-white/15 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={handleConvertAndAdd}
                  className="flex-1 min-h-[44px] px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98] shadow-lg"
                >
                  <Plus className="h-4 w-4" />
                  <span>แปลงและเล่นเป็นเพลงทันที</span>
                </button>

                {lastConverted && (
                  <button
                    type="button"
                    onClick={handleDownloadConverted}
                    className="min-h-[44px] px-4 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/15 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shrink-0"
                  >
                    <Download className="h-4 w-4 text-emerald-300" />
                    <span>ดาวน์โหลดไฟล์เสียง</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs font-bold text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}
    </div>
  );
};
