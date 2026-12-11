"use client";
// The landing page's one memorable thing: a sheet you can actually sign.
import { sha256Hex } from "@/lib/api";
import { useRef, useState, type PointerEvent } from "react";

export function HeroSheet() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hash, setHash] = useState("");
  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 600, ((e.clientY - r.top) / r.height) * 140] as const;
  };
  async function seal() {
    drawing.current = false;
    setHash(await sha256Hex(new TextEncoder().encode(canvas.current!.toDataURL()).buffer as ArrayBuffer));
  }
  return (
    <div className="sheet relative mx-auto w-full max-w-lg rotate-1 p-7 sm:p-9">
      <p className="font-display text-2xl">Consulting agreement</p>
      <div aria-hidden className="mt-5 space-y-2.5">
        {[100, 94, 97, 62, 0, 99, 90, 96, 41].map((w, i) => <div key={i} className="h-1.5 rounded bg-[#d9dee8]" style={{ width: `${w}%` }} />)}
      </div>
      <div className="relative mt-8">
        <canvas ref={canvas} width={600} height={140} aria-label="Try it: draw a signature on this line" className="w-full cursor-crosshair touch-none border-b-2 border-[#14213d]"
          onPointerDown={(e) => {
            drawing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            const g = e.currentTarget.getContext("2d")!;
            g.lineWidth = 3; g.lineCap = "round"; g.strokeStyle = "#1f3fd1";
            g.beginPath(); g.moveTo(...at(e));
          }}
          onPointerMove={(e) => { if (drawing.current) { const g = e.currentTarget.getContext("2d")!; g.lineTo(...at(e)); g.stroke(); } }}
          onPointerUp={seal} />
        <span aria-hidden className="flag-tab pointer-events-none absolute -left-9 bottom-2 py-1.5 pl-3 text-sm font-semibold sm:-left-14">Sign here</span>
      </div>
      <div className="mt-2 flex min-h-10 items-start justify-between gap-3 text-xs text-[#55607a]">
        {hash ? <p aria-live="polite">Fingerprint of your stroke:<br /><span className="break-all font-mono">{hash}</span></p> : <p>Draw on the line. Nothing leaves your browser.</p>}
        {hash && <button type="button" className="shrink-0 underline" onClick={() => { canvas.current!.getContext("2d")!.clearRect(0, 0, 600, 140); setHash(""); }}>Clear</button>}
      </div>
    </div>
  );
}
