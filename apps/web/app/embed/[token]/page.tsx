import { Signer } from "@/components/signer";

export const metadata = { title: "Sign document", robots: { index: false } };

export default async function EmbedPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ theme?: string }> }) {
  const { theme } = await searchParams;
  return (
    <>
      {(theme === "light" || theme === "dark") && <style>{theme === "dark" ? ":root{--canvas:#090c07;--surface:#11160e;--surface-2:#1a2116;--ink:#f1f4ec;--ink-soft:#9aa394;--line:#242d1f;--accent:#b8f23a;--accent-ink:#0d1400;--leaf:#b8f23a}" : ":root{--canvas:#f7f8f7;--surface:#fff;--surface-2:#f0f2f0;--ink:#0d100b;--ink-soft:#5d645b;--line:#e2e6e1;--accent:#b8f23a;--accent-ink:#0d1400;--leaf:#3b6a00}"}</style>}
      <Signer token={(await params).token} />
    </>
  );
}
