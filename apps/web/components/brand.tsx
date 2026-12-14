import Link from "next/link";

export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={className}>
      <rect width="32" height="32" rx="9" fill="#0d100b" />
      <path d="M7 20.5c3.2-7.5 5.2-9.5 6.4-8.6 1.5 1.1-2.2 8.6.2 8.8 2.2.2 3.2-5 5.4-5 1.6 0 .4 3.6 2.3 3.6 1.1 0 1.8-1 2.7-2.2" fill="none" stroke="#b8f23a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24.6" cy="9" r="2" fill="#b8f23a" />
    </svg>
  );
}

export function Brand({ href = "/", light }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2.5 display text-[20px] font-semibold ${light ? "text-white" : "text-ink"}`}>
      <Mark />
      Docwright
    </Link>
  );
}
