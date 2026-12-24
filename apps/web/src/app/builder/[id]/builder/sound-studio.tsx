"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { assetApi, imageUrl } from "@/lib/api";
import { ApiError } from "@/types/auth";
import { useBuilder } from "./builder-context";

/**
 * Sound Studio (2D Game Engine, "Suara" tab).
 * Two real ways to create audio:
 *  1. Record from the microphone (MediaRecorder → webm file → uploaded asset).
 *  2. Generate a tone (frequency + duration → real PCM WAV file → uploaded asset).
 * Everything is saved through the existing project asset API and registered in
 * the canonical model, so `play sound [name]` blocks can use it immediately.
 */

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function toneSamples(frequency: number, seconds: number, sampleRate = 22050): Float32Array {
  const count = Math.floor(sampleRate * seconds);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.01);
    const release = Math.min(1, (seconds - t) / 0.05);
    const envelope = Math.max(0, Math.min(attack, release));
    // Soft triangle-ish tone with a little harmonic so it sounds toy-like.
    samples[i] = (Math.sin(2 * Math.PI * frequency * t) * 0.65 + Math.sin(4 * Math.PI * frequency * t) * 0.12) * envelope * 0.8;
  }
  return samples;
}

export function SoundStudio() {
  const { project, model, commitModel } = useBuilder();
  const audioAssets = model.assets.filter((a) => a.kind === "audio");
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [frequency, setFrequency] = useState(660);
  const [seconds, setSeconds] = useState(0.6);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => stopStream(), [stopStream]);

  const registerAsset = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      try {
        const { asset } = await assetApi.upload(project.id, file);
        if (!model.assets.some((a) => a.id === asset.id)) {
          const next = structuredClone(model);
          next.assets.push({ id: asset.id, kind: asset.kind, name: asset.name });
          commitModel(next);
        }
        setStatus(`Tersimpan: ${asset.name}`);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Gagal menyimpan audio. Coba lagi.");
      } finally {
        setBusy(false);
      }
    },
    [project.id, model, commitModel],
  );

  const startRecording = useCallback(async () => {
    setError(null);
    setStatus(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setError("Browser ini tidak mendukung rekaman mikrofon.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stopStream();
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "");
        const ext = blob.type.includes("wav") ? "wav" : blob.type.includes("ogg") ? "ogg" : "webm";
        void registerAsset(new File([blob], `rekaman-${stamp}.${ext}`, { type: blob.type }));
      };
      mediaRef.current = recorder;
      recorder.start();
      setRecording(true);
      setStatus("Merekam… tekan Berhenti untuk menyimpan.");
    } catch {
      setError("Izin mikrofon ditolak. Aktifkan izin mikrofon lalu coba lagi.");
    }
  }, [registerAsset, stopStream]);

  const stopRecording = useCallback(() => {
    mediaRef.current?.stop();
    mediaRef.current = null;
  }, []);

  const generateTone = useCallback(() => {
    stopStream();
    setError(null);
    setStatus(null);
    const sampleRate = 22050;
    const wav = encodeWav(toneSamples(frequency, seconds, sampleRate), sampleRate);
    const label = `${Math.round(frequency)}hz-${seconds.toFixed(1)}s`;
    void registerAsset(new File([wav], `nada-${label}.wav`, { type: "audio/wav" }));
  }, [frequency, seconds, registerAsset, stopStream]);

  const removeAsset = useCallback(
    (id: string) => {
      const next = structuredClone(model);
      next.assets = next.assets.filter((a) => a.id !== id);
      commitModel(next);
    },
    [model, commitModel],
  );

  return (
    <div className="scratch-tab-pane" data-scratch-tab="suara">
      <div className="scratch-sound-grid">
        <section className="scratch-card" aria-labelledby="sc-rec-title">
          <h3 id="sc-rec-title">Rekam suara</h3>
          <p>Rekam efek suara dari mikrofon. Hasilnya langsung tersimpan sebagai aset proyek.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {recording ? (
              <button type="button" className="scratch-btn-primary" onClick={stopRecording}>
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-white" aria-hidden="true" /> Berhenti &amp; simpan
              </button>
            ) : (
              <button type="button" className="scratch-btn-primary" onClick={() => void startRecording()} disabled={busy}>
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-white" aria-hidden="true" /> Mulai rekam
              </button>
            )}
            {recording ? <span className="scratch-chip">● Merekam</span> : null}
          </div>
        </section>

        <section className="scratch-card" aria-labelledby="sc-tone-title">
          <h3 id="sc-tone-title">Buat nada</h3>
          <p>Buat bunyi beep atau efek 8-bit dari frekuensi dan durasi.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-[11.5px] text-fog">
              Frekuensi: <span className="font-mono text-cobalt">{frequency} Hz</span>
              <input
                type="range"
                min={220}
                max={1760}
                step={20}
                value={frequency}
                onChange={(e) => setFrequency(Number(e.target.value))}
                aria-label="Frekuensi nada (Hz)"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11.5px] text-fog">
              Durasi: <span className="font-mono text-cobalt">{seconds.toFixed(1)} dtk</span>
              <input
                type="range"
                min={0.1}
                max={2}
                step={0.1}
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value))}
                aria-label="Durasi nada (detik)"
              />
            </label>
            <button type="button" className="scratch-btn-primary" onClick={generateTone} disabled={busy}>
              + Simpan nada
            </button>
          </div>
        </section>
      </div>

      {error ? (
        <p role="alert" className="mx-4 mb-3 rounded-xl border border-rose/30 bg-rose/10 px-3 py-2 text-[12.5px] text-rose">
          {error}
        </p>
      ) : null}
      {status ? (
        <p role="status" className="mx-4 mb-3 rounded-xl border border-cobalt/20 bg-soft-blue-tint px-3 py-2 text-[12.5px] text-cobalt">
          {status}
        </p>
      ) : null}

      <section className="mx-4 mb-4 rounded-2xl border border-line bg-panel p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-bold text-ink">Pustaka suara</h3>
          <span>
            <span className="scratch-chip">{audioAssets.length} suara</span>
          </span>
        </div>
        {audioAssets.length === 0 ? (
          <p className="mt-2 text-[12px] text-mist">
            Belum ada suara. Rekam atau buat nada di atas, lalu pakai blok <code>play sound</code> dengan nama suaranya.
          </p>
        ) : (
          <ul className="mt-1">
            {audioAssets.map((asset) => (
              <li key={asset.id} className="scratch-sound-item">
                <span className="scratch-sprite-dot" aria-hidden="true">♪</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-ink">{asset.name}</span>
                  <audio controls preload="none" src={imageUrl(`asset:${asset.id}`)} className="mt-1 w-full" />
                </span>
                <button
                  type="button"
                  className="scratch-btn-ghost !h-8 !px-2.5 text-[11.5px]"
                  onClick={() => removeAsset(asset.id)}
                  aria-label={`Hapus ${asset.name} dari proyek`}
                >
                  Hapus
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
