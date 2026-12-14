// Illustrative sample charts for the landing page. They show how the product's own dashboards
// look; the numbers are examples, and each card says so.
const SEG = [
  { label: "Signed", v: 62, c: "#b8f23a" },
  { label: "Waiting", v: 26, c: "#0d100b" },
  { label: "Draft", v: 12, c: "#b9b6f2" },
];

export function Donut({ size = 150, center, sub }: { size?: number; center: string; sub: string }) {
  const r = 52, C = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg role="img" aria-label="Documents by status: 62% signed, 26% waiting, 12% draft" viewBox="0 0 140 140" width={size} height={size}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
      {SEG.map((s) => {
        const len = (s.v / 100) * C - 4;
        const el = <circle key={s.label} cx="70" cy="70" r={r} fill="none" stroke={s.c} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />;
        off += (s.v / 100) * C;
        return el;
      })}
      <text x="70" y="68" textAnchor="middle" className="fill-ink text-[22px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{center}</text>
      <text x="70" y="86" textAnchor="middle" className="fill-ink-soft text-[10px]">{sub}</text>
    </svg>
  );
}

export function StatusCard() {
  return (
    <div className="rounded-3xl bg-surface p-5 shadow-lift">
      <p className="display text-[15px] font-semibold">Documents by status</p>
      <div className="mt-3 flex flex-wrap gap-1.5">{["This week", "Last week", "All time"].map((t, i) => <span key={t} className={`rounded-full border px-2.5 py-0.5 text-[11px] ${i === 0 ? "border-ink bg-ink text-canvas" : "border-line text-ink-soft"}`}>{t}</span>)}</div>
      <div className="mt-4 flex items-center gap-4">
        <Donut center="100%" sub="of 160 sent" />
        <ul className="space-y-1.5 text-[11px] text-ink-soft">{SEG.map((s) => <li key={s.label} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: s.c }} />{s.label} {s.v}%</li>)}</ul>
      </div>
      <p className="mt-3 text-[11px] text-ink-soft">Sample data</p>
    </div>
  );
}

const DAYS: [string, number][] = [["Mon", 9], ["Tue", 13], ["Wed", 22], ["Thu", 17], ["Fri", 42], ["Sat", 12], ["Sun", 25]];
export function ActivityCard() {
  const max = 42;
  return (
    <div className="rounded-3xl bg-surface p-5 shadow-lift">
      <div className="flex items-center justify-between"><p className="display text-[15px] font-semibold">Signatures</p><span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] text-ink-soft">Last 7 days</span></div>
      <p className="display mt-3 text-4xl font-semibold">151 <span className="text-sm font-normal text-ink-soft">signed</span></p>
      <div role="img" aria-label="Signatures per day, busiest on Friday with 42" className="mt-8 flex h-36 items-end gap-2">
        {DAYS.map(([d, v]) => (
          <div key={d} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <div className="relative w-full rounded-lg" style={{ height: `calc((100% - 1.1rem) * ${v / max})`, background: d === "Fri" ? "#b8f23a" : "#b9b6f2" }}>
              {d === "Fri" && <span className="absolute -top-6 left-1/2 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[10px] text-canvas">42 signed</span>}
            </div>
            <span className="text-[10px] text-ink-soft">{d}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-ink-soft">Sample data</p>
    </div>
  );
}

export function RingCard() {
  const rows: [string, string, string][] = [["Waiting", "12", "#0d100b"], ["Signed", "148", "#b8f23a"], ["Total", "160", "#b9b6f2"]];
  return (
    <div className="rounded-3xl bg-surface p-6 shadow-lift sm:p-8">
      <div className="flex items-center justify-between"><p className="display text-lg font-semibold">Your documents</p><span className="text-sm text-ink-soft">Example workspace</span></div>
      <div className="mt-6 flex flex-wrap items-center gap-8">
        <Donut size={190} center="160" sub="documents" />
        <dl className="min-w-40 flex-1 space-y-4">
          {rows.map(([l, v, c]) => <div key={l} className="flex items-center justify-between gap-4"><dt className="flex items-center gap-2 text-ink-soft"><i className="size-2.5 rounded-full" style={{ background: c }} />{l}</dt><dd className="display text-xl font-semibold tabular-nums">{v}</dd></div>)}
        </dl>
      </div>
    </div>
  );
}
