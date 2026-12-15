"use client";
import { useRef, type ReactNode } from "react";

// Pointer-following glow. One rAF-throttled custom-property write; the paint is pure CSS (.spot).
export function Spot({ children, className = "", as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "article" | "li" }) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);
  return (
    <Tag
      ref={ref as never}
      className={`spot ${className}`}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const { clientX, clientY } = e;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
          const el = ref.current; if (!el) return;
          const r = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${clientX - r.left}px`);
          el.style.setProperty("--my", `${clientY - r.top}px`);
        });
      }}
    >{children}</Tag>
  );
}
