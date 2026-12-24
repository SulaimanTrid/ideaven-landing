"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { imageUrl } from "@/lib/api";
import {
  b1BatteryApi, b1Beep, b1ColorInfo, b1CryptoRun, b1Items, b1Lines, b1Number, b1Percent,
  b1WakeRequest,
} from "@/lib/project-model/batch1-helpers";
import type { ScreenRuntime } from "@/lib/project-model/runtime";
import type { ProjectModelComponent, PropsMap } from "@/types/project";

const muted: CSSProperties = { color: "#8a91a3", fontSize: 12 };
const cardStyle: CSSProperties = {
  display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12,
  border: "1px solid #e3e6ee", background: "#ffffff", color: "#0b0e16", fontSize: 13, minWidth: 160,
};
const cardTitle: CSSProperties = { fontWeight: 700, fontSize: 12, letterSpacing: "0.04em", textTransform: "uppercase", color: "#5b6478" };
const btnStyle: CSSProperties = {
  border: "1px solid #c9cede", background: "#f6f7fa", color: "#0b0e16", borderRadius: 8,
  padding: "6px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer",
};
const inputStyle: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #c9cede", borderRadius: 8, padding: "6px 8px", fontSize: 13, background: "#fff", color: "#0b0e16" };

function resolveB1Src(raw: unknown, runtime: ScreenRuntime | null): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  if (value.startsWith("asset:")) return imageUrl(value);
  const asset = runtime?.model.assets.find((a) => a.name === value || a.id === value);
  if (asset) return imageUrl(`asset:${asset.id}`);
  return value;
}

export function Batch1RuntimeNode({
  node, props, styles, base, runtime, emit, setProps, childNodes,
}: {
  node: ProjectModelComponent;
  props: PropsMap;
  styles: Record<string, string | number | boolean>;
  base: CSSProperties;
  runtime: ScreenRuntime | null;
  emit: (componentId: string | null, event: string) => void;
  setProps: (componentId: string, patch: PropsMap) => void;
  childNodes: ReactNode[];
}) {
  const [busy, setBusy] = useState(false);
  const wakeRef = useRef<null | (() => void)>(null);
  const apiRef = useRef({ emit, setProps, runtime });
  apiRef.current = { emit, setProps, runtime };

  const text = (key: string, fallback = ""): string => {
    const v = props[key];
    return v === undefined || v === null ? fallback : String(v);
  };

  // --- Battery Utilities -----------------------------------------------------
  useEffect(() => {
    if (node.type !== "battery-utilities") return;
    const api = b1BatteryApi();
    if (!api) {
      apiRef.current.setProps(node.id, { supported: false, level: 0, charging: false });
      return;
    }
    let cancelled = false;
    let battery: Awaited<ReturnType<typeof api.getBattery>> | null = null;
    const sync = () => {
      if (!battery || cancelled) return;
      apiRef.current.setProps(node.id, {
        supported: true,
        level: Math.round(battery.level * 100),
        charging: battery.charging,
      });
    };
    api.getBattery().then((b) => {
      if (cancelled) return;
      battery = b;
      sync();
      b.addEventListener("levelchange", sync);
      b.addEventListener("chargingchange", sync);
    }).catch(() => {
      apiRef.current.setProps(node.id, { supported: false, lastError: "Battery API unavailable" });
    });
    return () => {
      cancelled = true;
      if (battery) {
        battery.removeEventListener("levelchange", sync);
        battery.removeEventListener("chargingchange", sync);
      }
    };
  }, [node.id, node.type]);

  // --- Device Utilities ------------------------------------------------------
  useEffect(() => {
    if (node.type !== "device-utilities") return;
    const sync = () => {
      const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
      apiRef.current.setProps(node.id, {
        platform: nav.userAgentData?.platform || nav.platform || "unknown",
        language: nav.language || "unknown",
        online: nav.onLine,
        screenWidth: typeof window !== "undefined" ? window.innerWidth : 0,
      });
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("resize", sync);
    };
  }, [node.id, node.type]);

  // --- Keyguard Manager (Screen Wake Lock) ----------------------------------
  useEffect(() => {
    if (node.type !== "keyguard-manager") return;
    let cancelled = false;
    if (props.active === true) {
      b1WakeRequest().then((res) => {
        if (cancelled) { res.release?.(); return; }
        if (res.ok) {
          apiRef.current.setProps(node.id, { active: true, lastError: "" });
          wakeRef.current = () => {
            res.release?.();
            wakeRef.current = null;
          };
        } else {
          apiRef.current.setProps(node.id, { active: false, lastError: res.error });
        }
      });
    } else if (wakeRef.current) {
      wakeRef.current();
    }
    return () => {
      cancelled = true;
      if (wakeRef.current) { wakeRef.current(); }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to active flag changes
  }, [node.id, node.type, props.active]);

  // --- Resource Utilities ----------------------------------------------------
  useEffect(() => {
    if (node.type !== "resource-utilities") return;
    const assets = runtime?.model.assets ?? [];
    const names = assets.map((a) => a.name).join(", ");
    apiRef.current.setProps(node.id, {
      lastResult: assets.length === 0 ? "No assets" : `${assets.length} asset${assets.length === 1 ? "" : "s"}: ${names}`,
    });
  }, [node.id, node.type, runtime]);

  // --- Image Utilities -------------------------------------------------------
  useEffect(() => {
    if (node.type !== "image-utilities") return;
    const src = resolveB1Src(props.src, apiRef.current.runtime);
    if (!src) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      apiRef.current.setProps(node.id, { width: img.naturalWidth, height: img.naturalHeight, lastError: "" });
      apiRef.current.emit(node.id, "load");
    };
    img.onerror = () => {
      if (cancelled) return;
      apiRef.current.setProps(node.id, { width: 0, height: 0, lastError: "Image failed to load" });
    };
    img.src = src;
    return () => { cancelled = true; img.onload = null; img.onerror = null; };
  }, [node.id, node.type, props.src]);

  switch (node.type) {
    /* ---------------- UI ---------------- */
    case "circular-progress": {
      const value = b1Percent(props.value);
      const color = String(styles.color ?? "#5743d9");
      const track = String(styles.background ?? "#e9ebf2");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={value}
            aria-label={text("label") || "Progress"}
            style={{
              width: "100%", height: "100%", minWidth: 48, minHeight: 48, borderRadius: "50%",
              background: `conic-gradient(${color} ${value * 3.6}deg, ${track} 0deg)`,
              display: "grid", placeItems: "center",
            }}
          >
            <span style={{ width: "72%", height: "72%", borderRadius: "50%", background: "#ffffff", display: "grid", placeItems: "center", fontSize: 13, fontWeight: 700, color: "#0b0e16" }}>
              {Math.round(value)}%
            </span>
          </div>
          {text("label") ? <span style={muted}>{text("label")}</span> : null}
        </div>
      );
    }
    case "custom-progress":
    case "linear-progressbar": {
      const value = b1Percent(props.value);
      const color = String(styles.color ?? "#5743d9");
      const track = String(styles.background ?? "#e9ebf2");
      const h = b1Number(styles.height, 8, 4, 64);
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
          {node.type === "custom-progress" && text("label") ? (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><span>{text("label")}</span><span>{Math.round(value)}%</span></div>
          ) : null}
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={text("label") || "Progress"} style={{ height: h, borderRadius: h, background: track, overflow: "hidden", width: "100%" }}>
            <div style={{ width: `${value}%`, height: "100%", background: color, borderRadius: h, transition: "width 180ms ease" }} />
          </div>
        </div>
      );
    }
    case "state-progress-bar": {
      const steps = b1Lines(props.steps);
      const current = b1Number(props.current, 1, 1, 50);
      const color = String(styles.color ?? "#5743d9");
      const track = String(styles.background ?? "#e9ebf2");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
          {text("label") ? <span style={muted}>{text("label")}</span> : null}
          <div style={{ display: "flex", alignItems: "center" }}>
            {steps.map((step, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : "0 0 auto" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 32 }}>
                  <span style={{ width: 22, height: 22, borderRadius: "50%", background: i < current ? color : track, color: i < current ? "#fff" : "#5b6478", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>{i + 1}</span>
                  <span style={{ fontSize: 11, color: i < current ? "#0b0e16" : "#5b6478", whiteSpace: "nowrap" }}>{step}</span>
                </div>
                {i < steps.length - 1 ? <div style={{ flex: 1, height: 2, background: i < current ? color : track, margin: "0 4px", marginBottom: 16 }} /> : null}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "floating-action-button":
      return (
        <button
          type="button"
          onClick={() => emit(node.id, "click")}
          style={{ ...base, display: "grid", placeItems: "center", border: "none", cursor: "pointer", fontWeight: 700, boxShadow: "0 6px 16px -6px rgb(87 67 217 / 0.55)", userSelect: "none" }}
        >
          {text("label", "+")}
        </button>
      );
    case "date-picker":
      return (
        <input
          type="date"
          aria-label="Date"
          value={text("value")}
          onChange={(event) => { const value = event.target.value; setProps(node.id, { value }); emit(node.id, "change"); }}
          style={{ ...base, width: "100%", boxSizing: "border-box", border: `1px solid ${String(styles.borderColor ?? "#c9cede")}`, font: "inherit" }}
        />
      );
    case "time-picker":
      return (
        <input
          type="time"
          aria-label="Time"
          value={text("value")}
          onChange={(event) => { const value = event.target.value; setProps(node.id, { value }); emit(node.id, "change"); }}
          style={{ ...base, width: "100%", boxSizing: "border-box", border: `1px solid ${String(styles.borderColor ?? "#c9cede")}`, font: "inherit" }}
        />
      );
    case "list-picker":
    case "spinner": {
      const items = b1Lines(props.items);
      const selection = text("selection");
      return (
        <select
          aria-label={text("placeholder", "Select an option")}
          value={items.includes(selection) ? selection : ""}
          onChange={(event) => { const value = event.target.value; setProps(node.id, { selection: value }); emit(node.id, "change"); }}
          style={{ ...base, width: "100%", boxSizing: "border-box", border: `1px solid ${String(styles.borderColor ?? "#c9cede")}`, color: selection ? String(styles.color ?? "#0b0e16") : "#8a91a3", font: "inherit" }}
        >
          <option value="" disabled>{text("placeholder", "Select an option")}</option>
          {items.map((item, i) => <option key={i} value={item}>{item}</option>)}
        </select>
      );
    }
    case "radio-button": {
      const checked = props.checked === true;
      return (
        <label style={{ ...base, display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", alignSelf: "flex-start" }}>
          <input
            type="radio"
            name={`${node.id}-${text("group", "default")}`}
            checked={checked}
            onChange={() => { setProps(node.id, { checked: true }); emit(node.id, "change"); }}
            style={{ accentColor: String(styles.color ?? "#5743d9"), width: 16, height: 16 }}
          />
          <span>{text("label", "Option")}</span>
        </label>
      );
    }
    case "rating-bar": {
      const value = b1Number(props.value, 0, 0, 10);
      const max = Math.max(1, Math.round(b1Number(props.max, 5, 1, 10)));
      return (
        <div role="radiogroup" aria-label="Rating" style={{ ...base, display: "inline-flex", gap: 2, alignSelf: "flex-start", lineHeight: 1 }}>
          {Array.from({ length: max }, (_, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={i + 1 === Math.round(value)}
              aria-label={`${i + 1} of ${max}`}
              onClick={() => { const next = i + 1; setProps(node.id, { value: next }); emit(node.id, "change"); }}
              style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", fontSize: "inherit", color: i < Math.round(value) ? String(styles.color ?? "#f2b01e") : "#d5d9e2" }}
            >
              ★
            </button>
          ))}
        </div>
      );
    }
    case "slider": {
      const min = b1Number(props.min, 0);
      const max = Math.max(min + Number.EPSILON, b1Number(props.max, 100));
      const value = b1Number(props.value, min, min, max);
      return (
        <input
          type="range"
          aria-label="Slider"
          min={min}
          max={max}
          step={b1Number(props.step, 1, 0.01)}
          value={value}
          onChange={(event) => { const next = Number(event.target.value); setProps(node.id, { value: next }); emit(node.id, "change"); }}
          style={{ ...base, width: "100%", accentColor: String(styles.color ?? "#5743d9") }}
        />
      );
    }
    case "snackbar":
      if (props.visible !== true) return null;
      return (
        <div role="status" style={{ ...base, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%" }}>
          <span>{text("message")}</span>
          {text("actionLabel") ? (
            <button
              type="button"
              onClick={() => { setProps(node.id, { visible: false }); emit(node.id, "click"); }}
              style={{ border: "none", background: "transparent", color: "#b9b0ff", fontWeight: 700, cursor: "pointer", font: "inherit" }}
            >
              {text("actionLabel")}
            </button>
          ) : null}
        </div>
      );
    case "spotlight":
      if (props.visible === false) return null;
      return (
        <div role="dialog" aria-label={text("title", "Spotlight")} style={{ ...base, display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <strong>{text("title")}</strong>
            <button
              type="button"
              aria-label="Close spotlight"
              onClick={() => { setProps(node.id, { visible: false }); emit(node.id, "close"); }}
              style={{ border: "none", background: "transparent", color: "#8a91a3", cursor: "pointer", fontSize: 16, lineHeight: 1 }}
            >
              ×
            </button>
          </div>
          <span style={{ fontSize: 13, color: "#5b6478" }}>{text("description")}</span>
        </div>
      );

    /* ---------------- Layout ---------------- */
    case "grid-view": {
      const cols = Math.max(1, Math.round(b1Number(props.columns, 2, 1, 8)));
      return (
        <div style={{ ...base, display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, alignItems: "stretch", minWidth: 0 }}>
          {childNodes.length === 0 ? <span style={muted}>Grid View · empty</span> : childNodes}
        </div>
      );
    }
    case "swipe-refresh-layout":
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <button
            type="button"
            onClick={() => emit(node.id, "refresh")}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "6px 8px", fontSize: 12, fontWeight: 600, color: "#5743d9", background: "#f1eeff", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            ↻ {text("label", "Pull to refresh")}
          </button>
          {childNodes.length === 0 ? <span style={{ ...muted, padding: 8 }}>Swipe Refresh Layout · empty</span> : childNodes}
        </div>
      );
    case "list-view-image-text": {
      const items = b1Items(props.items);
      const selection = text("selection");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", width: "100%" }}>
          {items.length === 0 ? <span style={muted}>Add items in the inspector</span> : items.map((item, i) => (
            <button
              key={i}
              type="button"
              onClick={() => { setProps(node.id, { selection: item.title }); emit(node.id, "itemClick"); }}
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", border: "none", borderTop: i === 0 ? "none" : `1px solid ${String(styles.borderColor ?? "#eef0f4")}`, background: item.title === selection ? "#efecff" : "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", width: "100%" }}
            >
              <span style={{ width: 32, height: 32, borderRadius: "50%", background: "#e9ebf2", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 12, flexShrink: 0 }}>{(item.title[0] ?? "?").toUpperCase()}</span>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.title}</span>
                {item.subtitle ? <span style={{ fontSize: 12, color: "#8a91a3" }}>{item.subtitle}</span> : null}
              </span>
            </button>
          ))}
        </div>
      );
    }
    case "bottom-navigation": {
      const items = b1Lines(props.items);
      const selection = text("selection");
      return (
        <nav aria-label="Bottom navigation" style={{ ...base, display: "flex", justifyContent: "space-around", width: "100%" }}>
          {items.length === 0 ? <span style={muted}>Add items in the inspector</span> : items.map((item, i) => (
            <button
              key={i}
              type="button"
              aria-current={item === selection ? "page" : undefined}
              onClick={() => { setProps(node.id, { selection: item }); emit(node.id, "itemClick"); }}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, border: "none", background: "transparent", cursor: "pointer", color: item === selection ? String(styles.color ?? "#5743d9") : "#8a91a3", fontWeight: item === selection ? 700 : 500, fontSize: 11, padding: "4px 8px" }}
            >
              <span aria-hidden="true">◉</span>{item}
            </button>
          ))}
        </nav>
      );
    }
    case "slide-menu-layout": {
      const items = b1Lines(props.items);
      const selection = text("selection");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <strong>{text("title", "Menu")}</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {items.map((item, i) => (
              <button
                key={i}
                type="button"
                onClick={() => { setProps(node.id, { selection: item }); emit(node.id, "itemClick"); }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", cursor: "pointer", background: item === selection ? "#5743d9" : "#f1eeff", color: item === selection ? "#fff" : "#5743d9", fontSize: 12 }}
              >
                {item}
              </button>
            ))}
          </div>
          {childNodes.length === 0 ? <span style={muted}>Slide Menu Layout · empty</span> : childNodes}
        </div>
      );
    }
    case "tab-layout": {
      const tabs = b1Lines(props.tabs);
      const active = text("active", tabs[0] ?? "");
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div role="tablist" style={{ display: "flex", gap: 4, borderBottom: "1px solid #e3e6ee", width: "100%" }}>
            {tabs.map((tab, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={tab === active}
                onClick={() => { setProps(node.id, { active: tab }); emit(node.id, "tabChange"); }}
                style={{ padding: "6px 12px", fontSize: 13, fontWeight: 600, border: "none", background: "transparent", cursor: "pointer", color: tab === active ? String(styles.color ?? "#5743d9") : "#8a91a3", borderBottom: `2px solid ${tab === active ? String(styles.color ?? "#5743d9") : "transparent"}` }}
              >
                {tab}
              </button>
            ))}
          </div>
          {childNodes.length === 0 ? <span style={muted}>Tab Layout · empty</span> : childNodes}
        </div>
      );
    }
    case "view-pager":
    case "view-flipper": {
      const count = childNodes.length;
      const current = count === 0 ? 0 : Math.min(count - 1, Math.max(0, Math.round(b1Number(props.index, 0, 0, 50))));
      const go = (next: number) => {
        const clamped = count === 0 ? 0 : Math.max(0, Math.min(count - 1, next));
        setProps(node.id, { index: clamped });
        emit(node.id, "pageChange");
      };
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", minWidth: 0 }}>
          {count === 0 ? <span style={muted}>{node.type} · empty</span> : childNodes[current]}
          {count > 1 ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <button type="button" disabled={current === 0} onClick={() => go(current - 1)} style={{ ...btnStyle, opacity: current === 0 ? 0.45 : 1 }}>‹ Prev</button>
              <span style={{ ...muted, fontFamily: "monospace" }}>{current + 1} / {count}</span>
              <button type="button" disabled={current === count - 1} onClick={() => go(current + 1)} style={{ ...btnStyle, opacity: current === count - 1 ? 0.45 : 1 }}>Next ›</button>
            </div>
          ) : null}
        </div>
      );
    }
    case "bottom-sheet": {
      const expanded = props.expanded !== false;
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => { const next = !expanded; setProps(node.id, { expanded: next }); emit(node.id, "toggle"); }}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", padding: "0 0 6px", border: "none", borderBottom: "1px solid #eef0f4", background: "transparent", color: "inherit", font: "inherit", cursor: "pointer", textAlign: "left" }}
          >
            <strong>{text("title", "More options")}</strong>
            <span aria-hidden="true" style={{ color: "#8a91a3" }}>{expanded ? "▾" : "▸"}</span>
          </button>
          {expanded ? (childNodes.length === 0 ? <span style={muted}>Bottom Sheet · empty</span> : childNodes) : <span style={muted}>Collapsed</span>}
        </div>
      );
    }
    case "chat-view": {
      const title = text("title", "Chat");
      const messages = b1Lines(props.messages).map((line) => {
        const idx = line.indexOf(":");
        return idx > 0 ? { who: line.slice(0, idx).trim(), text: line.slice(idx + 1).trim() } : { who: "", text: line };
      });
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
          <strong>{title}</strong>
          {messages.length === 0 ? <span style={muted}>Add messages in the inspector</span> : messages.map((m, i) => {
            const mine = m.who.toLowerCase() === "you";
            return (
              <button
                key={i}
                type="button"
                onClick={() => emit(node.id, "itemClick")}
                style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%", padding: "8px 10px", border: "none", borderRadius: 12, background: mine ? "#5743d9" : "#f1f2f6", color: mine ? "#fff" : "#0b0e16", textAlign: "left", cursor: "pointer", font: "inherit" }}
              >
                {m.who ? <div style={{ fontSize: 10, opacity: 0.75, marginBottom: 2 }}>{m.who}</div> : null}
                <div>{m.text}</div>
              </button>
            );
          })}
        </div>
      );
    }
    case "gallery-viewer": {
      const urls = b1Lines(props.images);
      const selection = text("selection");
      return (
        <div style={{ ...base, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8, width: "100%" }}>
          {urls.length === 0 ? <span style={muted}>Add image URLs in the inspector</span> : urls.map((url, i) => {
            const src = resolveB1Src(url, runtime);
            return (
              <button
                key={i}
                type="button"
                onClick={() => { setProps(node.id, { selection: url }); emit(node.id, "itemClick"); }}
                style={{ padding: 0, border: "none", background: "transparent", cursor: "pointer", borderRadius: 8, overflow: "hidden", outline: url === selection ? "2px solid #5743d9" : "none", outlineOffset: 2 }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- user-supplied gallery URL */}
                <img src={src} alt={`Gallery image ${i + 1}`} style={{ width: "100%", height: 84, objectFit: "cover", display: "block" }} />
              </button>
            );
          })}
        </div>
      );
    }
    case "surface-view":
      return (
        <div
          style={{ ...base, display: "flex", alignItems: "flex-end", padding: 8, touchAction: "none", cursor: "crosshair" }}
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const touchX = Math.round(event.clientX - rect.left);
            const touchY = Math.round(event.clientY - rect.top);
            setProps(node.id, { touchX, touchY });
            emit(node.id, "touch");
          }}
        >
          <span style={{ fontSize: 11, color: "#8a91a3", fontFamily: "monospace" }}>surface · touch ({String(props.touchX ?? 0)}, {String(props.touchY ?? 0)})</span>
        </div>
      );
    case "web-viewer": {
      const url = text("url");
      if (!/^https?:\/\//i.test(url)) {
        return <div style={{ ...base, display: "grid", placeItems: "center", color: "#8a91a3", fontSize: 13, border: "1px dashed #c9cede" }}>Enter an http(s) URL in the inspector</div>;
      }
      return (
        <iframe
          title={text("title", "Web viewer")}
          src={url}
          sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
          onLoad={() => emit(node.id, "load")}
          style={{ ...base, width: "100%", border: 0, background: "#fff", display: "block" }}
        />
      );
    }

    /* ---------------- Dynamic Components ---------------- */
    case "dynamic-button":
      if (props.visible === false) return null;
      return (
        <button type="button" onClick={() => emit(node.id, "click")} style={{ ...base, border: "none", cursor: "pointer", fontWeight: 600 }}>
          {text("label", "Dynamic Button")}
        </button>
      );
    case "dynamic-label":
      if (props.visible === false) return null;
      return <div style={{ ...base, whiteSpace: "pre-wrap", minWidth: 0 }}>{text("text", "Dynamic label")}</div>;
    case "dynamic-image": {
      if (props.visible === false) return null;
      const src = resolveB1Src(props.src, runtime);
      if (!src) return <div style={{ ...base, display: "grid", placeItems: "center", background: "#f0f1f5", border: "1px dashed #c9cede", color: "#8a91a3", fontSize: 13 }}>Dynamic Image · set src</div>;
      // eslint-disable-next-line @next/next/no-img-element -- renders arbitrary model URLs inside the user's own preview
      return <img src={src} alt={text("alt")} style={{ ...base, objectFit: styles.fit === "contain" ? "contain" : "cover", display: "block" }} />;
    }
    case "dynamic-text-box":
      if (props.visible === false) return null;
      return (
        <input
          type="text"
          aria-label={text("placeholder", "Text input")}
          placeholder={text("placeholder")}
          value={text("value")}
          onChange={(event) => { const value = event.target.value; setProps(node.id, { value }); emit(node.id, "change"); }}
          onKeyDown={(event) => { if (event.key === "Enter") emit(node.id, "enter"); }}
          style={{ ...base, width: "100%", boxSizing: "border-box", border: `1px solid ${String(styles.borderColor ?? "#c9cede")}`, font: "inherit" }}
        />
      );
    case "dynamic-card-view":
      if (props.visible === false) return null;
      return (
        <div style={{ ...base, display: "flex", flexDirection: "column", minWidth: 0 }}>
          {childNodes.length === 0 ? <span style={muted}>Dynamic Card View · empty</span> : childNodes}
        </div>
      );
    case "dynamic-space":
      if (props.visible === false) return null;
      return <div aria-hidden="true" style={{ ...base, height: b1Number(styles.height, 16, 1, 240) }} />;
    case "decoration": {
      const pattern = text("pattern", "dots");
      const patternCss: CSSProperties = pattern === "dots"
        ? { backgroundImage: "radial-gradient(circle at 1px 1px, rgb(0 0 0 / 0.12) 1px, transparent 0)", backgroundSize: "10px 10px" }
        : pattern === "stripes"
          ? { backgroundImage: "repeating-linear-gradient(45deg, rgb(0 0 0 / 0.07) 0 6px, transparent 6px 12px)" }
          : {};
      return (
        <div style={{ ...base, display: "grid", placeItems: "center", ...patternCss }}>
          {text("label") ? <span style={{ fontWeight: 600, fontSize: 12 }}>{text("label")}</span> : null}
        </div>
      );
    }

    /* ---------------- Utilities ---------------- */
    case "battery-utilities":
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Battery Utilities</span>
          {props.supported === true ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Level</span><strong>{Math.round(b1Number(props.level, 0, 0, 100))}%</strong></div>
              <div style={{ height: 8, borderRadius: 6, background: "#e9ebf2", overflow: "hidden" }}><div style={{ width: `${b1Percent(props.level)}%`, height: "100%", background: props.charging === true ? "#16a34a" : "#5743d9" }} /></div>
              <span style={muted}>{props.charging === true ? "Charging" : "On battery"}</span>
            </>
          ) : (
            <span style={muted}>Battery Status API is not available on this device.</span>
          )}
        </div>
      );
    case "device-utilities":
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Device Utilities</span>
          <div style={{ display: "flex", justifyContent: "space-between" }}><span>Platform</span><strong>{text("platform", "—")}</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between" }}><span>Language</span><strong>{text("language", "—")}</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between" }}><span>Network</span><strong style={{ color: props.online === false ? "#b42318" : "#15803d" }}>{props.online === false ? "Offline" : "Online"}</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between" }}><span>Screen width</span><strong>{Math.round(b1Number(props.screenWidth, 0, 0, 10000))} px</strong></div>
        </div>
      );
    case "keyguard-manager": {
      const active = props.active === true;
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Keyguard Manager</span>
          <span style={muted}>{active ? "Screen is kept awake." : "Screen may sleep normally."}</span>
          <button type="button" onClick={() => { const next = !active; setProps(node.id, { active: next }); emit(node.id, "change"); }} style={btnStyle}>
            {active ? "Allow screen to sleep" : "Keep screen on"}
          </button>
          {text("lastError") ? <span style={{ color: "#b42318", fontSize: 12 }}>{text("lastError")}</span> : null}
        </div>
      );
    }
    case "color-utilities": {
      const info = b1ColorInfo(text("color", "#5743d9"));
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Color Utilities</span>
          <div style={{ height: 44, borderRadius: 8, background: info.hex, display: "grid", placeItems: "center", color: info.text, fontWeight: 700, fontSize: 12 }}>{info.hex}</div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>RGB</span><code style={{ fontSize: 12 }}>{info.rgb}</code></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>Luminance</span><code style={{ fontSize: 12 }}>{info.luminance}</code></div>
        </div>
      );
    }
    case "resource-utilities":
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Resource Utilities</span>
          <span style={{ wordBreak: "break-word" }}>{text("lastResult", "No assets")}</span>
        </div>
      );
    case "cryptography":
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Cryptography</span>
          <input
            type="text"
            aria-label="Input text"
            value={text("input")}
            onChange={(event) => setProps(node.id, { input: event.target.value })}
            style={inputStyle}
          />
          <select aria-label="Algorithm" value={text("algorithm", "SHA-256")} onChange={(event) => setProps(node.id, { algorithm: event.target.value })} style={inputStyle}>
            {["SHA-256", "Base64 encode", "Base64 decode", "UUID"].map((alg) => <option key={alg} value={alg}>{alg}</option>)}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              b1CryptoRun(text("algorithm", "SHA-256"), text("input")).then(({ result, error }) => {
                setProps(node.id, { lastResult: result, lastError: error });
                setBusy(false);
                emit(node.id, "done");
              });
            }}
            style={{ ...btnStyle, opacity: busy ? 0.6 : 1 }}
          >
            {busy ? "Running…" : "Run"}
          </button>
          {text("lastResult") ? <code style={{ fontSize: 12, wordBreak: "break-all", background: "#f6f7fa", padding: "6px 8px", borderRadius: 8 }}>{text("lastResult")}</code> : null}
          {text("lastError") ? <span style={{ color: "#b42318", fontSize: 12 }}>{text("lastError")}</span> : null}
        </div>
      );
    case "audio-utilities":
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Audio Utilities</span>
          {(["frequency", "durationMs", "volume"] as const).map((key) => (
            <label key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span>{{ frequency: "Frequency (Hz)", durationMs: "Duration (ms)", volume: "Volume (%)" }[key]}</span>
              <input
                type="number"
                value={b1Number(props[key], key === "frequency" ? 440 : key === "durationMs" ? 220 : 20)}
                onChange={(event) => setProps(node.id, { [key]: Number(event.target.value) })}
                style={{ ...inputStyle, width: 84 }}
              />
            </label>
          ))}
          <button type="button" onClick={() => { b1Beep(props); emit(node.id, "click"); }} style={btnStyle}>Play beep</button>
        </div>
      );
    case "image-utilities": {
      const src = resolveB1Src(props.src, runtime);
      return (
        <div style={cardStyle}>
          <span style={cardTitle}>Image Utilities</span>
          <input
            type="text"
            aria-label="Image URL"
            placeholder="https://…"
            value={text("src")}
            onChange={(event) => setProps(node.id, { src: event.target.value })}
            style={inputStyle}
          />
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- user-supplied image URL preview
            <img src={src} alt="Image utilities preview" style={{ maxWidth: "100%", maxHeight: 120, borderRadius: 8, alignSelf: "flex-start" }} />
          ) : null}
          <span style={muted}>{text("width") && text("height") ? `${text("width")} × ${text("height")} px` : "No image loaded"}</span>
          {text("lastError") ? <span style={{ color: "#b42318", fontSize: 12 }}>{text("lastError")}</span> : null}
        </div>
      );
    }

    default:
      return <div style={base}>{String(props.text ?? node.type)}</div>;
  }
}
