import type { Field, FieldType } from "@docwright/api-client";
import { create } from "zustand";

export const FIELD_META: Record<FieldType, { label: string; w: number; h: number }> = {
  signature: { label: "Signature", w: 0.28, h: 0.055 }, initials: { label: "Initials", w: 0.1, h: 0.045 },
  name: { label: "Full name", w: 0.26, h: 0.028 }, email: { label: "Email", w: 0.28, h: 0.028 }, date_signed: { label: "Date signed", w: 0.17, h: 0.028 },
  text: { label: "Text", w: 0.26, h: 0.028 }, multiline: { label: "Long text", w: 0.4, h: 0.09 }, checkbox: { label: "Checkbox", w: 0.032, h: 0.023 },
  radio: { label: "Radio choice", w: 0.24, h: 0.028 }, dropdown: { label: "Dropdown", w: 0.24, h: 0.028 }, company: { label: "Company", w: 0.26, h: 0.028 },
  job_title: { label: "Job title", w: 0.26, h: 0.028 }, address: { label: "Address", w: 0.36, h: 0.075 }, readonly: { label: "Fixed text", w: 0.3, h: 0.028 },
};

// Set by the open field editor so other actions can wait for its autosave.
export const pendingSave: { flush: () => Promise<void> } = { flush: async () => {} };

const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
export const clampField = (f: Field): Field => {
  const w = Math.min(Math.max(f.w, 0.02), 1), h = Math.min(Math.max(f.h, 0.015), 1);
  return { ...f, w, h, x: clamp(f.x, 1 - w), y: clamp(f.y, 1 - h) };
};

// Snap an edge to the same edge of another field on the page, within 0.6%.
export function snap(f: Field, others: Field[]): Field {
  const near = (v: number, list: number[]) => list.find((o) => Math.abs(o - v) < 0.006) ?? v;
  const peers = others.filter((o) => o.page === f.page && o.id !== f.id);
  return clampField({ ...f, x: near(f.x, peers.map((o) => o.x)), y: near(f.y, peers.map((o) => o.y)) });
}

interface Editor {
  fields: Field[];
  past: Field[][];
  future: Field[][];
  selected?: string;
  version: number; // bumps on every change, drives autosave
  load: (fields: Field[]) => void;
  commit: (fields: Field[]) => void;
  select: (id?: string) => void;
  add: (f: Omit<Field, "id">) => void;
  update: (id: string, patch: Partial<Field>) => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  undo: () => void;
  redo: () => void;
}

export const useEditor = create<Editor>((set, get) => ({
  fields: [], past: [], future: [], version: 0,
  load: (fields) => set({ fields, past: [], future: [], selected: undefined, version: 0 }),
  commit: (fields) => set((s) => ({ fields, past: [...s.past.slice(-99), s.fields], future: [], version: s.version + 1 })),
  select: (selected) => set({ selected }),
  add: (f) => {
    const id = crypto.randomUUID();
    get().commit([...get().fields, clampField({ ...f, id })]);
    set({ selected: id });
  },
  update: (id, patch) => get().commit(get().fields.map((f) => (f.id === id ? clampField({ ...f, ...patch }) : f))),
  remove: (id) => get().commit(get().fields.filter((f) => f.id !== id)),
  duplicate: (id) => {
    const f = get().fields.find((x) => x.id === id);
    if (f) get().add({ ...f, x: f.x + 0.02, y: f.y + 0.02 });
  },
  undo: () => set((s) => (s.past.length ? { fields: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.fields, ...s.future], version: s.version + 1 } : s)),
  redo: () => set((s) => (s.future.length ? { fields: s.future[0], future: s.future.slice(1), past: [...s.past, s.fields], version: s.version + 1 } : s)),
}));
