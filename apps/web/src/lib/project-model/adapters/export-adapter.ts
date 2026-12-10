import type { ProjectModel } from "@/types/project";
import {
  ExportAdapter,
  ExportTarget,
  ExportOptions,
  ExportBundle,
  AdapterResult,
  AdapterDiagnostic,
  AdapterValidationResult,
} from "./contracts";
import { projectApi } from "@/lib/api";

function buildApiUrl(path: string): string {
  return `${window.location.origin}${path}`;
}

async function fetchWithCredentials(url: string, options?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...options,
    credentials: "include",
  });
}

function createErrorDiagnostic(code: string, message: string): AdapterDiagnostic {
  return { severity: "error", code, message };
}

function createWarningDiagnostic(code: string, message: string): AdapterDiagnostic {
  return { severity: "warning", code, message };
}

function createInfoDiagnostic(code: string, message: string): AdapterDiagnostic {
  return { severity: "info", code, message };
}

export class WebExportAdapter implements ExportAdapter {
  getVersion(): string {
    return "1.0.0";
  }

  async export(
    model: ProjectModel,
    target: ExportTarget,
    options: ExportOptions
  ): Promise<AdapterResult<ExportBundle>> {
    const diagnostics: AdapterDiagnostic[] = [];

    if (target !== "web" && target !== "preview") {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("INVALID_TARGET", `WebExportAdapter only supports 'web' and 'preview' targets, got '${target}'`)],
      };
    }

    try {
      const modelJson = JSON.stringify(model);
      const response = await fetchWithCredentials(buildApiUrl(projectApi.exportHTMLUrl("")), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: modelJson,
      });

      if (!response.ok) {
        let message = `Export failed with HTTP ${response.status}`;
        try {
          const errorData = await response.json();
          if (errorData?.error?.message) message = errorData.error.message;
        } catch {
          // ignore parse error
        }
        return {
          data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
          diagnostics: [createErrorDiagnostic("EXPORT_FAILED", message)],
        };
      }

      const html = await response.text();

      if (!html.trim().startsWith("<!DOCTYPE") && !html.trim().startsWith("<html")) {
        return {
          data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
          diagnostics: [createErrorDiagnostic("INVALID_ARTIFACT", "Server returned invalid HTML artifact")],
        };
      }

      const fileName = `${model.screens[0]?.name ?? "export"}.html`.replace(/[^a-z0-9.-]/gi, "-");
      const files: Record<string, string | Uint8Array> = {
        [fileName]: html,
      };

      return {
        data: {
          files,
          entryPoint: fileName,
          manifest: this.createManifest(model, target),
        },
        diagnostics: [...diagnostics, createInfoDiagnostic("EXPORT_COMPLETE", `Web export generated: ${fileName} (${html.length} bytes)`)],
      };
    } catch (err) {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("EXPORT_ERROR", `Web export failed: ${String(err).slice(0, 200)}`)],
      };
    }
  }

  validateForExport(model: ProjectModel, target: ExportTarget): AdapterValidationResult {
    const diagnostics: AdapterDiagnostic[] = [];

    if (!model || model.screens.length === 0) {
      diagnostics.push(createErrorDiagnostic("NO_SCREENS", "The project has no screens to export."));
    }

    const startId = model.navigation?.startScreenId;
    if (startId && !model.screens.some((s) => s.id === startId)) {
      diagnostics.push(createErrorDiagnostic("INVALID_START_SCREEN", "The start screen no longer exists."));
    }

    if (target !== "web" && target !== "preview") {
      diagnostics.push(createErrorDiagnostic("UNSUPPORTED_TARGET", `WebExportAdapter does not support target '${target}'`));
    }

    return { valid: diagnostics.filter((d) => d.severity === "error").length === 0, diagnostics };
  }

  private createManifest(model: ProjectModel, target: ExportTarget): ExportBundle["manifest"] {
    return {
      version: "1.0.0",
      target,
      modelSchemaVersion: model.schemaVersion,
      modelRevision: model.revision,
      generatedAt: new Date().toISOString(),
      entryPoint: "index.html",
      dependencies: [],
    };
  }
}

export class AndroidExportAdapter implements ExportAdapter {
  getVersion(): string {
    return "1.0.0";
  }

  async export(
    model: ProjectModel,
    target: ExportTarget,
    options: ExportOptions
  ): Promise<AdapterResult<ExportBundle>> {
    const diagnostics: AdapterDiagnostic[] = [];

    if (target !== "android") {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("INVALID_TARGET", `AndroidExportAdapter only supports 'android' target, got '${target}'`)],
      };
    }

    const format = options.customRuntimePath === "aab" ? "aab" : "apk";

    try {
      const modelJson = JSON.stringify(model);
      const response = await fetchWithCredentials(
        buildApiUrl(projectApi.exportAndroidUrl("", format))
      );

      if (!response.ok) {
        let message = `Android export failed with HTTP ${response.status}`;
        try {
          const errorData = await response.json();
          if (errorData?.error?.message) message = errorData.error.message;
        } catch {
          // ignore parse error
        }
        return {
          data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
          diagnostics: [createErrorDiagnostic("EXPORT_FAILED", message)],
        };
      }

      const zipBlob = await response.blob();
      const zipBytes = await zipBlob.arrayBuffer();

      const zipHeader = new Uint8Array(zipBytes.slice(0, 4));
      const isZip = zipHeader[0] === 0x50 && zipHeader[1] === 0x4B; // "PK"
      if (zipBytes.byteLength < 4 || !isZip) {
        return {
          data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
          diagnostics: [createErrorDiagnostic("INVALID_ARTIFACT", "Server returned invalid zip archive")],
        };
      }

      const fileName = `${model.screens[0]?.name ?? "export"}-android-${format}.zip`.replace(/[^a-z0-9.-]/gi, "-");
      const files: Record<string, string | Uint8Array> = {
        [fileName]: new Uint8Array(zipBytes),
      };

      return {
        data: {
          files,
          entryPoint: fileName,
          manifest: this.createManifest(model, target),
        },
        diagnostics: [
          ...diagnostics,
          createInfoDiagnostic("EXPORT_COMPLETE", `Android ${format.toUpperCase()} project generated: ${fileName} (${zipBytes.byteLength} bytes)`),
          createInfoDiagnostic("BUILD_REQUIRED", "This is a Gradle project zip. Build the APK/AAB with Android Studio, Gradle CLI, or the included GitHub Actions workflow."),
        ],
      };
    } catch (err) {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("EXPORT_ERROR", `Android export failed: ${String(err).slice(0, 200)}`)],
      };
    }
  }

  validateForExport(model: ProjectModel, target: ExportTarget): AdapterValidationResult {
    const diagnostics: AdapterDiagnostic[] = [];

    if (!model || model.screens.length === 0) {
      diagnostics.push(createErrorDiagnostic("NO_SCREENS", "The project has no screens to export."));
    }

    if (target !== "android") {
      diagnostics.push(createErrorDiagnostic("UNSUPPORTED_TARGET", `AndroidExportAdapter only supports 'android' target`));
    }

    return { valid: diagnostics.filter((d) => d.severity === "error").length === 0, diagnostics };
  }

  private createManifest(model: ProjectModel, target: ExportTarget): ExportBundle["manifest"] {
    return {
      version: "1.0.0",
      target,
      modelSchemaVersion: model.schemaVersion,
      modelRevision: model.revision,
      generatedAt: new Date().toISOString(),
      entryPoint: "app/src/main/assets/index.html",
      dependencies: ["androidx.appcompat:appcompat:1.7.0"],
    };
  }
}

export class WindowsExportAdapter implements ExportAdapter {
  getVersion(): string {
    return "1.0.0";
  }

  async export(
    model: ProjectModel,
    target: ExportTarget,
    options: ExportOptions
  ): Promise<AdapterResult<ExportBundle>> {
    const diagnostics: AdapterDiagnostic[] = [];

    if (target !== "desktop") {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("INVALID_TARGET", `WindowsExportAdapter only supports 'desktop' target, got '${target}'`)],
      };
    }

    try {
      const modelJson = JSON.stringify(model);
      const response = await fetchWithCredentials(buildApiUrl(projectApi.exportWindowsUrl("")), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: modelJson,
      });

      if (!response.ok) {
        let message = `Windows export failed with HTTP ${response.status}`;
        try {
          const errorData = await response.json();
          if (errorData?.error?.message) message = errorData.error.message;
        } catch {
          // ignore parse error
        }
        return {
          data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
          diagnostics: [createErrorDiagnostic("EXPORT_FAILED", message)],
        };
      }

      const zipBlob = await response.blob();
      const zipBytes = await zipBlob.arrayBuffer();

      const zipHeader = new Uint8Array(zipBytes.slice(0, 4));
      const isZip = zipHeader[0] === 0x50 && zipHeader[1] === 0x4B; // "PK"
      if (zipBytes.byteLength < 4 || !isZip) {
        return {
          data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
          diagnostics: [createErrorDiagnostic("INVALID_ARTIFACT", "Server returned invalid zip archive")],
        };
      }

      const fileName = `${model.screens[0]?.name ?? "export"}-windows.zip`.replace(/[^a-z0-9.-]/gi, "-");
      const files: Record<string, string | Uint8Array> = {
        [fileName]: new Uint8Array(zipBytes),
      };

      return {
        data: {
          files,
          entryPoint: fileName,
          manifest: this.createManifest(model, target),
        },
        diagnostics: [
          ...diagnostics,
          createInfoDiagnostic("EXPORT_COMPLETE", `Windows Electron project generated: ${fileName} (${zipBytes.byteLength} bytes)`),
          createInfoDiagnostic("BUILD_REQUIRED", "This is an Electron project zip. Run 'npm install && npm run dist' on a Windows machine with Node.js to build the .exe."),
        ],
      };
    } catch (err) {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("EXPORT_ERROR", `Windows export failed: ${String(err).slice(0, 200)}`)],
      };
    }
  }

  validateForExport(model: ProjectModel, target: ExportTarget): AdapterValidationResult {
    const diagnostics: AdapterDiagnostic[] = [];

    if (!model || model.screens.length === 0) {
      diagnostics.push(createErrorDiagnostic("NO_SCREENS", "The project has no screens to export."));
    }

    if (target !== "desktop") {
      diagnostics.push(createErrorDiagnostic("UNSUPPORTED_TARGET", `WindowsExportAdapter only supports 'desktop' target`));
    }

    return { valid: diagnostics.filter((d) => d.severity === "error").length === 0, diagnostics };
  }

  private createManifest(model: ProjectModel, target: ExportTarget): ExportBundle["manifest"] {
    return {
      version: "1.0.0",
      target,
      modelSchemaVersion: model.schemaVersion,
      modelRevision: model.revision,
      generatedAt: new Date().toISOString(),
      entryPoint: "main.js",
      dependencies: ["electron@31.0.0", "electron-builder@24.13.3"],
    };
  }
}

export class PreviewExportAdapter implements ExportAdapter {
  getVersion(): string {
    return "1.0.0";
  }

  async export(
    model: ProjectModel,
    target: ExportTarget,
    options: ExportOptions
  ): Promise<AdapterResult<ExportBundle>> {
    const diagnostics: AdapterDiagnostic[] = [];

    if (target !== "preview") {
      return {
        data: { files: {}, entryPoint: "", manifest: this.createManifest(model, target) },
        diagnostics: [createErrorDiagnostic("INVALID_TARGET", `PreviewExportAdapter only supports 'preview' target, got '${target}'`)],
      };
    }

    const webAdapter = new WebExportAdapter();
    const result = await webAdapter.export(model, "web", options);

    return {
      data: {
        ...result.data,
        manifest: this.createManifest(model, target),
      },
      diagnostics: [...result.diagnostics, createInfoDiagnostic("PREVIEW_EXPORT", "Preview export uses the same standalone runtime as web export.")],
    };
  }

  validateForExport(model: ProjectModel, target: ExportTarget): AdapterValidationResult {
    if (target !== "preview") {
      return { valid: false, diagnostics: [createErrorDiagnostic("UNSUPPORTED_TARGET", `PreviewExportAdapter only supports 'preview' target`)] };
    }
    const webAdapter = new WebExportAdapter();
    return webAdapter.validateForExport(model, "web");
  }

  private createManifest(model: ProjectModel, target: ExportTarget): ExportBundle["manifest"] {
    return {
      version: "1.0.0",
      target,
      modelSchemaVersion: model.schemaVersion,
      modelRevision: model.revision,
      generatedAt: new Date().toISOString(),
      entryPoint: "index.html",
      dependencies: [],
    };
  }
}

export function initializeExportAdapters(registry: { setExportAdapter: (target: ExportTarget, adapter: ExportAdapter) => void }): void {
  registry.setExportAdapter("web", new WebExportAdapter());
  registry.setExportAdapter("preview", new PreviewExportAdapter());
  registry.setExportAdapter("android", new AndroidExportAdapter());
  registry.setExportAdapter("desktop", new WindowsExportAdapter());
}