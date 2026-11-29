// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/pipeline",
}));

import { CanvasTransition } from "./CanvasTransition";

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
  sessionStorage.clear();
});

function mount() {
  host = document.createElement("main");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <CanvasTransition labels={{ pipeline: "Pipeline" }}>
        <p>view</p>
      </CanvasTransition>,
    ),
  );
}

describe("CanvasTransition", () => {
  it("portals the assembling pill to <body>, outside the filter-animated view wrapper", () => {
    mount();
    const pill = [...document.body.querySelectorAll("span")].find((s) => s.textContent?.includes("is assembling"));
    expect(pill, "first visit shows the assembling pill").toBeTruthy();
    // The view (and its filter animation) lives in host; the pill must not.
    expect(host!.contains(pill!)).toBe(false);
    expect(host!.textContent).toContain("view");
    expect(pill!.textContent).toBe("Shift is assembling Pipeline…");
  });

  it("offsets the pill and sweep below the iOS safe area", () => {
    mount();
    const pill = [...document.body.querySelectorAll("span")].find((s) => s.textContent?.includes("is assembling"))!;
    const pillBox = pill.parentElement as HTMLElement;
    expect(pillBox.style.top).toContain("safe-area-inset-top");
  });
});
