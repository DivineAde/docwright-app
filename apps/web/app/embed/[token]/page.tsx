import { Signer } from "@/components/signer";

export const metadata = { title: "Sign document", robots: { index: false } };

export default async function EmbedPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ theme?: string }> }) {
  const { theme } = await searchParams;
  return (
    <>
      {(theme === "light" || theme === "dark") && <style>{theme === "dark" ? ":root{--desk:#0e1424;--paper:#172036;--ink:#eef1f8;--ink-soft:#a7b0c7;--rule:#2b3653}" : ":root{--desk:#e9edf3;--paper:#fff;--ink:#14213d;--ink-soft:#55607a;--rule:#d3d9e4}"}</style>}
      <Signer token={(await params).token} />
    </>
  );
}
