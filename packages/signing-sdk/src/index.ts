/**
 * Contract
 *
 * Your server calls POST /v1/embedded-sessions with your API key and passes the
 * returned session_token to the page. The page never sees an API key.
 *
 * The frame posts { source: "docwright", type, documentStatus? } to the origin
 * the session was created for. type is "ready" | "completed" | "declined" | "error".
 */
export interface Options {
  sessionToken: string;
  container: string | HTMLElement;
  /** Where the Docwright web app is hosted. */
  baseUrl?: string;
  theme?: "light" | "dark";
  height?: string;
  onReady?: () => void;
  onComplete?: (result: { status: "completed" | "declined" }) => void;
  onError?: (error: { message: string }) => void;
}

export interface Signing {
  mount(): void;
  destroy(): void;
}

export function create(options: Options): Signing {
  const base = new URL(options.baseUrl ?? "https://app.docwright.com");
  let frame: HTMLIFrameElement | undefined;

  const listen = (event: MessageEvent) => {
    // Only messages from our frame, on our origin, are acted on.
    if (event.origin !== base.origin || !frame || event.source !== frame.contentWindow) return;
    const data = event.data as { source?: string; type?: string; message?: string };
    if (data?.source !== "docwright") return;
    if (data.type === "ready") options.onReady?.();
    else if (data.type === "completed" || data.type === "declined") options.onComplete?.({ status: data.type });
    else if (data.type === "error") options.onError?.({ message: data.message ?? "Signing failed" });
  };

  return {
    mount() {
      if (frame) return;
      const el = typeof options.container === "string" ? document.querySelector<HTMLElement>(options.container) : options.container;
      if (!el) {
        options.onError?.({ message: "Signing container was not found" });
        return;
      }
      const url = new URL(`/embed/${encodeURIComponent(options.sessionToken)}`, base);
      if (options.theme) url.searchParams.set("theme", options.theme);
      frame = document.createElement("iframe");
      frame.src = url.toString();
      frame.title = "Sign document";
      frame.style.cssText = `width:100%;border:0;height:${options.height ?? "720px"}`;
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-downloads allow-popups");
      window.addEventListener("message", listen);
      el.appendChild(frame);
    },
    destroy() {
      window.removeEventListener("message", listen);
      frame?.remove();
      frame = undefined;
    },
  };
}

export const Docwright = { create };
