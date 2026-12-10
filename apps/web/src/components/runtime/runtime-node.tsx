"use client";

import { useEffect, useRef } from "react";
import { cssFor } from "@/app/builder/[id]/builder/renderer";
import { imageUrl } from "@/lib/api";
import { getDef } from "@/lib/project-model/registry";
import { CANVAS_ICON_PATHS } from "@/lib/project-model/icon-paths";
import type { ProjectModelComponent, PropsMap } from "@/types/project";

// Media elements whose initial props (volume/muted/loop) have already been
// applied. The ref callback is recreated on every render, so without this the
// props would overwrite a queued Player-block command each time.
const mediaPropsApplied = new WeakSet<HTMLMediaElement>();

/**
 * One interactive node of the live runtime rendering — the exact tree that
 * Preview mode uses. Shared with the public published-app page (roadmap 19)
 * so a published project executes the same model, the same way.
 */

export interface RuntimeNodeProps {
  node: ProjectModelComponent;
  runtime: import("@/lib/project-model/runtime").ScreenRuntime | null;
  emit: (componentId: string | null, event: string) => void;
  setProps: (componentId: string, patch: PropsMap) => void;
  canvases?: Map<string, HTMLCanvasElement>;
}

export function RuntimeNode({ node, runtime, emit, setProps, canvases }: RuntimeNodeProps) {
  const def = getDef(node.type);
  const styles = node.styles ?? {};
  const base = cssFor(styles);
  const props: PropsMap = runtime?.getComponentProps(node.id) ?? node.props ?? {};
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Register interactive canvas surfaces so draw blocks paint on the real
  // element, and paint the model's background onto it.
  useEffect(() => {
    if (node.type !== "canvas" || !canvasRef.current) return;
    canvases?.set(node.id, canvasRef.current);
    const ctx = canvasRef.current.getContext("2d");
    if (ctx) {
      ctx.fillStyle = typeof props.background === "string" ? props.background : "#ffffff";
      ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    return () => {
      canvases?.delete(node.id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- repaint only on mount/background change
  }, [node.id, node.type, props.background]);

  if (!def) {
    return <div style={{ ...base, color: "#8a91a3", fontSize: 13, padding: 12 }}>Unknown “{node.type}”</div>;
  }

  const icon = () => {
    const path = typeof props.name === "string" ? CANVAS_ICON_PATHS[props.name] : undefined;
    const size = typeof styles.fontSize === "number" ? styles.fontSize : 24;
    return path ? (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    ) : (
      <span style={{ fontSize: size * 0.5, color: "#8a91a3" }}>?</span>
    );
  };

  switch (node.type) {
    case "column":
    case "container":
    case "card":
      return (
        <div
          style={{
            ...base,
            display: "flex",
            flexDirection: "column",
            boxShadow: node.type === "card" ? "0 1px 3px rgb(16 24 40 / 0.08)" : undefined,
            minWidth: 0,
          }}
        >
          {(node.children ?? []).map((child) => (
            <RuntimeNode key={child.id} node={child} runtime={runtime} emit={emit} setProps={setProps} />
          ))}
        </div>
      );
    case "row":
      return (
        <div style={{ ...base, display: "flex", flexDirection: "row", minWidth: 0 }}>
          {(node.children ?? []).map((child) => (
            <RuntimeNode key={child.id} node={child} runtime={runtime} emit={emit} setProps={setProps} />
          ))}
        </div>
      );
    case "text":
      return <div style={{ ...base, whiteSpace: "pre-wrap", minWidth: 0 }}>{String(props.text ?? "")}</div>;
    case "button":
      return (
        <button
          type="button"
          onClick={() => emit(node.id, "click")}
          style={{
            ...base,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            alignSelf: "flex-start",
            userSelect: "none",
            cursor: "pointer",
            border: "none",
          }}
        >
          {String(props.label ?? "")}
        </button>
      );
    case "icon":
      return <span style={{ ...base, display: "inline-flex", alignSelf: "flex-start" }}>{icon()}</span>;
    case "image": {
      // "asset:<id>" resolves through the raw endpoint. On the public page
      // the visitor has no session, so project assets stay private — external
      // URLs render, stored assets show as unset rather than leaking bytes.
      const src = imageUrl(String(props.src ?? ""));
      const w = px(styles.width, "200px");
      const h = px(styles.height, "140px");
      if (src === "") {
        return (
          <div
            style={{
              ...base,
              width: w,
              height: h,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#f0f1f5",
              border: "1px dashed #c9cede",
              color: "#8a91a3",
              fontSize: 13,
            }}
          >
            Image — set a URL
          </div>
        );
      }
      // eslint-disable-next-line @next/next/no-img-element -- renders arbitrary model URLs inside the user's own preview
      return <img src={src} alt={String(props.alt ?? "")} style={{ ...base, width: w, height: h, background: "#f0f1f5" }} />;
    }
    case "text-input":
    case "password-input":
      return (
        <input
          type={node.type === "password-input" ? "password" : "text"}
          value={String(props.value ?? "")}
          placeholder={String(props.placeholder ?? "")}
          onChange={(event) => {
            setProps(node.id, { value: event.target.value });
            emit(node.id, "change");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") emit(node.id, "enter");
          }}
          style={{ ...base, alignSelf: "stretch" }}
        />
      );
    case "checkbox":
      return (
        <label style={{ ...base, display: "flex", alignItems: "center", gap: 8 }}>
          <input
            type="checkbox"
            checked={props.checked === true}
            onChange={(event) => {
              setProps(node.id, { checked: event.target.checked });
              emit(node.id, "change");
            }}
            style={{ width: 16, height: 16, accentColor: "#5743d9" }}
          />
          <span style={{ fontSize: px(styles.fontSize, "15px") }}>{String(props.label ?? "")}</span>
        </label>
      );
    case "switch": {
      const on = props.on === true;
      const active = typeof styles.color === "string" ? styles.color : "#5743d9";
      return (
        <button
          type="button"
          aria-pressed={on}
          onClick={() => {
            setProps(node.id, { on: !on });
            emit(node.id, "change");
          }}
          style={{
            ...base,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
          }}
        >
          <span style={{ width: 40, height: 22, borderRadius: 11, background: on ? active : "#c9cede", position: "relative" }}>
            <span
              style={{
                position: "absolute",
                top: 2,
                left: on ? 20 : 2,
                width: 18,
                height: 18,
                borderRadius: 9,
                background: "#ffffff",
                boxShadow: "0 1px 2px rgb(16 24 40 / 0.25)",
              }}
            />
          </span>
          <span style={{ fontSize: px(styles.fontSize, "15px"), color: "#0b0e16" }}>{String(props.label ?? "")}</span>
        </button>
      );
    }
    case "divider":
      return (
        <div
          style={{
            ...base,
            height: typeof styles.thickness === "number" ? styles.thickness : 1,
            background: typeof styles.color === "string" ? styles.color : "#e3e6ee",
            alignSelf: "stretch",
          }}
        />
      );
    case "spacer":
      return <div style={base} />;
    case "h-scroll":
      return (
        <div
          style={{
            ...base,
            display: "flex",
            flexDirection: "row",
            overflowX: "auto",
            overflowY: "hidden",
            minWidth: 0,
          }}
        >
          {(node.children ?? []).map((child) => (
            <RuntimeNode key={child.id} node={child} runtime={runtime} emit={emit} setProps={setProps} canvases={canvases} />
          ))}
        </div>
      );
    case "v-scroll":
      return (
        <div
          style={{
            ...base,
            display: "flex",
            flexDirection: "column",
            overflowY: "auto",
            overflowX: "hidden",
            minWidth: 0,
          }}
        >
          {(node.children ?? []).map((child) => (
            <RuntimeNode key={child.id} node={child} runtime={runtime} emit={emit} setProps={setProps} canvases={canvases} />
          ))}
        </div>
      );
    case "table": {
      const columns = typeof props.columns === "number" && props.columns > 0 ? props.columns : 2;
      return (
        <div
          style={{
            ...base,
            display: "grid",
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            minWidth: 0,
          }}
        >
          {(node.children ?? []).map((child) => (
            <RuntimeNode key={child.id} node={child} runtime={runtime} emit={emit} setProps={setProps} canvases={canvases} />
          ))}
        </div>
      );
    }
    case "listview": {
      const items = String(props.items ?? "")
        .split("\n")
        .map((item) => item.trim())
        .filter((item) => item !== "");
      const selection = String(props.selection ?? "");
      return (
        <div
          style={{
            ...base,
            alignSelf: "stretch",
            overflowY: "auto",
          }}
          role="listbox"
          aria-label="List"
        >
          {items.length === 0 ? (
            <div style={{ padding: 12, color: "#9aa1b2", fontSize: 13 }}>ListView: no items</div>
          ) : (
            items.map((item, index) => (
              <button
                key={index}
                type="button"
                onClick={() => {
                  setProps(node.id, { selection: item });
                  emit(node.id, "itemClick");
                }}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "10px 12px",
                  background: item === selection ? "#efecff" : "transparent",
                  borderTop: index === 0 ? "none" : "1px solid #eef0f4",
                  borderLeft: "none",
                  borderRight: "none",
                  borderBottom: "none",
                  cursor: "pointer",
                  color: "#0b0e16",
                  fontSize: "inherit",
                }}
              >
                {item}
              </button>
            ))
          )}
        </div>
      );
    }
    case "canvas":
      return (
        <canvas
          ref={canvasRef}
          width={390}
          height={typeof styles.height === "number" ? styles.height : 220}
          style={{ ...base, width: "100%", touchAction: "none", display: "block" }}
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = Math.round(((event.clientX - rect.left) / rect.width) * 390);
            const y = Math.round(((event.clientY - rect.top) / rect.height) * (typeof styles.height === "number" ? styles.height : 220));
            setProps(node.id, { lastX: x, lastY: y });
            emit(node.id, "touch");
          }}
        />
      );
    case "mediaplayer": {
      // Real media element: the runtime binds it via registerMedia so Player
      // blocks (play/pause/stop/seek/volume/mute) drive actual playback.
      const raw = String(props.source ?? "");
      const asset = runtime?.model.assets.find((a) => a.name === raw && a.kind === "audio")
        ?? runtime?.model.assets.find((a) => a.name === raw);
      const src = raw.startsWith("asset:")
        ? imageUrl(raw)
        : asset
          ? imageUrl(`asset:${asset.id}`)
          : /^(https?|data):/i.test(raw)
            ? raw
            : "";
      const isVideo = /\.(mp4|webm|ogv|ogg|mov|m4v)$/i.test(raw) || asset?.kind === "video";
      const register = runtime?.registerMedia;
      const unregister = runtime?.unregisterMedia;
      const setRef = (el: HTMLMediaElement | null) => {
        if (el) {
          if (!mediaPropsApplied.has(el)) {
            mediaPropsApplied.add(el);
            el.volume = Math.max(0, Math.min(1, (Number(props.volume) || 100) / 100));
            el.muted = props.muted === true;
            el.loop = props.loop === true;
          }
          register?.(node.id, el);
        } else {
          unregister?.(node.id);
        }
      };
      if (!src) {
        return (
          <div style={{ ...base, alignSelf: "flex-start", padding: "4px 10px", borderRadius: 8, border: "1px dashed #b8bfd0", background: "#f6f7fa", color: "#5b6478", fontSize: 11.5 }}>
            ◈ Player <span style={{ color: "#8a91a3" }}>(no source)</span>
          </div>
        );
      }
      const mediaStyle = { ...base, alignSelf: "flex-start" as const, maxWidth: "100%" };
      return isVideo ? (
        <video ref={setRef} src={src} controls style={mediaStyle} />
      ) : (
        <audio ref={setRef} src={src} controls style={mediaStyle} />
      );
    }
    case "clouddb": {
      const ns = String(props.namespace ?? "default");
      const last = String(props.lastValue ?? "");
      const error = String(props.lastError ?? "");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 4, alignSelf: "flex-start", maxWidth: 320, padding: "8px 10px", borderRadius: 10, border: "1px solid #d7dbe4", background: "#f9fafc", color: "#3b4252", fontSize: 12 }} title="CloudDB — owner-scoped cloud store (realtime)">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontFamily: "monospace", letterSpacing: "0.06em" }}>☁ CloudDB</span>
            <span style={{ marginLeft: "auto", color: "#8a91a3" }}>{ns}</span>
          </div>
          {error ? <span style={{ color: "#b4342f" }}>{error}</span> : last ? <span style={{ color: "#5b6478", whiteSpace: "pre-wrap", maxHeight: 80, overflow: "hidden" }}>{last.slice(0, 240)}</span> : <span style={{ color: "#8a91a3" }}>(no value yet)</span>}
          <button type="button" onClick={() => runtime?.clouddbSubscribe(ns)} style={{ alignSelf: "flex-start", padding: "3px 10px", borderRadius: 7, border: "1px solid #c3c9d6", background: "#eef1f6", color: "#2b3242", fontSize: 11.5, cursor: "pointer" }}>Subscribe</button>
        </div>
      );
    }
    case "webdb": {
      const url = String(props.url ?? "");
      const result = String(props.lastResult ?? "");
      const error = String(props.lastError ?? "");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 4, alignSelf: "flex-start", maxWidth: 320, padding: "8px 10px", borderRadius: 10, border: "1px solid #d7dbe4", background: "#f9fafc", color: "#3b4252", fontSize: 12 }} title="WebDB — your own authenticated REST endpoint">
          <span style={{ fontFamily: "monospace", letterSpacing: "0.06em" }}>▤ WebDB</span>
          {error ? <span style={{ color: "#b4342f" }}>{error}</span> : result ? <span style={{ color: "#5b6478", whiteSpace: "pre-wrap", maxHeight: 80, overflow: "hidden" }}>{result.slice(0, 240)}</span> : <span style={{ color: "#8a91a3" }}>{url || "(no endpoint yet)"}</span>}
          <button type="button" onClick={() => runtime?.webdbRead()} style={{ alignSelf: "flex-start", padding: "3px 10px", borderRadius: 7, border: "1px solid #c3c9d6", background: "#eef1f6", color: "#2b3242", fontSize: 11.5, cursor: "pointer" }}>Read</button>
        </div>
      );
    }
    case "bluetooth-client": {
      const name = String(props.deviceName ?? "");
      const error = String(props.lastError ?? "");
      const connected = props.connected === true;
      const cap = runtime?.btCapability();
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 4, alignSelf: "flex-start", maxWidth: 320, padding: "8px 10px", borderRadius: 10, border: "1px solid #d7dbe4", background: "#f9fafc", color: "#3b4252", fontSize: 12 }} title="Bluetooth Client — Web Bluetooth (BLE, secure context, user click)">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontFamily: "monospace", letterSpacing: "0.06em" }}>ᛒ Bluetooth</span>
            <span style={{ marginLeft: "auto", color: connected ? "#2f8f4e" : "#8a91a3" }}>{connected ? "connected" : "idle"}</span>
          </div>
          {!cap?.available || !cap?.secure ? <span style={{ color: "#b4342f" }}>{cap?.reason || "unavailable"}</span> : error ? <span style={{ color: "#b4342f" }}>{error}</span> : name ? <span style={{ color: "#5b6478" }}>{name}</span> : <span style={{ color: "#8a91a3" }}>(no device)</span>}
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" onClick={() => runtime?.btRequest()} style={{ padding: "3px 10px", borderRadius: 7, border: "1px solid #c3c9d6", background: "#eef1f6", color: "#2b3242", fontSize: 11.5, cursor: "pointer" }}>Request Device…</button>
            {name ? <button type="button" onClick={() => (connected ? runtime?.btDisconnect() : runtime?.btConnect())} style={{ padding: "3px 10px", borderRadius: 7, border: "1px solid #c3c9d6", background: "#eef1f6", color: "#2b3242", fontSize: 11.5, cursor: "pointer" }}>{connected ? "Disconnect" : "Connect"}</button> : null}
          </div>
        </div>
      );
    }
    case "bluetooth-server": {
      const error = String(props.lastError ?? "");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 4, alignSelf: "flex-start", maxWidth: 320, padding: "8px 10px", borderRadius: 10, border: "1px solid #e0d2b4", background: "#fdf8ee", color: "#5b4a2a", fontSize: 12 }} title="Bluetooth Server — native peripheral (not available in the browser)">
          <span style={{ fontFamily: "monospace", letterSpacing: "0.06em" }}>ᛒ Bluetooth Server</span>
          <span>{error || "Needs a native runtime (GATT peripheral). Not available in the browser — no faked advertising."}</span>
        </div>
      );
    }
    case "file": {
      // Real, user-gesture file selection. The button click is the gesture that
      // opens the picker (native File System Access API, or a hidden input
      // fallback); the selected file's metadata + content land on this
      // component's props and a "file-selected" event is dispatched.
      const name = String(props.fileName ?? "");
      const size = Number(props.fileSize) || 0;
      const type = String(props.fileType ?? "");
      const text = String(props.fileText ?? "");
      const data = String(props.fileData ?? "");
      const error = String(props.lastError ?? "");
      const sizeLabel = size > 0 ? (size >= 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size} B`) : "";
      return (
        <div
          style={{
            ...base,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            alignSelf: "flex-start",
            maxWidth: 320,
            padding: "8px 10px",
            borderRadius: 10,
            border: "1px solid #d7dbe4",
            background: "#f9fafc",
            color: "#3b4252",
            fontSize: 12,
          }}
          title="File — select a file, then use File blocks to read it"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontFamily: "monospace", letterSpacing: "0.06em" }}>◈ File</span>
            <button
              type="button"
              onClick={() => runtime?.filePick(node.id)}
              style={{
                marginLeft: "auto",
                padding: "3px 10px",
                borderRadius: 7,
                border: "1px solid #c3c9d6",
                background: "#eef1f6",
                color: "#2b3242",
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              Select File…
            </button>
          </div>
          {error ? (
            <span style={{ color: "#b4342f" }}>{error}</span>
          ) : name ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ color: "#2b3242" }}>{name}{sizeLabel ? ` · ${sizeLabel}` : ""}{type ? ` · ${type}` : ""}</span>
              {text ? (
                <span style={{ color: "#5b6478", whiteSpace: "pre-wrap", maxHeight: 80, overflow: "hidden" }}>{text.slice(0, 240)}</span>
              ) : data ? (
                <span style={{ color: "#5b6478" }}>binary file loaded ({data.length} bytes of data)</span>
              ) : (
                <span style={{ color: "#5b6478" }}>loaded (too large to preview)</span>
              )}
            </div>
          ) : (
            <span style={{ color: "#8a91a3" }}>(no file yet)</span>
          )}
        </div>
      );
    }
    case "tinydb":
    case "clock":
    case "location-sensor":
    case "accelerometer-sensor":
    case "text-to-speech":
    case "sound":
    case "notifier":
    case "web": {
      // Non-visible components render as honest badges: real model entries,
      // no fake surface. Sensor values shown are the live runtime's.
      const meta: Record<string, string> = {
        tinydb: "TinyDB",
        clock: "Clock",
        "location-sensor": "Location",
        "accelerometer-sensor": "Accelerometer",
        "text-to-speech": "Text to Speech",
        sound: "Sound",
        notifier: "Notifier",
        file: "File",
        web: "Web",
      };
      const detail =
        node.type === "location-sensor"
          ? `${props.latitude ?? 0}, ${props.longitude ?? 0}${props.available ? "" : " (no fix)"}`
          : node.type === "accelerometer-sensor"
            ? `x ${props.x ?? 0} · y ${props.y ?? 0} · z ${props.z ?? 0}`
              : node.type === "web"
                ? String(props.response ?? "").slice(0, 60) || "(no response yet)"
                : node.type === "clock"
                  ? String(props.pattern ?? "")
                  : "";
      return (
        <div
          style={{
            ...base,
            display: "flex",
            alignItems: "center",
            gap: 6,
            alignSelf: "flex-start",
            padding: "4px 10px",
            borderRadius: 8,
            border: "1px dashed #b8bfd0",
            background: "#f6f7fa",
            color: "#5b6478",
            fontSize: 11.5,
          }}
          title={`${meta[node.type]} — non-visible component; drive it with blocks`}
        >
          <span style={{ fontFamily: "monospace", letterSpacing: "0.06em" }}>◈ {meta[node.type]}</span>
          {detail ? <span style={{ color: "#8a91a3" }}>{detail}</span> : null}
        </div>
      );
    }
    default:
      return <div style={{ ...base, color: "#8a91a3", fontSize: 13, padding: 12 }}>Unknown “{node.type}”</div>;
  }
}

function px(value: unknown, fallback?: string): string | undefined {
  if (typeof value === "number") return `${value}px`;
  if (typeof value === "string" && value.trim() !== "") return value;
  return fallback;
}
