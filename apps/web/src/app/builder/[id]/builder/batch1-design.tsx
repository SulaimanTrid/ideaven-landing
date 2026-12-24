import type { CSSProperties, ReactNode } from "react";
import type { PropsMap } from "@/types/project";
import { b1Items, b1Lines, b1Number, b1Percent } from "@/lib/project-model/batch1-helpers";

/** Static, non-interactive designer previews for Batch 1 visual components. */
const muted: CSSProperties = { color: "#8a91a3", fontSize: 12 };

export function renderBatch1Design(args: {
  type: string;
  props: PropsMap;
  styles: Record<string, string | number | boolean>;
  children: ReactNode;
  dropLine: ReactNode;
  emptyLabel: string;
}): ReactNode | null {
  const { type, props, styles, children, dropLine, emptyLabel } = args;

  const field = (key: string, fallback = ""): string => {
    const v = props[key];
    return v === undefined || v === null ? fallback : String(v);
  };

  switch (type) {
    /* ---------------- UI ---------------- */
    case "circular-progress": {
      const value = b1Percent(props.value);
      const color = String(styles.color ?? "#5743d9");
      const track = String(styles.background ?? "#e9ebf2");
      return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={value}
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
          {field("label") ? <span style={muted}>{field("label")}</span> : null}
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
        <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
          {type === "custom-progress" && field("label") ? (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><span>{field("label")}</span><span>{Math.round(value)}%</span></div>
          ) : null}
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} style={{ height: h, borderRadius: h, background: track, overflow: "hidden", width: "100%" }}>
            <div style={{ width: `${value}%`, height: "100%", background: color, borderRadius: h }} />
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
        <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
          {field("label") ? <span style={muted}>{field("label")}</span> : null}
          <div style={{ display: "flex", alignItems: "center" }}>
            {steps.map((step, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : "0 0 auto" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 32 }}>
                  <span style={{ width: 22, height: 22, borderRadius: "50%", background: i < current ? color : track, color: i < current ? "#fff" : "#5b6478", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>{i + 1}</span>
                  <span style={{ fontSize: 11, color: "#5b6478", whiteSpace: "nowrap" }}>{step}</span>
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
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="b1-fab" style={{ display: "grid", placeItems: "center", width: "100%", height: "100%", minWidth: 36, minHeight: 36, borderRadius: "inherit", fontWeight: 700 }}>{field("label", "+")}</span>
        </div>
      );
    case "date-picker":
      return <input type="date" aria-label="Date" value={field("value")} readOnly style={{ width: "100%", border: 0, background: "transparent", color: "inherit", font: "inherit", outline: "none" }} />;
    case "time-picker":
      return <input type="time" aria-label="Time" value={field("value")} readOnly style={{ width: "100%", border: 0, background: "transparent", color: "inherit", font: "inherit", outline: "none" }} />;
    case "list-picker":
    case "spinner": {
      const items = b1Lines(props.items);
      const sel = field("selection");
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, width: "100%" }}>
          <span style={{ color: sel ? "inherit" : "#8a91a3", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sel || field("placeholder", "Select an option")}</span>
          <span aria-hidden="true" style={{ fontSize: 10 }}>▼</span>
          {items.length === 0 ? <span style={muted}>No items</span> : null}
        </div>
      );
    }
    case "radio-button": {
      const checked = props.checked === true;
      return (
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "default" }}>
          <span aria-hidden="true" style={{ width: 16, height: 16, borderRadius: "50%", border: `2px solid ${checked ? styles.color ?? "#5743d9" : "#9aa1b2"}`, display: "grid", placeItems: "center" }}>
            {checked ? <span style={{ width: 8, height: 8, borderRadius: "50%", background: String(styles.color ?? "#5743d9") }} /> : null}
          </span>
          <span>{field("label", "Option")}</span>
        </label>
      );
    }
    case "rating-bar": {
      const value = b1Number(props.value, 0, 0, 10);
      const max = b1Number(props.max, 5, 1, 10);
      return (
        <div aria-label={`Rating ${value} of ${max}`} style={{ display: "inline-flex", gap: 2, lineHeight: 1 }}>
          {Array.from({ length: Math.max(1, Math.round(max)) }, (_, i) => (
            <span key={i} style={{ color: i < Math.round(value) ? String(styles.color ?? "#f2b01e") : "#d5d9e2" }}>★</span>
          ))}
        </div>
      );
    }
    case "slider": {
      const value = b1Number(props.value, 0, b1Number(props.min, 0), b1Number(props.max, 100));
      return <input type="range" aria-label="Slider" min={b1Number(props.min, 0)} max={b1Number(props.max, 100)} step={b1Number(props.step, 1, 0.01)} value={value} readOnly style={{ width: "100%", accentColor: String(styles.color ?? "#5743d9") }} />;
    }
    case "snackbar":
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%", opacity: props.visible === true ? 1 : 0.75 }}>
          <span>{field("message", "Saved")}</span>
          {field("actionLabel") ? <span style={{ fontWeight: 700, color: "#b9b0ff", whiteSpace: "nowrap" }}>{field("actionLabel")}</span> : null}
        </div>
      );
    case "spotlight":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <strong>{field("title", "Welcome")}</strong>
            <span aria-hidden="true" style={{ color: "#8a91a3" }}>×</span>
          </div>
          <span style={{ fontSize: 13, color: "#5b6478" }}>{field("description")}</span>
        </div>
      );

    /* ---------------- Layout ---------------- */
    case "grid-view": {
      const cols = Math.max(1, Math.round(b1Number(props.columns, 2, 1, 8)));
      return (
        <>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: b1Number(styles.gap, 8, 0, 96), width: "100%", alignItems: "stretch" }}>
            {children || <span style={muted}>{emptyLabel} · empty</span>}
          </div>
          {dropLine}
        </>
      );
    }
    case "swipe-refresh-layout":
      return (
        <>
          <div role="button" tabIndex={0} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "6px 8px", fontSize: 12, color: "#5743d9", background: "#f1eeff", borderRadius: 8 }}>
            ↻ {field("label", "Pull to refresh")}
          </div>
          {children || <span style={muted}>{emptyLabel} · empty</span>}
          {dropLine}
        </>
      );
    case "list-view-image-text": {
      const items = b1Items(props.items);
      const sel = field("selection");
      return (
        <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
          {items.length === 0 ? <span style={muted}>Add items in the inspector</span> : items.map((item, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderTop: i === 0 ? "none" : "1px solid #eef0f4", background: item.title === sel ? "#efecff" : "transparent" }}>
              <span style={{ width: 32, height: 32, borderRadius: "50%", background: "#e9ebf2", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 12, flexShrink: 0 }}>{(item.title[0] ?? "?").toUpperCase()}</span>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.title}</span>
                {item.subtitle ? <span style={{ fontSize: 12, color: "#8a91a3" }}>{item.subtitle}</span> : null}
              </span>
            </div>
          ))}
        </div>
      );
    }
    case "bottom-navigation": {
      const items = b1Lines(props.items);
      const sel = field("selection");
      return (
        <div style={{ display: "flex", justifyContent: "space-around", width: "100%", padding: "8px 4px" }}>
          {items.length === 0 ? <span style={muted}>Add items in the inspector</span> : items.map((item, i) => (
            <span key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, color: item === sel ? String(styles.color ?? "#5743d9") : "#8a91a3", fontWeight: item === sel ? 700 : 500, fontSize: 11 }}>
              <span aria-hidden="true">◉</span>{item}
            </span>
          ))}
        </div>
      );
    }
    case "slide-menu-layout": {
      const items = b1Lines(props.items);
      const sel = field("selection");
      return (
        <>
          <strong>{field("title", "Menu")}</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {items.map((item, i) => (
              <span key={i} style={{ padding: "4px 10px", borderRadius: 999, background: item === sel ? "#5743d9" : "#f1eeff", color: item === sel ? "#fff" : "#5743d9", fontSize: 12 }}>{item}</span>
            ))}
          </div>
          {children || <span style={muted}>{emptyLabel} · empty</span>}
          {dropLine}
        </>
      );
    }
    case "tab-layout": {
      const tabs = b1Lines(props.tabs);
      const active = field("active", tabs[0] ?? "");
      return (
        <>
          <div role="tablist" style={{ display: "flex", gap: 4, borderBottom: "1px solid #e3e6ee", width: "100%" }}>
            {tabs.map((tab, i) => (
              <span key={i} role="tab" aria-selected={tab === active} style={{ padding: "6px 12px", fontSize: 13, fontWeight: 600, color: tab === active ? String(styles.color ?? "#5743d9") : "#8a91a3", borderBottom: `2px solid ${tab === active ? String(styles.color ?? "#5743d9") : "transparent"}` }}>{tab}</span>
            ))}
          </div>
          {children || <span style={muted}>{emptyLabel} · empty</span>}
          {dropLine}
        </>
      );
    }
    case "view-pager":
    case "view-flipper": {
      const index = Math.round(b1Number(props.index, 0, 0, 50));
      return (
        <>
          <div style={{ fontSize: 11, color: "#8a91a3", fontFamily: "monospace" }}>{type} · page {index + 1}</div>
          {children || <span style={muted}>{emptyLabel} · empty</span>}
          <div style={{ display: "flex", gap: 6 }}>
            <span style={{ padding: "2px 8px", borderRadius: 6, background: "#f1eeff", color: "#5743d9", fontSize: 12 }}>‹ Prev</span>
            <span style={{ padding: "2px 8px", borderRadius: 6, background: "#f1eeff", color: "#5743d9", fontSize: 12 }}>Next ›</span>
          </div>
          {dropLine}
        </>
      );
    }
    case "bottom-sheet": {
      const expanded = props.expanded !== false;
      return (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", paddingBottom: 6, borderBottom: "1px solid #eef0f4" }}>
            <strong>{field("title", "More options")}</strong>
            <span aria-hidden="true" style={{ color: "#8a91a3" }}>{expanded ? "▾" : "▸"}</span>
          </div>
          {expanded ? <>{children || <span style={muted}>{emptyLabel} · empty</span>}</> : <span style={muted}>Collapsed</span>}
          {dropLine}
        </>
      );
    }
    case "chat-view": {
      const title = field("title", "Chat");
      const messages = b1Lines(props.messages).map((line) => {
        const idx = line.indexOf(":");
        return idx > 0 ? { who: line.slice(0, idx).trim(), text: line.slice(idx + 1).trim() } : { who: "", text: line };
      });
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
          <strong>{title}</strong>
          {messages.length === 0 ? <span style={muted}>Add messages in the inspector</span> : messages.map((m, i) => (
            <div key={i} style={{ alignSelf: m.who.toLowerCase() === "you" ? "flex-end" : "flex-start", maxWidth: "82%", padding: "8px 10px", borderRadius: 12, background: m.who.toLowerCase() === "you" ? "#5743d9" : "#f1f2f6", color: m.who.toLowerCase() === "you" ? "#fff" : "#0b0e16" }}>
              {m.who ? <div style={{ fontSize: 10, opacity: 0.75, marginBottom: 2 }}>{m.who}</div> : null}
              <div>{m.text}</div>
            </div>
          ))}
        </div>
      );
    }
    case "gallery-viewer": {
      const urls = b1Lines(props.images);
      const sel = field("selection");
      return (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8, width: "100%" }}>
          {urls.length === 0 ? <span style={muted}>Add image URLs in the inspector</span> : urls.map((url, i) => (
            <img key={i} src={url} alt={`Gallery image ${i + 1}`} style={{ width: "100%", height: 84, objectFit: "cover", borderRadius: 8, outline: url === sel ? "2px solid #5743d9" : "none" }} />
          ))}
        </div>
      );
    }
    case "surface-view":
      return <span style={{ fontSize: 11, color: "#8a91a3", fontFamily: "monospace" }}>surface · touch ({String(props.touchX ?? 0)}, {String(props.touchY ?? 0)})</span>;
    case "web-viewer": {
      const url = field("url");
      return url.startsWith("https://") || url.startsWith("http://") ? (
        <iframe title={field("title", "Web viewer")} src={url} sandbox="allow-scripts allow-forms allow-same-origin" style={{ width: "100%", height: "100%", minHeight: 120, border: 0, borderRadius: "inherit", background: "#fff" }} />
      ) : <span style={muted}>Enter a URL in the inspector</span>;
    }

    /* ---------------- Dynamic Components ---------------- */
    case "dynamic-button":
      return <button type="button" disabled style={{ width: "100%", height: "100%", border: 0, background: "transparent", color: "inherit", font: "inherit", fontWeight: 600, padding: 0, cursor: "default" }}>{field("label", "Dynamic Button")}</button>;
    case "dynamic-label":
      return <span>{field("text", "Dynamic label")}</span>;
    case "dynamic-image": {
      const src = field("src");
      return src ? <img src={src} alt={field("alt")} style={{ width: "100%", height: "100%", objectFit: styles.fit === "contain" ? "contain" : "cover", borderRadius: "inherit", display: "block" }} /> : <span style={muted}>Dynamic Image · set src</span>;
    }
    case "dynamic-text-box":
      return <input aria-label={field("placeholder", "Text input")} placeholder={field("placeholder", "Type here")} defaultValue={field("value")} readOnly style={{ width: "100%", border: 0, background: "transparent", color: "inherit", font: "inherit", padding: 0, outline: "none" }} />;
    case "dynamic-card-view":
      return (
        <>
          {children || <span style={muted}>{emptyLabel} · empty</span>}
          {dropLine}
        </>
      );
    case "dynamic-space":
      return <span style={{ ...muted, fontFamily: "monospace", fontSize: 10 }}>space · {b1Number(styles.height, 16, 1, 240)}px</span>;
    case "decoration": {
      const pattern = field("pattern", "dots");
      const bg = String(styles.background ?? "#f4f5f8");
      const patternCss = pattern === "dots"
        ? { backgroundImage: "radial-gradient(circle at 1px 1px, rgb(0 0 0 / 0.12) 1px, transparent 0)", backgroundSize: "10px 10px" }
        : pattern === "stripes"
          ? { backgroundImage: "repeating-linear-gradient(45deg, rgb(0 0 0 / 0.07) 0 6px, transparent 6px 12px)" }
          : {};
      return (
        <div style={{ display: "grid", placeItems: "center", width: "100%", height: "100%", borderRadius: "inherit", background: bg, ...patternCss }}>
          {field("label") ? <span style={{ fontWeight: 600, fontSize: 12 }}>{field("label")}</span> : null}
        </div>
      );
    }
    default:
      return null;
  }
}
