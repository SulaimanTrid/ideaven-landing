import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { WebExportAdapter, AndroidExportAdapter, WindowsExportAdapter, PreviewExportAdapter } from "./export-adapter";
import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelLogic, ProjectModelHandler, ProjectModelBlock } from "@/types/project";

function createTestModel(overrides: Partial<ProjectModel> = {}): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [
      {
        id: "screen-home",
        name: "Home",
        components: [],
        logic: {
          handlers: [],
        },
      },
    ],
    navigation: { startScreenId: "screen-home" },
    variables: [],
    assets: [],
    ...overrides,
  };
}

function createModelWithLogic(): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [
      {
        id: "screen-home",
        name: "Home",
        components: [
          { id: "c1", type: "text", props: { text: "Hello" } },
          { id: "c2", type: "button", props: { label: "Click" } },
        ],
        logic: {
          handlers: [
            {
              id: "h1",
              componentId: "c2",
              event: "click",
              body: [
                { id: "b1", kind: "statement", type: "set-property", inputs: { componentId: "c1", property: "text" }, slots: { value: { id: "b2", kind: "expression", type: "text", inputs: { value: "Clicked!" } } } },
              ],
            },
          ],
        },
      },
    ],
    navigation: { startScreenId: "screen-home" },
    variables: [{ id: "v1", name: "score", type: "number" }],
    assets: [{ id: "a1", kind: "image", name: "logo.png" }],
  };
}

function createModelWithExtensionBlock(): ProjectModel {
  const model = createModelWithLogic();
  model.screens[0]!.logic!.handlers[0]!.body.push({
    id: "b-ext",
    kind: "statement",
    type: "ext:custom:my-block",
  });
  return model;
}

function createModelWithDanglingRef(): ProjectModel {
  const model = createModelWithLogic();
  model.screens[0]!.logic!.handlers[0]!.body.push({
    id: "b-dangle",
    kind: "statement",
    type: "set-property",
    inputs: { componentId: "non-existent", property: "text" },
    slots: { value: { id: "b-val", kind: "expression", type: "text", inputs: { value: "test" } } },
  });
  return model;
}

function createModelWithUnknownBlock(): ProjectModel {
  const model = createModelWithLogic();
  model.screens[0]!.logic!.handlers[0]!.body.push({
    id: "b-unknown",
    kind: "statement",
    type: "unknown-block-type",
  });
  return model;
}

function createModelWithSceneComponents(): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "game",
    settings: { theme: "light" },
    screens: [
      {
        id: "screen-scene",
        name: "Scene",
        components: [
          { id: "c-player", type: "player" },
          { id: "c-platform", type: "platform" },
        ],
        logic: { handlers: [] },
      },
    ],
    navigation: { startScreenId: "screen-scene" },
    variables: [],
    assets: [],
  };
}

function createModelWith3DComponents(): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "3d",
    settings: { theme: "light" },
    screens: [
      {
        id: "screen-3d",
        name: "3D Scene",
        components: [
          { id: "c-cube", type: "cube3d" },
          { id: "c-camera", type: "camera3d" },
        ],
        logic: { handlers: [] },
      },
    ],
    navigation: { startScreenId: "screen-3d" },
    variables: [],
    assets: [],
  };
}

describe("ExportAdapter", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("WebExportAdapter", () => {
    const adapter = new WebExportAdapter();

    it("has correct version", () => {
      expect(adapter.getVersion()).toBe("1.0.0");
    });

    it("validates model with no screens as error", () => {
      const model = createTestModel({ screens: [] });
      const result = adapter.validateForExport(model, "web");
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "NO_SCREENS")).toBe(true);
    });

    it("validates model with invalid start screen as error", () => {
      const model = createTestModel({
        navigation: { startScreenId: "non-existent" },
      });
      const result = adapter.validateForExport(model, "web");
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "INVALID_START_SCREEN")).toBe(true);
    });

    it("validates valid model as valid", () => {
      const model = createTestModel();
      const result = adapter.validateForExport(model, "web");
      expect(result.valid).toBe(true);
    });

    it("rejects unsupported target", () => {
      const model = createTestModel();
      const result = adapter.validateForExport(model, "android");
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "UNSUPPORTED_TARGET")).toBe(true);
    });

    // Note: Comprehensive validation (extension blocks, dangling refs, unknown blocks, capabilities) 
    // is performed server-side. Client adapters do basic pre-flight checks only.

    it("exports successfully on valid response", async () => {
      const model = createTestModel();
      const mockHtml = "<!DOCTYPE html><html><body>Test</body></html>";
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        text: vi.fn().mockResolvedValue(mockHtml),
      });

      const result = await adapter.export(model, "web", { minify: true });
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(false);
      expect(result.data.files).toBeDefined();
      expect(Object.keys(result.data.files).length).toBeGreaterThan(0);
      expect(result.data.entryPoint).toBeDefined();
      expect(result.data.manifest.target).toBe("web");
    });

    it("handles HTTP error response", async () => {
      const model = createTestModel();
      
      (global.fetch as any).mockResolvedValue({
        ok: false,
        status: 500,
        json: vi.fn().mockResolvedValue({ error: { message: "Server error" } }),
      });

      const result = await adapter.export(model, "web", {});
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(true);
      expect(result.diagnostics.some(d => d.code === "EXPORT_FAILED")).toBe(true);
    });

    it("handles invalid HTML artifact", async () => {
      const model = createTestModel();
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        text: vi.fn().mockResolvedValue("Not HTML"),
      });

      const result = await adapter.export(model, "web", {});
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(true);
      expect(result.diagnostics.some(d => d.code === "INVALID_ARTIFACT")).toBe(true);
    });

    it("handles network error", async () => {
      const model = createTestModel();
      
      (global.fetch as any).mockRejectedValue(new Error("Network error"));

      const result = await adapter.export(model, "web", {});
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(true);
      expect(result.diagnostics.some(d => d.code === "EXPORT_ERROR")).toBe(true);
    });
  });

  describe("AndroidExportAdapter", () => {
    const adapter = new AndroidExportAdapter();

    it("has correct version", () => {
      expect(adapter.getVersion()).toBe("1.0.0");
    });

    it("validates model with no screens as error", () => {
      const model = createTestModel({ screens: [] });
      const result = adapter.validateForExport(model, "android");
      expect(result.valid).toBe(false);
    });

    it("rejects unsupported target", () => {
      const model = createTestModel();
      const result = adapter.validateForExport(model, "web");
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "UNSUPPORTED_TARGET")).toBe(true);
    });

    // Note: Comprehensive validation is performed server-side

    it("exports APK successfully", async () => {
      const model = createTestModel();
      const mockZip = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0]); // PK header
      
      const mockBlob = {
        arrayBuffer: vi.fn().mockResolvedValue(mockZip.buffer),
      };
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        blob: vi.fn().mockResolvedValue(mockBlob),
      });

      const result = await adapter.export(model, "android", { customRuntimePath: "apk" });
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(false);
      expect(result.data.files).toBeDefined();
      expect(result.data.manifest.target).toBe("android");
      expect(result.diagnostics.some(d => d.code === "BUILD_REQUIRED")).toBe(true);
    });

    it("exports AAB successfully", async () => {
      const model = createTestModel();
      const mockZip = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0]);
      
      const mockBlob = {
        arrayBuffer: vi.fn().mockResolvedValue(mockZip.buffer),
      };
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        blob: vi.fn().mockResolvedValue(mockBlob),
      });

      const result = await adapter.export(model, "android", { customRuntimePath: "aab" });
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(false);
      expect(result.data.manifest.target).toBe("android");
    });

    it("handles invalid zip artifact", async () => {
      const model = createTestModel();
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        blob: vi.fn().mockResolvedValue(new Blob(["not a zip"], { type: "application/zip" })),
      });

      const result = await adapter.export(model, "android", {});
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(true);
      expect(result.diagnostics.some(d => d.code === "INVALID_ARTIFACT")).toBe(true);
    });
  });

  describe("WindowsExportAdapter", () => {
    const adapter = new WindowsExportAdapter();

    it("has correct version", () => {
      expect(adapter.getVersion()).toBe("1.0.0");
    });

    it("validates model with no screens as error", () => {
      const model = createTestModel({ screens: [] });
      const result = adapter.validateForExport(model, "desktop");
      expect(result.valid).toBe(false);
    });

    it("rejects unsupported target", () => {
      const model = createTestModel();
      const result = adapter.validateForExport(model, "web");
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "UNSUPPORTED_TARGET")).toBe(true);
    });

    // Note: Comprehensive validation is performed server-side

    it("exports successfully", async () => {
      const model = createTestModel();
      const mockZip = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0]);
      
      const mockBlob = {
        arrayBuffer: vi.fn().mockResolvedValue(mockZip.buffer),
      };
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        blob: vi.fn().mockResolvedValue(mockBlob),
      });

      const result = await adapter.export(model, "desktop", {});
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(false);
      expect(result.data.files).toBeDefined();
      expect(result.data.manifest.target).toBe("desktop");
      expect(result.diagnostics.some(d => d.code === "BUILD_REQUIRED")).toBe(true);
    });
  });

  describe("PreviewExportAdapter", () => {
    const adapter = new PreviewExportAdapter();

    it("has correct version", () => {
      expect(adapter.getVersion()).toBe("1.0.0");
    });

    it("rejects unsupported target", () => {
      const model = createTestModel();
      const result = adapter.validateForExport(model, "web");
      expect(result.valid).toBe(false);
    });

    it("delegates to WebExportAdapter for export", async () => {
      const model = createTestModel();
      const mockHtml = "<!DOCTYPE html><html><body>Preview</body></html>";
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        text: vi.fn().mockResolvedValue(mockHtml),
      });

      const result = await adapter.export(model, "preview", {});
      
      expect(result.diagnostics.some(d => d.severity === "error")).toBe(false);
      expect(result.data.manifest.target).toBe("preview");
      expect(result.diagnostics.some(d => d.code === "PREVIEW_EXPORT")).toBe(true);
    });
  });

  describe("ExportAdapter integration with complex model", () => {
    const webAdapter = new WebExportAdapter();
    const androidAdapter = new AndroidExportAdapter();
    const windowsAdapter = new WindowsExportAdapter();

    it("validates model with components and logic", () => {
      const model = createModelWithLogic();
      const result = webAdapter.validateForExport(model, "web");
      expect(result.valid).toBe(true);
    });

    it("includes all screens in manifest", async () => {
      const model = createModelWithLogic();
      const mockHtml = "<!DOCTYPE html><html><body>Test</body></html>";
      
      (global.fetch as any).mockResolvedValue({
        ok: true,
        text: vi.fn().mockResolvedValue(mockHtml),
      });

      const result = await webAdapter.export(model, "web", {});
      
      expect(result.data.manifest.modelSchemaVersion).toBe(1);
      expect(result.data.manifest.modelRevision).toBe(1);
      expect(result.data.manifest.generatedAt).toBeDefined();
    });
  });
});