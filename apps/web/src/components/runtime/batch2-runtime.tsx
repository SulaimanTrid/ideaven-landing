"use client";

import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { imageUrl } from "@/lib/api";
import {
  B2_TRANSLATE_ENDPOINT, b2CapabilityError, b2FileError, b2FilterCss, b2LottieSample, b2MediaErrorMessage,
  b2NormalizeRotation, b2Number, b2ParseLottie, b2ReadFileAsDataUrl, b2ResolveSrc, b2SpeechErrorMessage,
  b2TranslateRequest, b2TranslateResult, type LottieInfo,
} from "@/lib/project-model/batch2-helpers";
import type { ScreenRuntime } from "@/lib/project-model/runtime";
import type { ProjectModelComponent, PropsMap } from "@/types/project";

const muted: CSSProperties = { color: "#8a91a3", fontSize: 12 };
const cardStyle: CSSProperties = {
  display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12,
  border: "1px solid #e3e6ee", background: "#ffffff", color: "#0b0e16", fontSize: 13, minWidth: 160, maxWidth: 340,
};
const cardTitle: CSSProperties = { fontWeight: 700, fontSize: 11, letterSpacing: "0.04em", textTransform: "uppercase", color: "#5b6478" };
const btnStyle: CSSProperties = {
  border: "1px solid #c9cede", background: "#f6f7fa", color: "#0b0e16", borderRadius: 8,
  padding: "6px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer",
};
const inputStyle: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #c9cede", borderRadius: 8, padding: "6px 8px", fontSize: 13, background: "#fff", color: "#0b0e16" };
const mediaError = (text: string) => <span role="alert" style={{ color: "#b42318", fontSize: 12 }}>{text}</span>;

interface Batch2Props {
  node: ProjectModelComponent;
  props: PropsMap;
  styles: Record<string, string | number | boolean>;
  base: CSSProperties;
  runtime: ScreenRuntime | null;
  emit: (componentId: string | null, event: string) => void;
  setProps: (componentId: string, patch: PropsMap) => void;
}

function FilePickButton({ accept, label, onFile, style }: {
  accept: string; label: string; onFile: (file: File) => void; style: CSSProperties;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        aria-hidden="true"
        tabIndex={-1}
        style={{ display: "none" }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = "";
          if (file) onFile(file);
        }}
      />
      <button type="button" onClick={() => inputRef.current?.click()} style={style}>{label}</button>
    </>
  );
}

interface LottieData { anim: Record<string, unknown>; info: LottieInfo }

function LottieSvg({ data, speed, loop, playing, onDone }: {
  data: LottieData; speed: number; loop: boolean; playing: boolean; onDone: () => void;
}) {
  const [time, setTime] = useState(0);
  const timeRef = useRef(0);
  const doneRef = useRef(false);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      timeRef.current += dt * Math.max(0.1, Math.min(5, speed));
      if (timeRef.current >= data.info.durationMs) {
        if (loop) timeRef.current = timeRef.current % data.info.durationMs;
        else {
          timeRef.current = data.info.durationMs;
          setTime(timeRef.current);
          if (!doneRef.current) { doneRef.current = true; onDone(); }
          return;
        }
      }
      setTime(timeRef.current);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [data, playing, loop, speed, onDone]);
  const shapes = b2LottieSample(data.anim, time);
  return (
    <svg role="img" aria-label="Lottie animation" viewBox={`0 0 ${data.info.width} ${data.info.height}`} style={{ width: "100%", height: "100%", display: "block" }}>
      {shapes.map((s) => (
        <g key={s.id} transform={`translate(${s.x} ${s.y}) rotate(${s.rot}) scale(${s.sx} ${s.sy}) translate(${-s.ax} ${-s.ay})`} opacity={s.opacity}>
          {s.kind === "ellipse"
            ? <ellipse cx={0} cy={0} rx={s.w / 2} ry={s.h / 2} fill={s.color} />
            : <rect x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} rx={s.radius} fill={s.color} />}
        </g>
      ))}
    </svg>
  );
}

function BouncingObject({ node, props, styles, base, runtime, emit, setProps, kind }: Batch2Props & { kind: "ball" | "sprite" }) {
  const stageW = b2Number(styles.width, 260, 80, 800);
  const stageH = b2Number(styles.height, 160, 60, 800);
  const objW = kind === "ball" ? b2Number(props.radius, 24, 4, 200) * 2 : b2Number(props.width, 64, 8, 512);
  const objH = kind === "ball" ? objW : b2Number(props.height, 64, 8, 512);
  const bounce = b2Number(props.bounce, 0.85, 0, 1);
  const gravity = b2Number(props.gravity, 0, 0, 3000);
  const playing = props.playing === true;
  const apiRef = useRef({ emit, setProps, runtime });
  apiRef.current = { emit, setProps, runtime };
  // Model defaults are the Reset target; runtime props keep the paused position.
  const initialRef = useRef({
    x: b2Number(node.props?.x, 20), y: b2Number(node.props?.y, 20),
    vx: b2Number(node.props?.vx, 100), vy: b2Number(node.props?.vy, 80),
  });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [measuredW, setMeasuredW] = useState(stageW);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setMeasuredW(Math.max(1, el.clientWidth || stageW));
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageW]);
  const boundW = Math.min(stageW, measuredW || stageW);
  const [pos, setPos] = useState(() => ({ x: b2Number(props.x, 20), y: b2Number(props.y, 20) }));
  const posRef = useRef(pos);
  const velRef = useRef({ vx: b2Number(props.vx, 100), vy: b2Number(props.vy, 80) });

  useEffect(() => {
    if (!playing) {
      const next = { x: b2Number(props.x, 20), y: b2Number(props.y, 20) };
      posRef.current = next;
      setPos(next);
      velRef.current = { vx: b2Number(props.vx, 100), vy: b2Number(props.vy, 80) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when playback stops
  }, [playing, props.x, props.y, props.vx, props.vy]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      let { x, y } = posRef.current;
      let { vx, vy } = velRef.current;
      vy += gravity * dt;
      x += vx * dt;
      y += vy * dt;
      let collided = false;
      const maxX = Math.max(0, boundW - objW);
      const maxY = Math.max(0, stageH - objH);
      // Reflect only when moving into the wall, so bounce=0 does not repeat collide.
      if (x <= 0) { x = 0; if (vx < 0) { if (Math.abs(vx) > 1) collided = true; vx = Math.abs(vx) * bounce; } }
      else if (x >= maxX) { x = maxX; if (vx > 0) { if (Math.abs(vx) > 1) collided = true; vx = -Math.abs(vx) * bounce; } }
      if (y <= 0) { y = 0; if (vy < 0) { if (Math.abs(vy) > 1) collided = true; vy = Math.abs(vy) * bounce; } }
      else if (y >= maxY) { y = maxY; if (vy > 0) { if (Math.abs(vy) > 1) collided = true; vy = -Math.abs(vy) * bounce; } }
      posRef.current = { x, y };
      velRef.current = { vx, vy };
      setPos({ x, y });
      if (collided) apiRef.current.emit(node.id, "collide");
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, gravity, bounce, boundW, stageH, objW, objH, node.id]);

  const toggle = () => {
    if (playing) {
      setProps(node.id, { playing: false, x: Math.round(posRef.current.x), y: Math.round(posRef.current.y) });
    } else {
      setProps(node.id, { playing: true });
    }
    emit(node.id, "change");
  };
  const reset = () => {
    const next = { x: initialRef.current.x, y: initialRef.current.y };
    posRef.current = next;
    velRef.current = { vx: initialRef.current.vx, vy: initialRef.current.vy };
    setPos(next);
    setProps(node.id, { x: next.x, y: next.y, playing: false });
    emit(node.id, "change");
  };
  const src = kind === "sprite" ? b2ResolveSrc(props.picture, runtime?.model.assets, imageUrl) : "";
  return (
    <div style={{ ...base, height: "auto", display: "flex", flexDirection: "column", gap: 6, width: stageW, maxWidth: "100%", minWidth: 0 }}>
      <div
        ref={stageRef}
        role="application"
        aria-label={kind === "ball" ? "Ball stage" : "Image Sprite stage"}
        style={{ position: "relative", width: "100%", height: stageH, overflow: "hidden", borderRadius: typeof styles.radius === "number" || typeof styles.radius === "string" ? styles.radius : 12, border: "1px solid #e3e6ee" }}
      >
        {kind === "ball" ? (
          <button
            type="button"
            aria-label="Ball"
            onClick={() => emit(node.id, "click")}
            style={{ position: "absolute", left: pos.x, top: pos.y, width: objW, height: objH, borderRadius: "50%", border: "none", padding: 0, cursor: "pointer", background: String(props.color ?? "#5743d9") }}
          />
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-supplied sprite image
          <img
            src={src}
            alt={String(props.alt ?? "Sprite")}
            onClick={() => emit(node.id, "click")}
            style={{ position: "absolute", left: pos.x, top: pos.y, width: objW, height: objH, objectFit: "contain", cursor: "pointer", userSelect: "none" }}
          />
        ) : (
          <button
            type="button"
            aria-label="Image Sprite (no picture)"
            onClick={() => emit(node.id, "click")}
            style={{ position: "absolute", left: pos.x, top: pos.y, width: objW, height: objH, border: "1px dashed #8a91a3", borderRadius: 8, background: "#e9ebf2", color: "#5b6478", fontSize: 11, cursor: "pointer" }}
          >
            image
          </button>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <button type="button" onClick={toggle} style={btnStyle}>{playing ? "Pause" : "Play"}</button>
        <button type="button" onClick={reset} style={btnStyle}>Reset</button>
        <span style={{ ...muted, fontFamily: "monospace" }}>({Math.round(pos.x)}, {Math.round(pos.y)})</span>
      </div>
    </div>
  );
}

export function Batch2RuntimeNode(input: Batch2Props & { childNodes: ReactNode[] }) {
  const { node, props, styles, base, runtime, emit, setProps } = input;
  const apiRef = useRef({ emit, setProps, runtime });
  apiRef.current = { emit, setProps, runtime };
  const text = (key: string, fallback = ""): string => {
    const v = props[key];
    return v === undefined || v === null ? fallback : String(v);
  };
  const srcOf = (raw: unknown) => b2ResolveSrc(raw, runtime?.model.assets, imageUrl);

  // Refs for hardware media cleanup.
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recorderTypeRef = useRef<"audio" | "video">("audio");
  const recStartRef = useRef(0);
  const recognitionRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const objectUrlRef = useRef<string>("");
  const animationRef = useRef<Animation | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editorImageRef = useRef<HTMLImageElement | null>(null);
  const [editorLoaded, setEditorLoaded] = useState(false);

  const mountedRef = useRef(true);
  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try { rec.stop(); } catch { /* ignore */ }
      }
      recorderRef.current = null;
      stopStream();
      try { recognitionRef.current?.abort?.(); } catch { /* ignore */ }
      recognitionRef.current = null;
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      animationRef.current?.cancel();
    };
  }, []);

  // --- Metadata component ---------------------------------------------------
  useEffect(() => {
    if (node.type !== "metadata") return;
    const raw = String(props.src ?? "").trim();
    if (!raw) {
      apiRef.current.setProps(node.id, { width: 0, height: 0, duration: 0, mime: "", lastError: "" });
      return;
    }
    const url = srcOf(raw);
    let cancelled = false;
    const kind = String(props.mediaType ?? "auto");
    const done = (patch: PropsMap) => {
      if (cancelled) return;
      apiRef.current.setProps(node.id, { ...patch, lastError: "" });
      apiRef.current.emit(node.id, "load");
      apiRef.current.emit(node.id, "done");
    };
    const fail = (msg: string) => {
      if (cancelled) return;
      apiRef.current.setProps(node.id, { width: 0, height: 0, duration: 0, mime: "", lastError: msg });
    };
    const isAudioHint = raw.startsWith("data:audio/") || /\.(mp3|wav|ogg|oga|m4a|aac|flac)(\?|$)/i.test(raw);
    const isImage = kind === "image" || (kind === "auto" && (/\.(png|jpe?g|gif|webp|svg|bmp)(\?|$)/i.test(raw) || raw.startsWith("data:image/")));
    if (isImage) {
      const img = new Image();
      img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight, duration: 0, mime: "image" });
      img.onerror = () => fail("Could not load image metadata. Check the URL and CORS access.");
      img.src = url;
      return () => { cancelled = true; img.onload = null; img.onerror = null; };
    }
    const mediaKind = kind === "audio" || (kind === "auto" && isAudioHint) ? "audio" : "video";
    const el = document.createElement(mediaKind);
    el.preload = "metadata";
    el.onloadedmetadata = () => done({
      width: mediaKind === "video" && "videoWidth" in el ? Number(el.videoWidth) || 0 : 0,
      height: mediaKind === "video" && "videoHeight" in el ? Number(el.videoHeight) || 0 : 0,
      duration: Number.isFinite(el.duration) ? Math.round(el.duration * 100) / 100 : 0,
      mime: mediaKind,
    });
    el.onerror = () => fail("Could not load media metadata. Check the URL, format and CORS access.");
    el.src = url;
    return () => { cancelled = true; el.onloadedmetadata = null; el.onerror = null; el.removeAttribute("src"); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resolve on src/type changes
  }, [node.id, node.type, props.src, props.mediaType]);

  // --- Lottie loader --------------------------------------------------------
  const inlineLottie = useMemo(() => {
    if (node.type !== "lottie") return null;
    const raw = String(props.animation ?? "").trim();
    if (!raw) return null;
    const parsed = b2ParseLottie(raw);
    return "error" in parsed ? { error: parsed.error } : parsed;
  }, [node.type, props.animation]);
  const [remoteLottie, setRemoteLottie] = useState<LottieData | null>(null);
  const [remoteLottieError, setRemoteLottieError] = useState("");
  useEffect(() => {
    if (node.type !== "lottie") return;
    const raw = String(props.src ?? "").trim();
    if (!raw) { setRemoteLottie(null); setRemoteLottieError(""); return; }
    let cancelled = false;
    const ctrl = new AbortController();
    const url = srcOf(raw);
    fetch(url, { signal: ctrl.signal })
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then((json) => {
        const parsed = b2ParseLottie(json);
        if ("error" in parsed) throw new Error(parsed.error);
        if (cancelled) return;
        setRemoteLottie(parsed);
        setRemoteLottieError("");
        apiRef.current.setProps(node.id, { lastError: "" });
        apiRef.current.emit(node.id, "load");
      })
      .catch((err) => {
        if (cancelled || ctrl.signal.aborted) return;
        const msg = b2FileError(err);
        setRemoteLottie(null);
        setRemoteLottieError(msg);
        apiRef.current.setProps(node.id, { lastError: msg });
      });
    return () => { cancelled = true; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- src load only
  }, [node.id, node.type, props.src]);
  const inlineLottieData = inlineLottie && !("error" in inlineLottie) ? inlineLottie : null;
  const lottieData = remoteLottie ?? inlineLottieData;
  const lottieError = remoteLottieError || (inlineLottie && "error" in inlineLottie ? inlineLottie.error : "") || text("lastError");
  const emittedInlineLoad = useRef(false);
  useEffect(() => {
    if (node.type !== "lottie" || !inlineLottieData || String(props.src ?? "").trim() || emittedInlineLoad.current) return;
    emittedInlineLoad.current = true;
    apiRef.current.emit(node.id, "load");
  }, [node.id, node.type, inlineLottieData, props.src]);

  // --- Image Editor drawing -------------------------------------------------
  useEffect(() => {
    if (node.type !== "image-editor") return;
    const raw = String(props.src ?? "").trim();
    setEditorLoaded(false);
    if (!raw) { editorImageRef.current = null; return; }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      editorImageRef.current = img;
      setEditorLoaded(true);
      apiRef.current.setProps(node.id, { lastError: "" });
    };
    img.onerror = () => {
      if (cancelled) return;
      editorImageRef.current = null;
      apiRef.current.setProps(node.id, { lastError: "Image failed to load. Check the URL and CORS access." });
    };
    img.src = srcOf(raw);
    return () => { cancelled = true; img.onload = null; img.onerror = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- source change only
  }, [node.id, node.type, props.src]);
  useEffect(() => {
    if (node.type !== "image-editor" || !editorLoaded) return;
    const img = editorImageRef.current;
    const canvas = editorCanvasRef.current;
    if (!img || !canvas) return;
    const rotation = b2NormalizeRotation(props.rotation);
    const quarter = rotation === 90 || rotation === 270;
    const maxDim = 900;
    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
    canvas.width = quarter ? h : w;
    canvas.height = quarter ? w : h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    const filter = `${b2FilterCss(props.filter)} brightness(${b2Number(props.brightness, 100, 0, 200)}%)`;
    ctx.filter = filter === "none brightness(100%)" ? "none" : filter;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }, [node.type, editorLoaded, props.filter, props.rotation, props.brightness]);

  // --- Handlers -------------------------------------------------------------
  const readFile = (targetKey: "src" | "photo" | "video" | "audio") => async (file: File) => {
    try {
      const data = await b2ReadFileAsDataUrl(file);
      const patch: PropsMap = { fileName: file.name, fileSize: file.size, fileType: file.type, lastError: "", [targetKey]: data };
      apiRef.current.setProps(node.id, patch);
      apiRef.current.emit(node.id, "change");
    } catch (err) {
      apiRef.current.setProps(node.id, { lastError: b2FileError(err) });
    }
  };

  const insecureMessage = (label: string) => `${label} needs a secure connection (HTTPS) or the installed app.`;

  const startCamera = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setProps(node.id, { lastError: b2CapabilityError("Camera (getUserMedia)"), active: false });
      return;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setProps(node.id, { lastError: insecureMessage("Camera"), active: false });
      return;
    }
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: text("facing", "environment") }, audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setProps(node.id, { active: true, lastError: "" });
    } catch (err) {
      stopStream();
      setProps(node.id, { active: false, lastError: b2MediaErrorMessage(err, "camera") });
    }
  };
  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setProps(node.id, { lastError: "Start the camera before taking a photo" });
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setProps(node.id, { lastError: "Canvas is not available" }); return; }
    ctx.drawImage(video, 0, 0);
    try {
      const photo = canvas.toDataURL("image/jpeg", 0.9);
      stopStream();
      setProps(node.id, { photo, active: false, lastError: "" });
      emit(node.id, "change");
    } catch (err) {
      setProps(node.id, { lastError: b2FileError(err) });
    }
  };
  const stopCamera = () => {
    stopStream();
    setProps(node.id, { active: false });
  };

  const startRecording = async (kind: "audio" | "video") => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setProps(node.id, { lastError: b2CapabilityError(kind === "audio" ? "Microphone (getUserMedia)" : "Camcorder (getUserMedia)"), recording: false });
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setProps(node.id, { lastError: b2CapabilityError("MediaRecorder"), recording: false });
      return;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setProps(node.id, { lastError: insecureMessage(kind === "audio" ? "Microphone" : "Camcorder"), recording: false });
      return;
    }
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === "audio"
          ? { audio: true }
          : { video: { facingMode: text("facing", "environment") }, audio: true },
      );
      streamRef.current = stream;
      if (kind === "video" && videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorderTypeRef.current = kind;
      recStartRef.current = Date.now();
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        recorderRef.current = null;
        const durationMs = Date.now() - recStartRef.current;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || (kind === "audio" ? "audio/webm" : "video/webm") });
        const reader = new FileReader();
        reader.onload = () => {
          if (!mountedRef.current) return;
          const data = String(reader.result ?? "");
          const patch: PropsMap = { recording: false, durationMs, lastError: "" };
          patch[kind === "audio" ? "audio" : "video"] = data;
          if (kind === "audio") patch.fileName = `recording-${Date.now()}.webm`;
          apiRef.current.setProps(node.id, patch);
          apiRef.current.emit(node.id, "change");
          apiRef.current.emit(node.id, "done");
        };
        reader.onerror = () => { if (mountedRef.current) apiRef.current.setProps(node.id, { recording: false, lastError: "Could not read the recording" }); };
        reader.readAsDataURL(blob);
        stopStream();
      };
      recorder.onerror = () => {
        recorderRef.current = null;
        stopStream();
        if (mountedRef.current) setProps(node.id, { recording: false, lastError: "Recording failed" });
      };
      recorderRef.current = recorder;
      recorder.start();
      setProps(node.id, { recording: true, lastError: "" });
    } catch (err) {
      stopStream();
      setProps(node.id, { recording: false, lastError: b2MediaErrorMessage(err, kind === "audio" ? "microphone" : "camera") });
    }
  };
  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
    else stopStream();
  };

  const startSpeech = () => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setProps(node.id, { listening: false, lastError: `${b2CapabilityError("Speech Recognition")}. Type the transcript manually below instead.` });
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = text("language", "en-US");
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: SpeechEventLike) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? "";
        apiRef.current.setProps(node.id, { transcript, listening: false, lastError: "" });
        apiRef.current.emit(node.id, "change");
        apiRef.current.emit(node.id, "done");
      };
      rec.onerror = (event: { error?: string }) => {
        apiRef.current.setProps(node.id, { listening: false, lastError: b2SpeechErrorMessage(event.error) });
      };
      rec.onend = () => apiRef.current.setProps(node.id, { listening: false });
      recognitionRef.current = rec;
      rec.start();
      setProps(node.id, { listening: true, lastError: "" });
    } catch (err) {
      setProps(node.id, { listening: false, lastError: b2FileError(err) });
    }
  };
  const stopSpeech = () => {
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    recognitionRef.current = null;
    setProps(node.id, { listening: false });
  };

  const runOcr = async () => {
    const raw = text("src").trim();
    if (!raw) { setProps(node.id, { lastError: "Enter an image URL or choose an image" }); return; }
    const Detector = (window as unknown as { TextDetector?: new () => { detect: (source: CanvasImageSource) => Promise<{ rawText?: string; detectedText?: string }[]> } }).TextDetector;
    if (!Detector) {
      setProps(node.id, { lastError: `${b2CapabilityError("OCR (TextDetector)")}. Use a browser with TextDetector, or type the text manually below.` });
      return;
    }
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Image failed to load. Check the URL and CORS access."));
        img.src = srcOf(raw);
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d")?.drawImage(img, 0, 0);
      const results = await new Detector().detect(canvas);
      const out = results.map((r) => r.rawText ?? r.detectedText ?? "").filter(Boolean).join("\n");
      setProps(node.id, { text: out, lastError: out ? "" : "No text was recognized in the image" });
      emit(node.id, "done");
    } catch (err) {
      setProps(node.id, { lastError: b2FileError(err) });
    }
  };

  const runQr = async () => {
    const raw = text("src").trim();
    if (!raw) { setProps(node.id, { lastError: "Enter an image URL or choose an image" }); return; }
    const Detector = (window as unknown as {
      BarcodeDetector?: (new (opts?: { formats?: string[] }) => { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> }) & { getSupportedFormats?: () => Promise<string[]> };
    }).BarcodeDetector;
    if (!Detector) {
      setProps(node.id, { lastError: `${b2CapabilityError("QR scanner (BarcodeDetector)")}. Use a browser with BarcodeDetector, or type the result manually below.` });
      return;
    }
    try {
      if (typeof Detector.getSupportedFormats === "function") {
        const formats = await Detector.getSupportedFormats().catch(() => [] as string[]);
        if (Array.isArray(formats) && formats.length > 0 && !formats.includes("qr_code")) {
          setProps(node.id, { lastError: "QR scanning (qr_code) is not supported in this browser. Type the result manually below." });
          return;
        }
      }
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Image failed to load. Check the URL and CORS access."));
        img.src = srcOf(raw);
      });
      const results = await new Detector({ formats: ["qr_code"] }).detect(img);
      const result = results.map((r) => r.rawValue ?? "").filter(Boolean).join("\n");
      setProps(node.id, { result, lastError: result ? "" : "No QR code found in the image" });
      emit(node.id, "done");
    } catch (err) {
      setProps(node.id, { lastError: b2FileError(err) });
    }
  };

  const translate = async () => {
    const built = b2TranslateRequest({ text: props.text, sourceLang: props.sourceLang, targetLang: props.targetLang });
    if (!built.ok) { setProps(node.id, { lastError: built.error }); return; }
    try {
      const res = await fetch(B2_TRANSLATE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(built.body),
      });
      const json: unknown = await res.json().catch(() => null);
      const parsed = b2TranslateResult(json);
      if ("error" in parsed) { setProps(node.id, { lastError: parsed.error }); return; }
      if (!res.ok) { setProps(node.id, { lastError: `Translation failed (HTTP ${res.status})` }); return; }
      setProps(node.id, { translatedText: parsed.text, lastError: "" });
      emit(node.id, "done");
    } catch (err) {
      setProps(node.id, { lastError: `Translation service is unavailable: ${b2FileError(err)}` });
    }
  };

  const playAnimation = () => {
    const box = previewBoxRef.current;
    if (!box) return;
    const duration = b2Number(props.durationMs, 600, 50, 10000);
    const easing = text("easing", "ease-out");
    const preset = text("preset", "fade-in");
    const frames: Keyframe[] = preset === "fade-in" ? [{ opacity: 0 }, { opacity: 1 }]
      : preset === "slide-up" ? [{ transform: "translateY(24px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }]
        : preset === "scale-in" ? [{ transform: "scale(0.4)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }]
          : preset === "spin" ? [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }]
            : [{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }];
    animationRef.current?.cancel();
    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    if (typeof box.animate === "function") {
      try {
        const animation = box.animate(frames, { duration, easing, fill: "both" });
        animationRef.current = animation;
        animation.onfinish = () => { setProps(node.id, { playing: false }); emit(node.id, "done"); };
        animation.oncancel = () => { /* cancelled by restart/unmount */ };
      } catch (err) {
        setProps(node.id, { playing: false, lastError: b2FileError(err) });
        return;
      }
    } else {
      // Fallback without Web Animations: apply the start state, then transition.
      box.style.transition = "none";
      if (preset === "fade-in") box.style.opacity = "0";
      else if (preset === "slide-up") { box.style.opacity = "0"; box.style.transform = "translateY(24px)"; }
      else if (preset === "scale-in") { box.style.opacity = "0"; box.style.transform = "scale(0.4)"; }
      else if (preset === "spin") box.style.transform = "rotate(0deg)";
      else box.style.transform = "scale(1.25)";
      requestAnimationFrame(() => {
        box.style.transition = `opacity ${duration}ms ${easing}, transform ${duration}ms ${easing}`;
        box.style.opacity = "1";
        box.style.transform = preset === "spin" ? "rotate(360deg)" : preset === "pulse" ? "scale(1)" : "none";
      });
      animTimerRef.current = setTimeout(() => { setProps(node.id, { playing: false }); emit(node.id, "done"); }, duration);
    }
    setProps(node.id, { playing: true });
  };

  // ---------------- Render ----------------
  switch (node.type) {
    /* ---------------- Media ---------------- */
    case "audio-picker":
    case "image-picker":
    case "video-picker": {
      const accept = node.type === "audio-picker" ? "audio/*" : node.type === "image-picker" ? "image/*" : "video/*";
      const src = srcOf(text("src"));
      const label = node.type === "audio-picker" ? "Choose audio" : node.type === "image-picker" ? "Choose image" : "Choose video";
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>{node.type === "audio-picker" ? "Audio Picker" : node.type === "image-picker" ? "Image Picker" : "Video Picker"}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <FilePickButton accept={accept} label={label} onFile={readFile("src")} style={btnStyle} />
            <span style={muted}>{text("fileName") || "No file selected"}</span>
          </div>
          {src ? (
            node.type === "audio-picker" ? (
              <audio controls src={src} style={{ width: "100%" }} aria-label="Audio preview" />
            ) : node.type === "image-picker" ? (
              // eslint-disable-next-line @next/next/no-img-element -- user-selected image preview
              <img src={src} alt={text("alt", "Selected image")} style={{ maxWidth: "100%", maxHeight: 160, objectFit: "contain", borderRadius: 8 }} />
            ) : (
              <video controls src={src} style={{ width: "100%", maxHeight: 180, borderRadius: 8, background: "#000" }} />
            )
          ) : null}
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "video-player": {
      const src = srcOf(text("src"));
      if (!src) {
        return <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}><span style={cardTitle}>Video Player</span><span style={muted}>Set a video URL or asset name in the inspector</span></div>;
      }
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 4, maxWidth: "100%" }}>
          <video
            controls
            playsInline
            src={src}
            poster={srcOf(text("poster")) || undefined}
            muted={props.muted === true}
            loop={props.loop === true}
            ref={(el) => {
              if (el) {
                el.volume = Math.max(0, Math.min(1, b2Number(props.volume, 100, 0,100) / 100));
                runtime?.registerMedia(node.id, el);
              } else runtime?.unregisterMedia(node.id);
            }}
            onPlay={() => emit(node.id, "play")}
            onPause={() => emit(node.id, "pause")}
            onEnded={() => emit(node.id, "ended")}
            onError={() => { setProps(node.id, { lastError: "Video failed to load. Check the URL, format and network access." }); emit(node.id, "error"); }}
            aria-label="Video player"
            style={{ ...base, width: "100%", display: "block", background: String(styles.background ?? "#0b0e16") }}
          />
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "device-camera": {
      const photo = srcOf(text("photo"));
      const active = props.active === true;
      return (
        <div style={{ ...base, height: "auto", ...cardStyle, maxWidth: "100%", background: "#ffffff", color: "#0b0e16" }}>
          <span style={cardTitle}>Camera</span>
          {/* eslint-disable-next-line @next/next/no-video -- live camera preview has no media file source */}
          <video ref={videoRef} playsInline muted aria-label="Camera preview" style={{ width: "100%", height: b2Number(styles.height, 220, 120, 800), objectFit: "cover", borderRadius: 8, background: "#0b0e16", display: active ? "block" : "none" }} />
          {!active && photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- captured photo data URL
            <img src={photo} alt="Captured photo" style={{ maxWidth: "100%", maxHeight: 220, objectFit: "contain", borderRadius: 8 }} />
          ) : null}
          {!active && !photo ? <span style={muted}>Camera is off</span> : null}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {active ? (
              <>
                <button type="button" onClick={capturePhoto} style={btnStyle}>Capture photo</button>
                <button type="button" onClick={stopCamera} style={btnStyle}>Stop camera</button>
              </>
            ) : (
              <>
                <button type="button" onClick={startCamera} style={btnStyle}>Start camera</button>
                <FilePickButton accept="image/*" label="Choose photo instead" onFile={readFile("photo")} style={btnStyle} />
              </>
            )}
          </div>
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "camcorder": {
      const video = srcOf(text("video"));
      const recording = props.recording === true;
      return (
        <div style={{ ...base, height: "auto", ...cardStyle, maxWidth: "100%", background: "#ffffff", color: "#0b0e16" }}>
          <span style={cardTitle}>Camcorder</span>
          <video ref={videoRef} playsInline muted aria-label="Camcorder preview" style={{ width: "100%", height: b2Number(styles.height, 220, 120, 800), objectFit: "cover", borderRadius: 8, background: "#0b0e16", display: recording ? "block" : "none" }} />
          {!recording && video ? <video controls src={video} style={{ width: "100%", maxHeight: 220, borderRadius: 8, background: "#000" }} aria-label="Recorded clip" /> : null}
          {!recording && !video ? <span style={muted}>No recording yet</span> : null}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {recording ? (
              <button type="button" onClick={stopRecording} style={btnStyle}>Stop recording</button>
            ) : (
              <>
                <button type="button" onClick={() => void startRecording("video")} style={btnStyle}>Start recording</button>
                <FilePickButton accept="video/*" label="Choose video instead" onFile={readFile("video")} style={btnStyle} />
              </>
            )}
          </div>
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "sound-recorder": {
      const audio = srcOf(text("audio"));
      const recording = props.recording === true;
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>Sound Recorder</span>
          {audio ? <audio controls src={audio} style={{ width: "100%" }} aria-label="Recorded audio" /> : <span style={muted}>{recording ? "Recording…" : "No recording yet"}</span>}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {recording ? (
              <button type="button" onClick={stopRecording} style={btnStyle}>Stop recording</button>
            ) : (
              <>
                <button type="button" onClick={() => void startRecording("audio")} style={btnStyle}>Start recording</button>
                <FilePickButton accept="audio/*" label="Choose audio instead" onFile={readFile("audio")} style={btnStyle} />
              </>
            )}
          </div>
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "speech-recognizer": {
      const listening = props.listening === true;
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>Speech Recognizer</span>
          <button type="button" onClick={() => (listening ? stopSpeech() : startSpeech())} style={btnStyle}>{listening ? "Stop listening" : "Start listening"}</button>
          <div aria-live="polite" style={{ minHeight: 20, fontSize: 13 }}>{text("transcript") || (listening ? "Listening…" : "No transcript yet")}</div>
          <input
            type="text"
            aria-label="Transcript fallback"
            placeholder="Or type the transcript"
            value={text("transcript")}
            onChange={(event) => setProps(node.id, { transcript: event.target.value, lastError: "" })}
            onBlur={() => { if (text("transcript")) emit(node.id, "change"); }}
            style={inputStyle}
          />
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "metadata": {
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>Metadata</span>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>Dimensions</span><strong>{text("width") || 0} × {text("height") || 0}</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>Duration</span><strong>{b2Number(props.duration, 0)} s</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>Type</span><strong>{text("mime") || "—"}</strong></div>
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "ocr":
    case "qr-code": {
      const isQr = node.type === "qr-code";
      const src = srcOf(text("src"));
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>{isQr ? "QR Code" : "OCR"}</span>
          <input type="text" aria-label={isQr ? "QR image URL" : "OCR image URL"} placeholder="https://…" value={text("src")} onChange={(event) => setProps(node.id, { src: event.target.value })} style={inputStyle} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <FilePickButton accept="image/*" label="Choose image" onFile={readFile("src")} style={btnStyle} />
            <button type="button" onClick={() => { void (isQr ? runQr() : runOcr()); }} style={btnStyle}>{isQr ? "Scan QR" : "Recognize text"}</button>
          </div>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- user-selected image preview
            <img src={src} alt={isQr ? "QR source" : "OCR source"} style={{ maxWidth: "100%", maxHeight: 120, objectFit: "contain", borderRadius: 8 }} />
          ) : null}
          {isQr ? (
            <div style={{ wordBreak: "break-word", fontSize: 13 }}>{text("result") || "No scan result yet"}</div>
          ) : (
            <div style={{ whiteSpace: "pre-wrap", fontSize: 13, minHeight: 20 }}>{text("text") || "No text recognized yet"}</div>
          )}
          <input
            type="text"
            aria-label={isQr ? "QR result fallback" : "OCR text fallback"}
            placeholder={isQr ? "Or type the QR result" : "Or type the recognized text"}
            value={text(isQr ? "result" : "text")}
            onChange={(event) => setProps(node.id, isQr ? { result: event.target.value, lastError: "" } : { text: event.target.value, lastError: "" })}
            onBlur={() => { if (text(isQr ? "result" : "text")) emit(node.id, "change"); }}
            style={inputStyle}
          />
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "yandex-translate": {
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>Yandex Translate</span>
          <textarea aria-label="Text to translate" rows={2} value={text("text")} onChange={(event) => setProps(node.id, { text: event.target.value })} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
          <button type="button" onClick={() => { void translate(); }} style={btnStyle}>Translate</button>
          <div style={{ whiteSpace: "pre-wrap", fontSize: 13, minHeight: 20 }}>{text("translatedText") || "Translation appears here"}</div>
          <span style={muted}>Uses the server-side Yandex Cloud Translate API. No API key is stored in this project.</span>
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }

    /* ---------------- Drawing and Animation ---------------- */
    case "ball":
      return <BouncingObject {...input} kind="ball" />;
    case "image-sprite":
      return <BouncingObject {...input} kind="sprite" />;
    case "image-editor": {
      const raw = text("src").trim();
      const result = srcOf(text("result"));
      return (
        <div style={{ ...base, height: "auto", ...cardStyle, maxWidth: "100%", background: "#ffffff", color: "#0b0e16" }}>
          <span style={cardTitle}>Image Editor</span>
          <div style={{ width: "100%", height: b2Number(styles.height, 200, 100, 1200), display: "grid", placeItems: "center", overflow: "hidden", background: "#f4f5f8", borderRadius: 8 }}>
            {raw ? (
              <canvas ref={editorCanvasRef} aria-label="Edited image preview" style={{ maxWidth: "100%", maxHeight: "100%", display: editorLoaded ? "block" : "none" }} />
            ) : <span style={muted}>Set an image URL in the inspector</span>}
            {raw && !editorLoaded && !text("lastError") ? <span style={muted}>Loading image…</span> : null}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" onClick={() => { setProps(node.id, { rotation: (b2NormalizeRotation(props.rotation) + 90) % 360 }); emit(node.id, "change"); }} style={btnStyle}>Rotate 90°</button>
            <button type="button" onClick={() => { setProps(node.id, { filter: "none", rotation: 0, brightness: 100, result: "" }); emit(node.id, "change"); }} style={btnStyle}>Reset</button>
            <button
              type="button"
              disabled={!editorLoaded}
              onClick={() => {
                const canvas = editorCanvasRef.current;
                if (!canvas) return;
                try {
                  const data = canvas.toDataURL("image/png");
                  setProps(node.id, { result: data, lastError: "" });
                  emit(node.id, "change");
                  emit(node.id, "done");
                } catch (err) {
                  setProps(node.id, { lastError: `Could not export image: ${b2FileError(err)}` });
                }
              }}
              style={{ ...btnStyle, opacity: editorLoaded ? 1 : 0.5 }}
            >
              Apply
            </button>
          </div>
          {result ? <span style={{ ...muted, wordBreak: "break-all" }}>Result ready ({result.length} chars)</span> : null}
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    case "lottie": {
      const background = String(styles.background ?? "#ffffff");
      const speed = b2Number(props.speed, 1, 0.1, 5);
      const supportedShapes = lottieData ? b2LottieSample(lottieData.anim, 0).length : 0;
      const unsupported = lottieData?.info.unsupported ?? [];
      const note = lottieData
        ? (supportedShapes === 0 ? "No supported shape layers (el/rc) in this Lottie file" : "")
          + (unsupported.length ? `${supportedShapes === 0 ? " · " : ""}Subset renderer: not rendered — ${unsupported.join(", ")}` : "")
        : "";
      return (
        <div
          role="button"
          tabIndex={0}
          aria-label="Lottie animation"
          onClick={() => emit(node.id, "click")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") emit(node.id, "click"); }}
          style={{ ...base, position: "relative", width: b2Number(styles.width, 240, 80, 1200), maxWidth: "100%", height: b2Number(styles.height, 180, 80, 1200), background, overflow: "hidden", cursor: "pointer", display: "grid", placeItems: "center" }}
        >
          {lottieData ? (
            <LottieSvg data={lottieData} speed={speed} loop={props.loop !== false} playing={props.playing !== false} onDone={() => emit(node.id, "done")} />
          ) : (
            <span style={muted}>{lottieError || "Set a Lottie JSON URL or inline JSON in the inspector"}</span>
          )}
          {lottieData && (lottieError || note) ? (
            <span style={{ ...muted, position: "absolute", left: 4, right: 4, bottom: 4, textAlign: "center", background: "rgb(255 255 255 / 0.85)", borderRadius: 4, padding: "1px 4px" }}>
              {lottieError || note}
            </span>
          ) : null}
        </div>
      );
    }
    case "animation-utilities": {
      const playing = props.playing === true;
      return (
        <div style={{ ...base, ...cardStyle, maxWidth: "100%" }}>
          <span style={cardTitle}>Animation Utilities</span>
          <div style={{ display: "grid", placeItems: "center", height: 92, background: "#f4f5f8", borderRadius: 10, overflow: "hidden" }}>
            <div ref={previewBoxRef} aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, background: String(styles.color ?? "#5743d9"), opacity: playing ? 1 : 0.9 }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => { playAnimation(); }} style={btnStyle}>{playing ? "Play again" : "Play animation"}</button>
            <span style={muted}>{text("preset", "fade-in")} · {b2Number(props.durationMs, 600, 50, 10000)} ms</span>
          </div>
          {text("lastError") ? mediaError(text("lastError")) : null}
        </div>
      );
    }
    default:
      return <div style={base}>{String(props.text ?? node.type)}</div>;
  }
}

interface SpeechEventLike { results?: Array<Array<{ transcript?: string }>> }
interface SpeechRecognitionLike {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort?: () => void;
}
