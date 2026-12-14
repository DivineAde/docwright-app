"use client";
// The landing page's one memorable thing: a sheet that signs itself, then lets you sign it.
// The fingerprint is a real SHA-256 of your own strokes, computed in this tab.
import { sha256Hex } from "@/lib/api";
import { Button } from "@docwright/ui";
import { BadgeCheck, Eraser } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";

const DEMO = "M12 92c22-58 40-78 54-66 14 13-18 62 2 64 22 2 28-40 48-40 14 0 3 30 20 30 10 0 18-10 28-20 8 12 16 20 34 12 14-6 18-22 38-30";

export function HeroSheet() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hash, setHash] = useState("");
  const [own, setOwn] = useState(false);
  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 600, ((e.clientY - r.top) / r.height) * 160] as const;
  };
  async function seal() {
    if (!drawing.current) return;
    drawing.current = false;
    setHash(await sha256Hex(new TextEncoder().encode(canvas.current!.toDataURL()).buffer as ArrayBuffer));
  }
  function clear() {
    canvas.current!.getContext("2d")!.clearRect(0, 0, 600, 160);
    setHash(""); setOwn(false);
  }
  return (
    <figure className="relative mx-auto w-full max-w-[34rem]">
      <div className="sheet relative rounded-[22px] p-6 sm:p-8">
        <div className="flex items-start justify-between">
          <div>
            <p className="display text-2xl font-semibold">Consulting agreement</p>
            <p className="mt-1 text-xs text-[#5d645b]">Between Northwind Ltd and Ada Okafor</p>
          </div>
          <span className="rounded-full bg-[#eefbd0] px-3 py-1 text-xs font-medium text-[#3b6a00]">{hash ? "Signed" : "Waiting for signature"}</span>
        </div>
        <div aria-hidden className="mt-7 space-y-3">
          {[100, 94, 97, 62, 0, 90, 41].map((w, i) => <div key={i} className={w ? "h-1.5 rounded-full bg-[#e6e9e5]" : "h-3"} style={{ width: `${w}%` }} />)}
        </div>
        <div className="relative mt-8">
          <p className="mb-1 text-xs font-medium text-[#5d645b]">Ada Okafor, Consultant</p>
          <div className="relative h-[8.5rem] rounded-xl bg-[#f4f6f3] ring-1 ring-[#e2e6e1]">
            {!own && (
              <svg aria-hidden viewBox="0 0 300 120" className="pointer-events-none absolute inset-0 size-full p-3">
                <path d={DEMO} pathLength={1} fill="none" stroke="#1d3fd8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1" style={{ strokeDashoffset: 1, animationDelay: "0.9s" }} className="animate-draw" />
              </svg>
            )}
            <canvas ref={canvas} width={600} height={160} aria-label="Sign here with your mouse, finger or pen" className="absolute inset-0 size-full cursor-crosshair touch-none rounded-xl"
              onPointerDown={(e) => {
                if (!own) { setOwn(true); }
                drawing.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                const g = e.currentTarget.getContext("2d")!;
                g.lineWidth = 4; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#1d3fd8";
                g.beginPath(); g.moveTo(...at(e));
              }}
              onPointerMove={(e) => { if (drawing.current) { const g = e.currentTarget.getContext("2d")!; g.lineTo(...at(e)); g.stroke(); } }}
              onPointerUp={seal} onPointerCancel={seal} />
            <span aria-hidden className="pointer-events-none absolute inset-x-5 bottom-6 border-b border-dashed border-[#9aa394]" />
          </div>
        </div>
        <div className="mt-4 flex min-h-12 items-start justify-between gap-3 text-xs text-[#5d645b]" aria-live="polite">
          {hash ? (
            <p><span className="font-medium text-[#0d100b]">Fingerprint of your signature, made in your browser:</span><br /><span className="break-all font-mono text-[11px]">{hash}</span></p>
          ) : (
            <p>Try it. Draw over the line. Your strokes never leave this page.</p>
          )}
          {own && <Button size="sm" variant="quiet" onClick={clear} className="shrink-0 !bg-white !text-[#0d100b]"><Eraser /> Clear</Button>}
        </div>
        {hash && (
          <span aria-hidden className="animate-stamp absolute -right-3 -top-4 flex items-center gap-1.5 rounded-full border-2 border-[#14733f] bg-[#dcf3e3] px-3.5 py-1.5 text-sm font-semibold text-[#14733f] shadow-lg">
            <BadgeCheck className="size-4" /> Sealed
          </span>
        )}
      </div>
    </figure>
  );
}
