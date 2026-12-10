import { describe, it, expect } from "vitest";
import { validateModel } from "@/lib/project-model/adapters/migration";
import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelBlock, ProjectModelLogic, ProjectModelHandler } from "@/types/project";

function createValidModel(overrides: Partial<ProjectModel> = {}): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [{ id: "screen-home", name: "Home", components: [] }],
    navigation: { startScreenId: "screen-home" },
    variables: [],
    assets: [],
    ...overrides,
  };
}

describe("validateModel - Canonical IR Validation", () => {
  describe("Schema Version", () => {
    it("accepts schemaVersion: 1", () => {
      const model = createValidModel({ schemaVersion: 1 });
      const diagnostics = validateModel(model);
      expect(diagnostics.filter(d => d.code === "INVALID_SCHEMA_VERSION")).toHaveLength(0);
    });

    it("rejects schemaVersion: 0", () => {
      const model = createValidModel({ schemaVersion: 0 });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "INVALID_SCHEMA_VERSION" && d.severity === "error")).toBe(true);
    });

    it("accepts schemaVersion: 99 (only validates >= 1)", () => {
      const model = createValidModel({ schemaVersion: 99 });
      const diagnostics = validateModel(model);
      // validateModel only checks >= 1, not specific versions
      expect(diagnostics.filter(d => d.code === "INVALID_SCHEMA_VERSION")).toHaveLength(0);
    });

    it("rejects missing schemaVersion", () => {
      const model = createValidModel();
      delete (model as any).schemaVersion;
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "INVALID_SCHEMA_VERSION" && d.severity === "error")).toBe(true);
    });
  });

  describe("Screens", () => {
    it("accepts empty screens array (no validation for minimum screens)", () => {
      const model = createValidModel({ screens: [] });
      const diagnostics = validateModel(model);
      // validateModel doesn't check for minimum screens
      expect(diagnostics.filter(d => d.code === "SCREEN_MISSING_ID")).toHaveLength(0);
    });

    it("rejects duplicate screen IDs", () => {
      const model = createValidModel({
        screens: [
          { id: "screen-1", name: "Screen 1", components: [] },
          { id: "screen-1", name: "Screen 2", components: [] },
        ],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "DUPLICATE_SCREEN_ID" && d.severity === "error")).toBe(true);
    });

    it("rejects screens with missing IDs", () => {
      const model = createValidModel({
        screens: [
          { id: "", name: "Screen 1", components: [] },
        ],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "SCREEN_MISSING_ID" && d.severity === "error")).toBe(true);
    });
  });

  describe("Navigation", () => {
    it("accepts valid startScreenId", () => {
      const model = createValidModel({
        screens: [{ id: "screen-1", name: "Screen 1", components: [] }],
        navigation: { startScreenId: "screen-1" },
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.filter(d => d.code === "INVALID_START_SCREEN")).toHaveLength(0);
    });

    it("rejects startScreenId that doesn't exist", () => {
      const model = createValidModel({
        screens: [{ id: "screen-1", name: "Screen 1", components: [] }],
        navigation: { startScreenId: "nonexistent" },
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "INVALID_START_SCREEN" && d.severity === "error")).toBe(true);
    });
  });

  describe("Components", () => {
    it("accepts unique component IDs", () => {
      const model = createValidModel({
        screens: [{
          id: "screen-1",
          name: "Screen 1",
          components: [
            { id: "comp-1", type: "text", props: {} },
            { id: "comp-2", type: "button", props: {} },
          ],
        }],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.filter(d => d.code === "DUPLICATE_COMPONENT_ID")).toHaveLength(0);
    });

    it("rejects duplicate component IDs within a screen", () => {
      const model = createValidModel({
        screens: [{
          id: "screen-1",
          name: "Screen 1",
          components: [
            { id: "comp-1", type: "text", props: {} },
            { id: "comp-1", type: "button", props: {} },
          ],
        }],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "DUPLICATE_COMPONENT_ID" && d.severity === "error")).toBe(true);
    });

    it("rejects components with missing IDs", () => {
      const model = createValidModel({
        screens: [{
          id: "screen-1",
          name: "Screen 1",
          components: [{ id: "", type: "text", props: {} }],
        }],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "COMPONENT_MISSING_ID" && d.severity === "error")).toBe(true);
    });
  });

  describe("Variables", () => {
    it("accepts unique variable names", () => {
      const model = createValidModel({
        variables: [
          { id: "var-1", name: "score", type: "number" },
          { id: "var-2", name: "playerName", type: "text" },
        ],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.filter(d => d.code === "DUPLICATE_VARIABLE_NAME")).toHaveLength(0);
    });

    it("rejects duplicate variable names", () => {
      const model = createValidModel({
        variables: [
          { id: "var-1", name: "score", type: "number" },
          { id: "var-2", name: "score", type: "text" },
        ],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "DUPLICATE_VARIABLE_NAME" && d.severity === "error")).toBe(true);
    });

    it("rejects variables with missing IDs", () => {
      const model = createValidModel({
        variables: [{ id: "", name: "score", type: "number" }],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "VARIABLE_MISSING_ID" && d.severity === "error")).toBe(true);
    });
  });

  describe("Assets", () => {
    it("accepts unique asset IDs", () => {
      const model = createValidModel({
        assets: [
          { id: "asset-1", kind: "image", name: "logo.png" },
          { id: "asset-2", kind: "audio", name: "sound.mp3" },
        ],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.filter(d => d.code === "DUPLICATE_ASSET_ID")).toHaveLength(0);
    });

    it("rejects duplicate asset IDs", () => {
      const model = createValidModel({
        assets: [
          { id: "asset-1", kind: "image", name: "logo.png" },
          { id: "asset-1", kind: "audio", name: "sound.mp3" },
        ],
      });
      const diagnostics = validateModel(model);
      expect(diagnostics.some(d => d.code === "DUPLICATE_ASSET_ID" && d.severity === "error")).toBe(true);
    });
  });
});