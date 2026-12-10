import { describe, it, expect } from "vitest";
import { validateAIOperations, AIOperationContext, AIOperation, ValidationResult } from "@/lib/project-model/adapters/ai-validator";
import type { ProjectModel, ProjectModelScreen, ProjectModelComponent } from "@/types/project";

function createTestModel(): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [{
      id: "screen-home",
      name: "Home",
      components: [
        { id: "comp-text-1", type: "text", props: { text: "Hello" } },
        { id: "comp-btn-1", type: "button", props: { label: "Click" } }
      ],
      logic: {
        handlers: [{
          id: "handler-1",
          componentId: "comp-btn-1",
          event: "click",
          body: [
            { id: "block-1", kind: "statement", type: "set-property", inputs: { componentId: "comp-text-1", property: "text" } },
            { id: "block-2", kind: "statement", type: "navigate", inputs: { screenId: "screen-other" } }
          ]
        }]
      }
    }, {
      id: "screen-other",
      name: "Other",
      components: []
    }],
    navigation: { startScreenId: "screen-home" },
    variables: [
      { id: "var-1", name: "score", type: "number" },
      { id: "var-2", name: "playerName", type: "text" }
    ],
    assets: [
      { id: "asset-1", kind: "image", name: "logo.png" }
    ]
  };
}

function createContext(model: ProjectModel = createTestModel()): AIOperationContext {
  return {
    model,
    userId: "user-1",
    projectId: "proj-1",
  };
}

describe("AI Validator - Operation Validation", () => {
  describe("addComponent", () => {
    it("accepts valid addComponent operation", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        screenId: "screen-home",
        componentType: "text",
        ref: "new-text",
        props: { text: "New Text" },
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects missing screenId", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        componentType: "text",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_SCREEN_ID")).toBe(true);
    });

    it("rejects nonexistent screenId", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        screenId: "nonexistent",
        componentType: "text",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "SCREEN_NOT_FOUND")).toBe(true);
    });

    it("rejects missing componentType", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        screenId: "screen-home",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_COMPONENT_TYPE")).toBe(true);
    });

    it("warns on unknown component type", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        screenId: "screen-home",
        componentType: "unknown-type",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true); // warning, not error
      expect(result.warnings.some(w => w.code === "UNKNOWN_COMPONENT_TYPE")).toBe(true);
    });

    it("rejects duplicate ref", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        screenId: "screen-home",
        componentType: "text",
        ref: "comp-text-1", // Already exists
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "DUPLICATE_REF")).toBe(true);
    });

    it("validates parentId exists", () => {
      const operations: AIOperation[] = [{
        op: "addComponent",
        screenId: "screen-home",
        componentType: "text",
        parentId: "nonexistent",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "PARENT_NOT_FOUND")).toBe(true);
    });
  });

  describe("removeComponent", () => {
    it("accepts valid removeComponent operation", () => {
      const operations: AIOperation[] = [{
        op: "removeComponent",
        screenId: "screen-home",
        componentId: "comp-text-1",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects missing screenId", () => {
      const operations: AIOperation[] = [{
        op: "removeComponent",
        componentId: "comp-text-1",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_SCREEN_ID")).toBe(true);
    });

    it("rejects nonexistent componentId", () => {
      const operations: AIOperation[] = [{
        op: "removeComponent",
        screenId: "screen-home",
        componentId: "nonexistent",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "COMPONENT_NOT_FOUND")).toBe(true);
    });
  });

  describe("updateComponent", () => {
    it("accepts valid updateComponent operation", () => {
      const operations: AIOperation[] = [{
        op: "updateComponent",
        screenId: "screen-home",
        componentId: "comp-text-1",
        props: { text: "Updated" },
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects missing componentId", () => {
      const operations: AIOperation[] = [{
        op: "updateComponent",
        screenId: "screen-home",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_COMPONENT_ID")).toBe(true);
    });
  });

  describe("addScreen", () => {
    it("accepts valid addScreen operation", () => {
      const operations: AIOperation[] = [{
        op: "addScreen",
        screenId: "screen-new",
        name: "New Screen",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects duplicate screenId", () => {
      const operations: AIOperation[] = [{
        op: "addScreen",
        screenId: "screen-home",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "DUPLICATE_SCREEN_ID")).toBe(true);
    });
  });

  describe("removeScreen", () => {
    it("accepts valid removeScreen operation", () => {
      const operations: AIOperation[] = [{
        op: "removeScreen",
        screenId: "screen-other",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects removing last screen", () => {
      const singleScreenModel: ProjectModel = {
        ...createTestModel(),
        screens: [{ id: "screen-home", name: "Home", components: [] }],
      };
      const operations: AIOperation[] = [{
        op: "removeScreen",
        screenId: "screen-home",
      }];
      const result = validateAIOperations(operations, createContext(singleScreenModel));
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "CANNOT_REMOVE_LAST_SCREEN")).toBe(true);
    });

    it("warns when removing start screen", () => {
      const operations: AIOperation[] = [{
        op: "removeScreen",
        screenId: "screen-home",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.code === "REMOVING_START_SCREEN")).toBe(true);
    });
  });

  describe("addVariable", () => {
    it("accepts valid addVariable operation", () => {
      const operations: AIOperation[] = [{
        op: "addVariable",
        variableName: "newVar",
        variableType: "number",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects duplicate variable name", () => {
      const operations: AIOperation[] = [{
        op: "addVariable",
        variableName: "score",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "DUPLICATE_VARIABLE")).toBe(true);
    });
  });

  describe("removeVariable", () => {
    it("accepts valid removeVariable operation", () => {
      const operations: AIOperation[] = [{
        op: "removeVariable",
        variableName: "playerName",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects nonexistent variable", () => {
      const operations: AIOperation[] = [{
        op: "removeVariable",
        variableName: "nonexistent",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "VARIABLE_NOT_FOUND")).toBe(true);
    });

    it("warns when variable is used in logic", () => {
      const baseModel = createTestModel();
      const otherScreen = baseModel.screens[1]!;
      const homeScreen = baseModel.screens[0]!;
      const modelWithVarUsage: ProjectModel = {
        ...baseModel,
        screens: [{
          id: homeScreen.id,
          name: homeScreen.name,
          components: homeScreen.components,
          logic: {
            handlers: [{
              id: "h1",
              componentId: null,
              event: "start",
              body: [{
                id: "b1",
                kind: "statement",
                type: "set-variable",
                inputs: { name: "score" }
              }]
            }]
          }
        }, otherScreen]
      };
      const operations: AIOperation[] = [{
        op: "removeVariable",
        variableName: "score",
      }];
      const result = validateAIOperations(operations, createContext(modelWithVarUsage));
      expect(result.valid).toBe(true); // warning, not error
      expect(result.warnings.some(w => w.code === "VARIABLE_IN_USE")).toBe(true);
    });
  });

  describe("addHandler", () => {
    it("accepts valid addHandler operation", () => {
      const operations: AIOperation[] = [{
        op: "addHandler",
        screenId: "screen-home",
        name: "click", // event name
        ref: "new-handler",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects missing event name", () => {
      const operations: AIOperation[] = [{
        op: "addHandler",
        screenId: "screen-home",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_EVENT_NAME")).toBe(true);
    });

    it("rejects duplicate handler ref", () => {
      const operations: AIOperation[] = [{
        op: "addHandler",
        screenId: "screen-home",
        name: "click",
        ref: "handler-1", // Already exists
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "DUPLICATE_HANDLER_ID")).toBe(true);
    });
  });

  describe("addBlock", () => {
    it("accepts valid addBlock operation", () => {
      const operations: AIOperation[] = [{
        op: "addBlock",
        handlerId: "handler-1",
        blockId: "new-block",
        componentType: "set-property", // block type
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects missing handlerId", () => {
      const operations: AIOperation[] = [{
        op: "addBlock",
        blockId: "new-block",
        componentType: "set-property",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_HANDLER_ID")).toBe(true);
    });

    it("rejects nonexistent handlerId", () => {
      const operations: AIOperation[] = [{
        op: "addBlock",
        handlerId: "nonexistent",
        blockId: "new-block",
        componentType: "set-property",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "HANDLER_NOT_FOUND")).toBe(true);
    });

    it("rejects missing block type", () => {
      const operations: AIOperation[] = [{
        op: "addBlock",
        handlerId: "handler-1",
        blockId: "new-block",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_BLOCK_TYPE")).toBe(true);
    });

    it("rejects unknown block type", () => {
      const operations: AIOperation[] = [{
        op: "addBlock",
        handlerId: "handler-1",
        blockId: "new-block",
        componentType: "unknown-block-type",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "UNKNOWN_BLOCK_TYPE")).toBe(true);
    });
  });

  describe("removeBlock", () => {
    it("accepts valid removeBlock operation", () => {
      const operations: AIOperation[] = [{
        op: "removeBlock",
        handlerId: "handler-1",
        blockId: "block-1",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects nonexistent block", () => {
      const operations: AIOperation[] = [{
        op: "removeBlock",
        handlerId: "handler-1",
        blockId: "nonexistent",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "BLOCK_NOT_FOUND")).toBe(true);
    });
  });

  describe("setProperty", () => {
    it("accepts valid setProperty operation", () => {
      const operations: AIOperation[] = [{
        op: "setProperty",
        componentId: "comp-text-1",
        input: "text",
        value: "New Value",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects missing property", () => {
      const operations: AIOperation[] = [{
        op: "setProperty",
        componentId: "comp-text-1",
        value: "New Value",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_PROPERTY")).toBe(true);
    });

    it("rejects missing value", () => {
      const operations: AIOperation[] = [{
        op: "setProperty",
        componentId: "comp-text-1",
        input: "text",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_VALUE")).toBe(true);
    });
  });

  describe("setVariable", () => {
    it("accepts valid setVariable operation", () => {
      const operations: AIOperation[] = [{
        op: "setVariable",
        variableName: "score",
        value: 100,
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects nonexistent variable", () => {
      const operations: AIOperation[] = [{
        op: "setVariable",
        variableName: "nonexistent",
        value: 100,
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "VARIABLE_NOT_FOUND")).toBe(true);
    });
  });

  describe("navigate", () => {
    it("accepts valid navigate operation", () => {
      const operations: AIOperation[] = [{
        op: "navigate",
        screenId: "screen-other",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("rejects nonexistent target screen", () => {
      const operations: AIOperation[] = [{
        op: "navigate",
        screenId: "nonexistent",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "SCREEN_NOT_FOUND")).toBe(true);
    });
  });

  describe("Unknown operations", () => {
    it("rejects unknown operation type", () => {
      const operations: AIOperation[] = [{
        op: "unknownOperation",
      }];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "INVALID_OP")).toBe(true);
    });

    it("rejects missing op field", () => {
      const operations: AIOperation[] = [{}] as AIOperation[];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.some(d => d.code === "MISSING_OP")).toBe(true);
    });
  });

  describe("Multiple operations", () => {
    it("validates multiple operations", () => {
      const operations: AIOperation[] = [
        { op: "addComponent", screenId: "screen-home", componentType: "text", ref: "new-1" },
        { op: "addVariable", variableName: "newVar" },
        { op: "removeComponent", screenId: "screen-home", componentId: "comp-btn-1" },
      ];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(true);
    });

    it("collects errors from all operations", () => {
      const operations: AIOperation[] = [
        { op: "addComponent", componentType: "text" }, // missing screenId
        { op: "removeVariable", variableName: "nonexistent" }, // not found
      ];
      const result = validateAIOperations(operations, createContext());
      expect(result.valid).toBe(false);
      expect(result.diagnostics.filter(d => d.severity === "error")).toHaveLength(2);
    });
  });
});