"use client";
import { Button } from "@docwright/ui";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, readTheme, systemDark } from "@/lib/theme";

// Flips between light and dark. Until the visitor picks, the site follows their system.
export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => { const t = readTheme(); setDark(t === "system" ? systemDark() : t === "dark"); }, []);
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <Button variant="ghost" size="icon" aria-label={dark === null ? "Toggle theme" : label} title={dark === null ? undefined : label}
      onClick={() => { const next = !dark; applyTheme(next ? "dark" : "light"); setDark(next); }}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
