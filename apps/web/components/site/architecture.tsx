import { h2, panel } from "./chrome";

const Node = ({ x, y, w = 132, label, sub, dark }: { x: number; y: number; w?: number; label: string; sub: string; dark?: boolean }) => (
  <g>
    <rect x={x} y={y} width={w} height="56" rx="16" className={dark ? "fill-ink" : "fill-surface stroke-line"} />
    <text x={x + w / 2} y={y + 24} textAnchor="middle" className={`text-[13px] font-semibold ${dark ? "fill-canvas" : "fill-ink"}`}>{label}</text>
    <text x={x + w / 2} y={y + 42} textAnchor="middle" className={`text-[10px] ${dark ? "fill-canvas/65" : "fill-ink-soft"}`}>{sub}</text>
  </g>
);

export function Architecture() {
  return (
    <div className={`${panel} reveal mx-auto max-w-6xl p-8 sm:p-12`}>
      <h2 className={h2}>How It Fits Together</h2>
      <p className="mt-4 max-w-xl leading-relaxed text-ink-soft">A Go API on PostgreSQL, a Next.js app, and a job queue for the slow work like sending email and sealing PDFs. Files live in private object storage.</p>
      <svg viewBox="0 0 760 300" role="img" aria-label="Diagram: browser to Next.js web app to Go API, which uses PostgreSQL, Redis and Backblaze B2; a worker reads jobs from PostgreSQL and sends email" className="mt-10 h-auto w-full">
            <g className="stroke-ink-soft/45" strokeWidth="1.5" fill="none" strokeDasharray="4 5">
              <path d="M132 58h50" /><path d="M314 58h50" />
              <path d="M496 58c40 0 40-30 80-30h4" /><path d="M496 58h84" /><path d="M496 58c40 0 40 30 80 30h4" />
              <path d="M430 86v78" /><path d="M430 220v20" /><path d="M496 190h84" />
            </g>
            <Node x={0} y={30} w={132} label="Browser" sub="signers and owners" />
            <Node x={182} y={30} w={132} label="Next.js app" sub="pages and /v1 proxy" />
            <Node x={364} y={30} w={132} label="Go API" sub="rules and records" dark />
            <Node x={580} y={0} w={170} label="PostgreSQL" sub="documents, audit chain" />
            <Node x={580} y={60} w={170} label="Redis" sub="rate limits" />
            <Node x={364} y={164} w={132} label="Worker" sub="email, sealing, sweeps" dark />
            <Node x={580} y={162} w={170} label="Backblaze B2" sub="private PDF storage" />
            <Node x={364} y={240} w={132} label="Email" sub="SMTP provider" />
          </svg>
    </div>
  );
}
