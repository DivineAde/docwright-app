import type { ReactNode } from "react";
import { Shell } from "@/components/shell";

export const metadata = { title: "Workspace" };
export default function AppLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
