import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const reduced = vi.hoisted(() => ({ current: false }));
const thumb = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));

vi.mock("framer-motion", () => ({
  motion: {
    span: (props: Record<string, unknown>) => {
      thumb.last = props;
      const { initial: _initial, animate: _animate, transition: _transition, ...rest } = props;
      return (
        <span
          {...rest}
          data-animate={JSON.stringify(_animate)}
          data-transition={JSON.stringify(_transition)}
        />
      );
    },
  },
  useReducedMotion: () => reduced.current,
}));

import { ThemeProvider } from "@/theme/theme-provider";
import { ThemeToggle } from "@/theme/theme-toggle";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  reduced.current = false;
  thumb.last = null;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderToggle() {
  act(() => {
    root.render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
  });
}

function option(name: string): HTMLButtonElement {
  return container.querySelector(`[data-theme-option="${name}"]`) as HTMLButtonElement;
}

function clickButton(button: HTMLButtonElement) {
  act(() => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("ThemeToggle", () => {
  it("renders one track with three real, keyboard-accessible buttons", () => {
    renderToggle();
    const track = container.querySelector('[data-theme-toggle="true"]');
    expect(track).not.toBeNull();
    expect(track?.getAttribute("role")).toBe("group");
    for (const name of ["light", "system", "dark"]) {
      const btn = option(name);
      expect(btn).not.toBeNull();
      expect(btn.tagName).toBe("BUTTON");
      expect(btn.getAttribute("type")).toBe("button");
      expect(btn.getAttribute("aria-label")).toContain("theme");
    }
    // Only one thumb exists for the whole control.
    expect(container.querySelectorAll('[data-theme-thumb="true"]').length).toBe(1);
  });

  it("applies the dark theme and moves the thumb to the dark segment", () => {
    renderToggle();
    clickButton(option("dark"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("ideaven-theme")).toBe("dark");
    expect(option("dark").getAttribute("aria-pressed")).toBe("true");
    expect(option("light").getAttribute("aria-pressed")).toBe("false");
    // Segments are 30px wide, dark is index 2 → thumb x = 60.
    expect((thumb.last?.animate as { x?: number } | undefined)?.x).toBe(60);
  });

  it("uses a 200–300ms transition when motion is allowed", () => {
    renderToggle();
    clickButton(option("dark"));
    const transition = thumb.last?.transition as { duration?: number };
    expect(transition.duration).toBeGreaterThanOrEqual(0.2);
    expect(transition.duration).toBeLessThanOrEqual(0.3);
  });

  it("removes the slide transition when the user prefers reduced motion", () => {
    reduced.current = true;
    renderToggle();
    clickButton(option("light"));
    const transition = thumb.last?.transition as { duration?: number };
    expect(transition.duration).toBe(0);
  });
});
