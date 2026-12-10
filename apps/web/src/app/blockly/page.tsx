"use client";

import { BlocklyMode, type BlocklyPersistence } from "@/components/blockly/blockly-mode";

/**
 * Standalone Blockly playground (no auth) — the same BlocklyMode the builder
 * uses, backed by localStorage so the full vertical slice (blocks → JS →
 * sandboxed preview, save/reload) can be exercised without the API. The real
 * builder wires the identical component to the project workspace endpoints.
 */

const STORAGE_KEY = "ideaven.blockly.demo.v1";

const demoPersistence: BlocklyPersistence = {
  async load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  },
  async save(workspace) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
  },
};

export default function BlocklyDemoPage() {
  return (
    <main className="h-dvh w-full">
      <BlocklyMode
        persistence={demoPersistence}
        onReady={(handle) => {
          (window as unknown as { __ideavenBlockly?: unknown }).__ideavenBlockly = handle;
        }}
      />
    </main>
  );
}