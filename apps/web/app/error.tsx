"use client";
import { Alert } from "@docwright/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="mx-auto max-w-lg p-8"><Alert onRetry={reset}>This page failed to load.</Alert></main>;
}
