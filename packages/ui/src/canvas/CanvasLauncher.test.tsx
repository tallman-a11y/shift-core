// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LayoutGrid } from "lucide-react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { CanvasLauncher } from "./CanvasLauncher";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const groups = [{ label: "Work", accent: "blue" as const, items: [{ href: "/pipeline", label: "Pipeline", icon: LayoutGrid, desc: "Deals" }] }];

function mountInGlassBar() {
  // The trap: a backdrop-filter app bar is the containing block for fixed
  // descendants in WebKit, so the overlay must not render inside it.
  host = document.createElement("header");
  host.style.backdropFilter = "blur(12px)";
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<CanvasLauncher groups={groups} />));
}

describe("CanvasLauncher", () => {
  it("portals its fixed overlay to <body>, outside the bar that holds the trigger", () => {
    mountInGlassBar();
    expect(host!.querySelector("button[aria-label='Open menu']")).not.toBeNull();
    act(() => { window.dispatchEvent(new Event("shift:open-launcher")); });
    const overlay = document.querySelector(".fixed.inset-0") as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(host!.contains(overlay)).toBe(false);
    expect(overlay!.parentElement).toBe(document.body);
    expect(overlay!.textContent).toContain("Pipeline");
  });

  it("locks the page scroll while open and restores it on close", () => {
    document.documentElement.style.overflow = "";
    mountInGlassBar();
    act(() => { window.dispatchEvent(new Event("shift:open-launcher")); });
    expect(document.documentElement.style.overflow).toBe("hidden");
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("uses a 16px search field (no iOS focus zoom) and 44px close and trigger targets", () => {
    mountInGlassBar();
    const trigger = host!.querySelector("button[aria-label='Open menu']") as HTMLElement;
    expect(trigger.style.minHeight).toBe("44px");
    act(() => { window.dispatchEvent(new Event("shift:open-launcher")); });
    const input = document.querySelector("input[placeholder='Search resources…']") as HTMLInputElement;
    expect(input.style.fontSize).toBe("16px");
    const close = document.querySelector("button[aria-label='Close']") as HTMLElement;
    expect(close.style.width).toBe("44px");
    expect(close.style.height).toBe("44px");
  });
});
