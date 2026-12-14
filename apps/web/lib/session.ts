"use client";
import { ApiError } from "@docwright/api-client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/api";

// Shares the ["me"] cache with the app shell. `undefined` while loading, then true or false.
export function useSignedIn(): boolean | undefined {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ id: string }>("GET", "/users/me"), retry: false, staleTime: 30_000 });
  if (me.data) return true;
  if (me.error instanceof ApiError && me.error.status === 401) return false;
  return me.isPending ? undefined : false;
}

// Signed-in people have no reason to see the sign-in pages: send them on to the app.
export function SignedInRedirect() {
  const router = useRouter();
  const signedIn = useSignedIn();
  useEffect(() => {
    if (signedIn) {
      const next = new URLSearchParams(location.search).get("next");
      router.replace(next && /^\/(?![/\\])/.test(next) ? next : "/app");
    }
  }, [signedIn, router]);
  return null;
}
