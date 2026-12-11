import { Signer } from "@/components/signer";

export const metadata = { title: "Sign document", robots: { index: false } };

export default async function SignPage({ params }: { params: Promise<{ token: string }> }) {
  return <Signer token={(await params).token} />;
}
