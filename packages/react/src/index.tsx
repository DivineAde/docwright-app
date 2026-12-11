"use client";
import { create, type Options } from "@docwright/signing-sdk";
import { useEffect, useRef } from "react";

export type DocwrightSigningProps = Omit<Options, "container">;

export function DocwrightSigning(props: DocwrightSigningProps) {
  const el = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const s = create({
      ...latest.current,
      container: el.current!,
      onReady: () => latest.current.onReady?.(),
      onComplete: (r) => latest.current.onComplete?.(r),
      onError: (e) => latest.current.onError?.(e),
    });
    s.mount();
    return () => s.destroy();
  }, [props.sessionToken, props.baseUrl, props.theme]);
  return <div ref={el} />;
}
