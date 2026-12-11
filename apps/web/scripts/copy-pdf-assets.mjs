// PDF.js loads its worker and standard fonts at runtime; serve them ourselves.
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const root = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
mkdirSync("public/pdfjs", { recursive: true });
cpSync(join(root, "build/pdf.worker.min.mjs"), "public/pdfjs/pdf.worker.min.mjs");
cpSync(join(root, "standard_fonts"), "public/pdfjs/standard_fonts", { recursive: true });
cpSync(join(root, "cmaps"), "public/pdfjs/cmaps", { recursive: true });
