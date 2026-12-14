"use client";
// Draw, type or upload. All three produce the same thing: a transparent PNG in
// dark ink. The picture is appearance only; the evidence is recorded server-side.
import { Button, cx, inputClass } from "@docwright/ui";
import { useEffect, useRef, useState, type PointerEvent } from "react";

export interface Mark { png: string; method: "drawn" | "typed" | "uploaded" }

const INK = "#0f1a4a";
const W = 600;
const H = 180;

export async function renderTyped(text: string): Promise<string> {
  await document.fonts.load("600 96px Caveat");
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  let size = 96;
  do g.font = `600 ${size}px Caveat, cursive`;
  while (g.measureText(text).width > W - 30 && (size -= 4) > 24);
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, W / 2, H / 2);
  return c.toDataURL("image/png");
}

export function SignaturePad({ label, defaultText, onChange }: { label: string; defaultText: string; onChange: (m: Mark | null) => void }) {
  const [tab, setTab] = useState<Mark["method"]>("drawn");
  const [text, setText] = useState(defaultText);
  const [note, setNote] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] as const;
  };
  const clear = () => {
    canvas.current?.getContext("2d")?.clearRect(0, 0, W, H);
    onChange(null);
  };

  useEffect(() => {
    if (tab !== "typed") return;
    if (!text.trim()) return onChange(null);
    let live = true;
    renderTyped(text.trim()).then((png) => live && onChange({ png, method: "typed" }));
    return () => { live = false; };
  }, [tab, text]); // eslint-disable-line react-hooks/exhaustive-deps

  function upload(file?: File) {
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas");
      const scale = Math.min(1, W / img.width, H / img.height);
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      setNote(file.name);
      onChange({ png: c.toDataURL("image/png"), method: "uploaded" });
    };
    img.onerror = () => setNote("That file is not an image we can read.");
    img.src = url;
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex gap-1" role="group" aria-label={`How to add your ${label.toLowerCase()}`}>
        {(["drawn", "typed", "uploaded"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setNote(""); onChange(null); }}
            className={cx("rounded-full px-4 py-1.5 text-sm font-medium transition-colors", tab === t ? "bg-ink text-canvas" : "text-ink-soft hover:bg-surface-2")}>
            {{ drawn: "Draw", typed: "Type", uploaded: "Upload" }[t]}
          </button>
        ))}
      </div>
      {tab === "drawn" && (
        <>
          <canvas ref={canvas} width={W} height={H} aria-label={`Draw your ${label.toLowerCase()} here. You can also use Type.`} className="sheet w-full touch-none rounded-2xl border border-line"
            onPointerDown={(e) => {
              drawing.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              const g = e.currentTarget.getContext("2d")!;
              g.lineWidth = 3.5; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = INK;
              const [x, y] = point(e);
              g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.1, y); g.stroke();
            }}
            onPointerMove={(e) => {
              if (!drawing.current) return;
              const g = e.currentTarget.getContext("2d")!;
              g.lineTo(...point(e)); g.stroke();
            }}
            onPointerUp={(e) => { drawing.current = false; onChange({ png: e.currentTarget.toDataURL("image/png"), method: "drawn" }); }} />
          <Button variant="ghost" onClick={clear}>Clear</Button>
        </>
      )}
      {tab === "typed" && (
        <>
          <input aria-label={`Type your ${label.toLowerCase()}`} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="sheet flex h-24 items-center justify-center overflow-hidden rounded-md font-script text-5xl">{text}</div>
        </>
      )}
      {tab === "uploaded" && (
        <>
          <input type="file" accept="image/png,image/jpeg" aria-label={`Upload an image of your ${label.toLowerCase()}`} className="text-sm" onChange={(e) => upload(e.target.files?.[0])} />
          {note && <p className="text-xs text-ink-soft">{note}</p>}
        </>
      )}
    </fieldset>
  );
}
