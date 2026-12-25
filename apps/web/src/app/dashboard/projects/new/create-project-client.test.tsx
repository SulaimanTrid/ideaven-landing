import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ApiError } from "@/types/auth";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: { current: "" },
  create: vi.fn(),
  listTemplates: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(mocks.search.current),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", () => ({
  projectApi: { create: mocks.create },
  templateApi: { list: mocks.listTemplates },
}));

import { CreateProjectClient } from "./create-project-client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function render() {
  act(() => {
    root.render(<CreateProjectClient />);
  });
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll("button")).find((button) =>
    button.textContent?.includes(text),
  ) as HTMLButtonElement | undefined;
}

async function click(element: HTMLElement | undefined) {
  if (!element) throw new Error("element not found");
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function typeName(value: string) {
  const input = container.querySelector("#project-name") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function gotoNameStep() {
  render();
  await click(buttonByText("Start App"));
  await click(buttonByText("Blank project"));
}

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
  mocks.search.current = "";
  mocks.push.mockReset();
  mocks.replace.mockReset();
  mocks.create.mockReset();
  mocks.listTemplates.mockReset();
  mocks.listTemplates.mockResolvedValue([]);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  // Keep expected error diagnostics out of the test output.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
  vi.restoreAllMocks();
});

describe("CreateProjectClient — 3D Coming Soon gate", () => {
  it("shows the Coming Soon badge and disables the 3D create button by default", () => {
    render();
    expect(container.textContent).toContain("Coming Soon");
    const button = buttonByText("Coming Soon");
    expect(button).toBeTruthy();
    expect(button!.disabled).toBe(true);
  });

  it("ignores pointer and keyboard activation of the disabled 3D button", async () => {
    render();
    const button = buttonByText("Coming Soon")!;
    expect(button.disabled).toBe(true);

    await click(button);
    act(() => {
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });

    // Still on step 1: the creation flow did not start.
    expect(container.textContent).toContain("Choose your creation environment");
    expect(container.textContent).not.toContain("How do you want to start?");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects the direct URL deep-link ?type=3d while 3D is disabled", () => {
    mocks.search.current = "type=3d";
    render();
    expect(container.textContent).toContain("Choose your creation environment");
    expect(container.textContent).not.toContain("How do you want to start?");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("enables the 3D card only with the explicit developer override", async () => {
    process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = "true";
    render();
    const button = buttonByText("Start 3D Game")!;
    expect(button).toBeTruthy();
    expect(button.disabled).toBe(false);

    await click(button);
    expect(container.textContent).toContain("How do you want to start?");
  });

  it("honors ?type=3d when the explicit developer override is on", () => {
    process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = "true";
    mocks.search.current = "type=3d";
    render();
    expect(container.textContent).toContain("How do you want to start?");
    expect(mocks.replace).toHaveBeenCalledWith("/dashboard/projects/new", { scroll: false });
  });
});

describe("CreateProjectClient — App creation", () => {
  it("disables Create for an empty name and rejects a whitespace-only submit", async () => {
    await gotoNameStep();
    expect(container.textContent).toContain("Name it.");
    const createButton = buttonByText("Create project") as HTMLButtonElement;
    expect(createButton.disabled).toBe(true);

    typeName("   ");
    expect(createButton.disabled).toBe(true);

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Enter a project name.");
  });

  it("creates the app project, prevents double submission, and redirects to the builder", async () => {
    await gotoNameStep();
    typeName("Habit Tracker");

    let resolveCreate: (value: any) => void = () => {};
    mocks.create.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create).toHaveBeenCalledWith({
      type: "app",
      name: "Habit Tracker",
      description: undefined,
      template: undefined,
    });

    await act(async () => {
      resolveCreate({ project: { id: "project-app-1" } });
      await Promise.resolve();
    });

    expect(mocks.push).toHaveBeenCalledTimes(1);
    expect(mocks.push).toHaveBeenCalledWith("/builder/project-app-1");
  });

  it("shows the API error message and machine code when creation fails", async () => {
    await gotoNameStep();
    typeName("Failing App");
    mocks.create.mockRejectedValue(
      new ApiError(
        "FEATURE_UNAVAILABLE",
        "The 3D Game Engine is coming soon and is not available for new projects yet.",
        403,
      ),
    );

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("coming soon");
    expect(container.textContent).toContain("(FEATURE_UNAVAILABLE)");
    expect(mocks.push).not.toHaveBeenCalled();
    // Failure releases the guard so the user can retry.
    const createButton = buttonByText("Create project") as HTMLButtonElement;
    expect(createButton.disabled).toBe(false);
  });
});

describe("CreateProjectClient — 2D Game creation", () => {
  it("creates a 2D game project and redirects to the builder", async () => {
    render();
    await click(buttonByText("Start 2D Game"));
    await click(buttonByText("Blank project"));
    typeName("Sky Jumper");

    mocks.create.mockResolvedValue({ project: { id: "project-game-1" } });
    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mocks.create).toHaveBeenCalledWith({
      type: "game",
      name: "Sky Jumper",
      description: undefined,
      template: undefined,
    });
    expect(mocks.push).toHaveBeenCalledWith("/builder/project-game-1");
  });
});
