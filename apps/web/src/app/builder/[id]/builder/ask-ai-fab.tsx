"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/auth/auth-provider";

export function AskAIFab({
  remaining,
  onClick: onOpen,
  empty,
  label = "Ask to AI",
  draggable = true,
  userId: userIdProp,
}: {
  remaining: number | null;
  onClick: () => void;
  empty?: boolean;
  label?: string;
  draggable?: boolean;
  userId?: string;
}) {
  const auth = useAuthSafe();
  const userId = userIdProp ?? auth?.user?.id ?? "anonymous";
  const storageKey = `ideaven:ask-ai-fab:pos:v1:${userId}`;

  const buttonRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragState = useRef({
    active: false,
    moved: false,
    pointerId: null as number | null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const suppressClick = useRef(false);
  const lastDragEnd = useRef(0);

  const clamp = useCallback((x: number, y: number) => {
    const el = buttonRef.current;
    const w = el?.offsetWidth ?? 120;
    const h = el?.offsetHeight ?? 44;
    const margin = 8;
    const vv = window.visualViewport;
    const vw = vv?.width ?? window.innerWidth;
    const vh = vv?.height ?? window.innerHeight;
    const offsetX = vv?.offsetLeft ?? 0;
    const offsetY = vv?.offsetTop ?? 0;
    const maxX = Math.max(margin, offsetX + vw - w - margin);
    const maxY = Math.max(margin, offsetY + vh - h - margin);
    return {
      x: Math.min(Math.max(x, margin + offsetX), maxX),
      y: Math.min(Math.max(y, margin + offsetY), maxY),
    };
  }, []);

  // Restore persisted position for this user. Reset first so a previous
  // account's position cannot leak into the current session.
  useEffect(() => {
    setPos(null);
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
          setPos(clamp(parsed.x, parsed.y));
        }
      }
    } catch {
      // Ignore storage/parse errors; fall back to default position.
    }
  }, [storageKey, clamp]);

  // Keep the button inside the viewport on resize / rotation / zoom.
  useEffect(() => {
    function onResize() {
      setPos((prev) => (prev ? clamp(prev.x, prev.y) : prev));
    }
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", onResize);
      vv.addEventListener("scroll", onResize);
    }
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      if (vv) {
        vv.removeEventListener("resize", onResize);
        vv.removeEventListener("scroll", onResize);
      }
    };
  }, [clamp]);

  const persist = useCallback(
    (next: { x: number; y: number } | null) => {
      try {
        if (next) window.localStorage.setItem(storageKey, JSON.stringify(next));
        else window.localStorage.removeItem(storageKey);
      } catch {
        // Storage unavailable; position still works for this session.
      }
    },
    [storageKey],
  );

  const resetPosition = useCallback(() => {
    setPos(null);
    persist(null);
  }, [persist]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!draggable) return;
      if (e.button !== 0 && e.button !== undefined) return;
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      dragState.current = {
        active: true,
        moved: false,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: rect.left,
        originY: rect.top,
      };
      setDragging(true);
      try {
        buttonRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture unsupported; drag still works while pointer stays down.
      }
      e.preventDefault();
    },
    [draggable],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const state = dragState.current;
      if (!state.active || state.pointerId !== e.pointerId) return;
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      if (Math.hypot(dx, dy) > 4) state.moved = true;
      setPos(clamp(state.originX + dx, state.originY + dy));
    },
    [clamp],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const state = dragState.current;
      if (!state.active || state.pointerId !== e.pointerId) return;
      state.active = false;
      setDragging(false);
      try {
        buttonRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore.
      }
      if (state.moved) {
        setPos((next) => {
          if (next) persist(next);
          return next;
        });
        suppressClick.current = true;
        lastDragEnd.current = Date.now();
        window.setTimeout(() => {
          suppressClick.current = false;
        }, 0);
      }
    },
    [persist],
  );

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (suppressClick.current || Date.now() - lastDragEnd.current < 300) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      onOpen();
    },
    [onOpen],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (!draggable) return;
      const step = e.shiftKey ? 48 : 16;
      if (e.key === "Home" || e.key === "r" || e.key === "R") {
        e.preventDefault();
        resetPosition();
        return;
      }
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      if (dx === 0 && dy === 0) return;
      e.preventDefault();
      setPos((prev) => {
        const base = prev ?? (() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          return rect ? { x: rect.left, y: rect.top } : { x: 16, y: 16 };
        })();
        const next = clamp(base.x + dx, base.y + dy);
        persist(next);
        return next;
      });
    },
    [draggable, clamp, persist, resetPosition],
  );

  const style: React.CSSProperties = pos
    ? {
        position: "fixed",
        left: 0,
        top: 0,
        right: "auto",
        bottom: "auto",
        transform: `translate(${pos.x}px, ${pos.y}px)`,
        zIndex: 60,
        cursor: dragging ? "grabbing" : "grab",
        touchAction: "none",
        userSelect: "none",
      }
    : {
        cursor: draggable ? "grab" : undefined,
        touchAction: draggable ? "none" : undefined,
      };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-ask-ai-fab="true"
        data-empty={empty ? "true" : "false"}
        data-dragging={dragging ? "true" : "false"}
        className={`ask-ai-fab focus-ring-violet${dragging ? " ask-ai-fab--dragging" : ""}`}
        style={style}
        onClick={handleClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        title={
          empty
            ? "Token AI gratis habis — buka paket token. Drag untuk memindahkan; Home reset."
            : `Ask to AI — ${remaining ?? "…"} token gratis tersisa hari ini. Drag untuk memindahkan; Home reset.`
        }
        aria-label={
          empty
            ? "Ask to AI — token habis, buka paket token. Bisa digeser."
            : `Ask to AI — ${remaining ?? 0} token gratis tersisa. Bisa digeser.`
        }
      >
        <span className="ask-ai-spark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
            <path d="M19 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z" />
          </svg>
        </span>
        <span className="ask-ai-label">{label}</span>
        <span className="ask-ai-badge" aria-hidden="true">
          {remaining === null ? "AI" : `${remaining}`}
        </span>
      </button>
      {draggable && pos ? (
        <button
          type="button"
          className="ask-ai-reset"
          style={{
            position: "fixed",
            left: pos.x,
            top: pos.y - 26,
            zIndex: 61,
          }}
          onClick={resetPosition}
          aria-label="Reset Ask to AI position"
          title="Reset posisi"
        >
          ↺
        </button>
      ) : null}
    </>
  );
}

function useAuthSafe() {
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useAuth();
  } catch {
    return null;
  }
}
