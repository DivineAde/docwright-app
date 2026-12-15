"use client";
// PDF.js viewer. Overlays are positioned in percentages of the page box, which
// is exactly the normalised coordinate system the server stamps with.
import { Alert, Button, inputClass, Loading } from "@docwright/ui";
import { Maximize, Minus, Plus, RotateCw, PanelLeft } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

async function open(url: string) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  return pdfjs.getDocument({ url, standardFontDataUrl: "/pdfjs/standard_fonts/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise;
}

function PageCanvas({ pdf, number, width, rotation }: { pdf: PDFDocumentProxy; number: number; width: number; rotation: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [ratio, setRatio] = useState(1.414);
  useEffect(() => {
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setVisible(true), { rootMargin: "600px" });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    let task: RenderTask | undefined;
    let cancelled = false;
    (async () => {
      const page = await pdf.getPage(number);
      const rot = (page.rotate + rotation) % 360;
      const base = page.getViewport({ scale: 1, rotation: rot });
      if (cancelled) return;
      setRatio(base.height / base.width);
      if (!visible || width <= 0) return;
      const canvas = ref.current!;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (width / base.width) * dpr, rotation: rot });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = page.render({ canvas, viewport });
      await task.promise.catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, number, width, rotation, visible]);
  return <canvas ref={ref} aria-label={`Page ${number}`} role="img" style={{ width, height: width * ratio, display: "block" }} />;
}

export function PdfView({ url, overlay, toolbarExtra, fill }: { url: string; overlay?: (page: number) => ReactNode; toolbarExtra?: ReactNode; fill?: boolean }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState<number | "page">(1);
  const [rotation, setRotation] = useState(0);
  const [thumbs, setThumbs] = useState(false);
  const [current, setCurrent] = useState(1);
  const [available, setAvailable] = useState({ w: 0, h: 800 });
  const [query, setQuery] = useState("");
  const [found, setFound] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pages = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let live = true;
    let doc: PDFDocumentProxy | undefined;
    setFailed(false);
    open(url).then((d) => { doc = d; if (live) setPdf(d); }).catch(() => live && setFailed(true));
    return () => { live = false; doc?.destroy(); };
  }, [url, attempt]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvailable({ w: el.clientWidth - 32, h: el.clientHeight - 32 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pdf]);

  const width = zoom === "page" ? Math.min(available.w, available.h / 1.414) : Math.min(available.w, 900) * zoom;
  const go = useCallback((n: number) => {
    if (!pdf) return;
    const page = Math.min(Math.max(1, n), pdf.numPages);
    pages.current[page - 1]?.scrollIntoView({ block: "start" });
    setCurrent(page);
  }, [pdf]);

  async function search() {
    if (!pdf || !query.trim()) return;
    const needle = query.toLowerCase();
    for (let i = 1; i <= pdf.numPages; i++) {
      const n = ((current - 1 + i) % pdf.numPages) + 1;
      const content = await (await pdf.getPage(n)).getTextContent();
      const text = content.items.map((it) => ("str" in it ? it.str : "")).join(" ").toLowerCase();
      if (text.includes(needle)) {
        go(n);
        return setFound(`Found on page ${n}`);
      }
    }
    setFound("Not found");
  }

  if (failed) return <Alert onRetry={() => setAttempt(attempt + 1)}>The document could not be displayed. The secure link may have expired.</Alert>;
  if (!pdf) return <Loading label="Opening document" />;

  return (
    <div ref={root} className={`flex flex-col overflow-hidden rounded-3xl border border-line bg-canvas ${fill ? "h-[75dvh] lg:h-full lg:min-h-0 lg:flex-1" : "h-[80dvh]"}`}>
      <div role="toolbar" aria-label="Document view" className="flex flex-wrap items-center gap-1 border-b border-line bg-surface px-2 py-1.5 text-sm">
        <Button variant="ghost" size="icon" aria-label="Thumbnails" aria-pressed={thumbs} onClick={() => setThumbs(!thumbs)}><PanelLeft size={16} /></Button>
        <label className="flex items-center gap-1 text-ink-soft">
          Page
          <input type="number" min={1} max={pdf.numPages} value={current} onChange={(e) => go(Number(e.target.value))} className="h-8 w-14 rounded-lg border border-line bg-surface px-2 text-ink" />
          of {pdf.numPages}
        </label>
        <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.4, (z === "page" ? 1 : z) - 0.2))}><Minus size={16} /></Button>
        <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, (z === "page" ? 1 : z) + 0.2))}><Plus size={16} /></Button>
        <Button variant="ghost" size="sm" className="max-sm:!hidden" onClick={() => setZoom(1)}>Fit width</Button>
        <Button variant="ghost" size="sm" className="max-sm:!hidden" onClick={() => setZoom("page")}>Fit page</Button>
        {!overlay && <Button variant="ghost" size="icon" aria-label="Rotate view" onClick={() => setRotation((r) => (r + 90) % 360)}><RotateCw size={16} /></Button>}
        <Button variant="ghost" size="icon" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())}><Maximize size={16} /></Button>
        <form className="flex items-center gap-1 max-sm:hidden" onSubmit={(e) => { e.preventDefault(); search(); }}>
          <input aria-label="Search in document" placeholder="Search" className={`${inputClass} !h-8 !w-32 !rounded-full !px-3`} value={query} onChange={(e) => { setQuery(e.target.value); setFound(""); }} />
          <span aria-live="polite" className="text-xs text-ink-soft">{found}</span>
        </form>
        <div className="ml-auto">{toolbarExtra}</div>
      </div>
      <div className="flex min-h-0 flex-1">
        {thumbs && (
          <div className="w-28 shrink-0 space-y-3 overflow-y-auto border-r border-line p-3">
            {Array.from({ length: pdf.numPages }, (_, i) => (
              <button key={i} type="button" onClick={() => go(i + 1)} aria-label={`Go to page ${i + 1}`} className={`sheet block ${current === i + 1 ? "outline outline-2 outline-primary" : ""}`}>
                <PageCanvas pdf={pdf} number={i + 1} width={80} rotation={rotation} />
              </button>
            ))}
          </div>
        )}
        <div ref={scroller} className="min-w-0 flex-1 overflow-auto p-4" onScroll={(e) => {
          const mid = e.currentTarget.getBoundingClientRect().top + e.currentTarget.clientHeight / 2;
          const i = pages.current.findIndex((p) => p && p.getBoundingClientRect().bottom > mid);
          if (i >= 0) setCurrent(i + 1);
        }}>
          {Array.from({ length: pdf.numPages }, (_, i) => (
            <div key={i} ref={(el) => { pages.current[i] = el; }} className="sheet relative mx-auto mb-4 w-fit">
              <PageCanvas pdf={pdf} number={i + 1} width={width} rotation={rotation} />
              {overlay?.(i + 1)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
