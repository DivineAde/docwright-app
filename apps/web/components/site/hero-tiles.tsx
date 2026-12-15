import { BadgeCheck, Fingerprint, PenLine, ScrollText, Send, type LucideIcon } from "lucide-react";

type Tile = { k: number; ks: number; y: string; color: string; shade: string; icon: LucideIcon; label: string; far?: boolean; delay: string };

// Decorative: the five things Docwright does to a document, standing on floating isometric tiles.
const tiles: Tile[] = [
  { k: 0, ks: 0, y: "0%", color: "#ff3d8b", shade: "#c42a6b", icon: Send, label: "Send", far: true, delay: "0s" },
  { k: 1, ks: 0, y: "26%", color: "#ffc933", shade: "#d49f14", icon: ScrollText, label: "Audit", delay: "-1.2s" },
  { k: 2, ks: 1, y: "52%", color: "#ff3d8b", shade: "#c42a6b", icon: PenLine, label: "Sign", delay: "-2.4s" },
  { k: 3, ks: 2, y: "26%", color: "#2f6bff", shade: "#1f4bc2", icon: BadgeCheck, label: "Verify", delay: "-3.6s" },
  { k: 4, ks: 0, y: "0%", color: "#ffc933", shade: "#d49f14", icon: Fingerprint, label: "Seal", far: true, delay: "-4.8s" },
];

export function HeroTiles() {
  return (
    <div aria-hidden className="pointer-events-none relative h-[11.5rem] w-full [--tw:9.5rem] sm:h-[16rem] sm:[--tw:13rem] lg:h-[19.5rem] lg:[--tw:16rem] [@media(min-width:1024px)_and_(max-height:820px)]:h-[15rem] [@media(min-width:1024px)_and_(max-height:820px)]:[--tw:12.5rem]">
      {tiles.map((t) => (
        <div key={t.label} className={`iso-float absolute left-[var(--xs)] md:left-[var(--xm)] ${t.far ? "hidden md:block" : ""}`} style={{ ["--xs" as string]: `calc((100% - var(--tw)) * ${t.ks} / 2)`, ["--xm" as string]: `calc((100% - var(--tw)) * ${t.k} / 4)`, top: t.y, width: "var(--tw)", height: "calc(var(--tw) * 0.58)", animationDelay: t.delay }}>
          <div className="iso-plane absolute left-1/2 top-1/2 rounded-[22%]" style={{ width: "calc(var(--tw) / 1.414)", height: "calc(var(--tw) / 1.414)", marginLeft: "calc(var(--tw) / -2.828)", marginTop: "calc(var(--tw) / -2.828)" }} />
          {/* The badge lies on the same plane as the tile: same rotation, stacked layers give it thickness. */}
          <div className="absolute left-1/2 top-1/2" style={{ width: "calc(var(--tw) * 0.36)", height: "calc(var(--tw) * 0.36)", marginLeft: "calc(var(--tw) * -0.18)", marginTop: "calc(var(--tw) * -0.18)", transform: "rotateX(58deg) rotateZ(45deg)", transformStyle: "preserve-3d" }}>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="absolute inset-0 rounded-[26%]" style={{ background: t.shade, transform: `translateZ(${i * 1.6}px)` }} />
            ))}
            <span className="absolute inset-0 flex items-center justify-center rounded-[26%] text-white" style={{ background: `linear-gradient(135deg, ${t.color}, ${t.color} 55%, ${t.shade}55)`, transform: "translateZ(12px)", boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.35)" }}>
              <t.icon className="size-[58%]" strokeWidth={2.4} />
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
