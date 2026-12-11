import Link from "next/link";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 text-base font-semibold text-ink">
      <span aria-hidden className="flag-tab block h-4 w-7" />
      Docwright
    </Link>
  );
}
