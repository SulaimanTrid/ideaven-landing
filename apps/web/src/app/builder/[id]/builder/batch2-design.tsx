import type { CSSProperties, ReactNode } from "react";
import type { PropsMap } from "@/types/project";
import { b2FilterCss, b2LottieSample, b2Number, b2ParseLottie } from "@/lib/project-model/batch2-helpers";

const muted: CSSProperties = { color: "#8a91a3", fontSize: 12 };
const chip: CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, alignSelf: "flex-start",
  padding: "4px 10px", borderRadius: 8, border: "1px dashed #b8bfd0", background: "#f6f7fa", color: "#5b6478", fontSize: 11.5,
};

/** Static designer previews for Batch 2 components (no interactions). */
export function renderBatch2Design(args: {
  type: string;
  props: PropsMap;
  styles: Record<string, string | number | boolean>;
  base?: CSSProperties;
}): ReactNode | null {
  const { type, props, styles } = args;

  const field = (key: string, fallback = ""): string => {
    const v = props[key];
    return v === undefined || v === null ? fallback : String(v);
  };

  switch (type) {
    case "audio-picker":
    case "sound-recorder":
      return <div style={chip}>◈ {type === "audio-picker" ? "Audio Picker" : "Sound Recorder"} · {field("fileName") || "choose or record audio"}</div>;
    case "video-picker":
      return <div style={chip}>◈ Video Picker · {field("fileName") || "choose a video"}</div>;
    case "video-player": {
      const src = field("src");
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
          <div style={{ display: "grid", placeItems: "center", height: 92, borderRadius: 8, background: "#0b0e16", color: "#c9cede", fontSize: 12 }}>▶ {src ? "Video Player" : "Set a video URL"}</div>
          {src ? <span style={{ ...muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{src}</span> : null}
        </div>
      );
    }
    case "device-camera":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center", justifyContent: "center", width: "100%", height: "100%", minHeight: 80, borderRadius: 8, background: "#0b0e16", color: "#c9cede", fontSize: 12 }}>
          <span aria-hidden="true" style={{ fontSize: 22 }}>◉</span>
          <span>Camera · {field("photo") ? "photo captured" : "start camera in preview"}</span>
        </div>
      );
    case "camcorder":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center", justifyContent: "center", width: "100%", height: "100%", minHeight: 80, borderRadius: 8, background: "#0b0e16", color: "#c9cede", fontSize: 12 }}>
          <span aria-hidden="true" style={{ fontSize: 22 }}>●</span>
          <span>Camcorder · {field("video") ? "clip recorded" : "record in preview"}</span>
        </div>
      );
    case "speech-recognizer":
      return <div style={chip}>◈ Speech Recognizer · {field("transcript") || field("language", "en-US")}</div>;
    case "metadata":
      return <div style={chip}>◈ Metadata · {field("width") || 0} × {field("height") || 0} · {b2Number(props.duration, 0)} s</div>;
    case "ocr":
      return <div style={chip}>◈ OCR · {field("src") ? "image ready" : "set an image"}</div>;
    case "qr-code":
      return <div style={chip}>◈ QR Code · {field("src") ? "image ready" : "set an image"}</div>;
    case "yandex-translate":
      return <div style={chip}>◈ Yandex Translate · {field("sourceLang", "en")} → {field("targetLang", "id")}</div>;
    case "image-picker": {
      const src = field("src");
      return src ? (
        // eslint-disable-next-line @next/next/no-img-element -- designer preview of user image
        <img src={src} alt={field("alt", "Selected image")} style={{ maxWidth: "100%", maxHeight: 120, objectFit: "contain", borderRadius: 8 }} />
      ) : <div style={chip}>◈ Image Picker · choose an image in preview</div>;
    }
    case "ball": {
      const radius = b2Number(props.radius, 24, 4, 200);
      return (
        <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 60, overflow: "hidden" }}>
          <span style={{ position: "absolute", left: b2Number(props.x, 40), top: b2Number(props.y, 40), width: radius * 2, height: radius * 2, borderRadius: "50%", background: String(props.color ?? "#5743d9"), display: "block" }} />
        </div>
      );
    }
    case "image-sprite": {
      const src = field("picture");
      const w = b2Number(props.width, 64, 8, 512);
      const h = b2Number(props.height, 64, 8, 512);
      return src ? (
        // eslint-disable-next-line @next/next/no-img-element -- designer preview of sprite image
        <img src={src} alt={field("alt", "Sprite")} style={{ width: w, height: h, objectFit: "contain", alignSelf: "flex-start" }} />
      ) : <div style={chip}>◈ Image Sprite · set a picture</div>;
    }
    case "image-editor": {
      const src = field("src");
      if (!src) return <div style={chip}>◈ Image Editor · set an image</div>;
      // eslint-disable-next-line @next/next/no-img-element -- designer preview of user image
      return <img src={src} alt="Image editor source" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", transform: `rotate(${b2Number(props.rotation, 0)}deg)`, filter: `${b2FilterCss(props.filter)} brightness(${b2Number(props.brightness, 100, 0, 200)}%)` }} />;
    }
    case "lottie": {
      const raw = field("animation").trim();
      const parsed = raw ? b2ParseLottie(raw) : null;
      if (!parsed || "error" in parsed) return <div style={chip}>◈ Lottie · set JSON or animation URL</div>;
      const shapes = b2LottieSample(parsed.anim, 0);
      return (
        <svg role="img" aria-label="Lottie preview" viewBox={`0 0 ${parsed.info.width} ${parsed.info.height}`} style={{ width: "100%", height: "100%", display: "block" }}>
          {shapes.map((s) => (
            <g key={s.id} transform={`translate(${s.x} ${s.y}) rotate(${s.rot}) scale(${s.sx} ${s.sy}) translate(${-s.ax} ${-s.ay})`} opacity={s.opacity}>
              {s.kind === "ellipse" ? <ellipse cx={0} cy={0} rx={s.w / 2} ry={s.h / 2} fill={s.color} /> : <rect x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} rx={s.radius} fill={s.color} />}
            </g>
          ))}
        </svg>
      );
    }
    case "animation-utilities":
      return <div style={chip}>◈ Animation Utilities · {field("preset", "fade-in")} · {b2Number(props.durationMs, 600, 50, 10000)} ms</div>;
    default:
      return null;
  }
}
