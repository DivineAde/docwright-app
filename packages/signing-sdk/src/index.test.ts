// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { create } from "./index";

const message = (origin: string, source: Window | null, type: string) =>
  window.dispatchEvent(new MessageEvent("message", { origin, source, data: { source: "docwright", type } }));

describe("signing sdk", () => {
  it("mounts a frame and only trusts messages from it", () => {
    document.body.innerHTML = '<div id="s"></div>';
    const onComplete = vi.fn();
    const s = create({ sessionToken: "a/b", container: "#s", baseUrl: "https://sign.example", onComplete });
    s.mount();
    const frame = document.querySelector("iframe")!;
    expect(frame.src).toBe("https://sign.example/embed/a%2Fb");
    message("https://evil.example", frame.contentWindow, "completed");
    message("https://sign.example", window, "completed");
    expect(onComplete).not.toHaveBeenCalled();
    message("https://sign.example", frame.contentWindow, "completed");
    expect(onComplete).toHaveBeenCalledWith({ status: "completed" });
    s.destroy();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("reports a missing container", () => {
    const onError = vi.fn();
    create({ sessionToken: "t", container: "#none", onError }).mount();
    expect(onError).toHaveBeenCalled();
  });
});
