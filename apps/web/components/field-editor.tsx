"use client";
import type { DocDetail, Field, FieldType } from "@docwright/api-client";
import { Alert, Button, Checkbox, cx, inputClass, Select } from "@docwright/ui";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { Copy, Redo2, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { api, message } from "@/lib/api";
import { FIELD_META, pendingSave, snap, useEditor } from "@/lib/editor-store";
import { PdfView } from "./pdf-view";

export const RECIPIENT_COLORS = ["#1d3fd8", "#d6336c", "#0b7a5d", "#c26a00", "#7c3aed", "#475569"];

function PaletteItem({ type, onAdd }: { type: FieldType; onAdd: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `new:${type}`, data: { type } });
  return (
    <button ref={setNodeRef} type="button" {...attributes} {...listeners} onClick={onAdd}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cx("relative flex cursor-grab touch-none items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-2 text-left text-xs font-medium transition-colors hover:border-primary hover:bg-primary/5", isDragging && "z-50 shadow-float")}>
      {FIELD_META[type].label}
    </button>
  );
}

function DropPage({ page, children }: { page: number; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `page:${page}`, data: { page } });
  return <div ref={setNodeRef} className="absolute inset-0" onPointerDown={() => useEditor.getState().select(undefined)}>{children}</div>;
}

function Box({ field, color, who }: { field: Field; color: string; who: string }) {
  const selected = useEditor((s) => s.selected === field.id);
  const [live, setLive] = useState<Field>();
  const f = live ?? field;

  // One pointer handler for both moving and resizing.
  function start(e: PointerEvent<HTMLElement>, mode: "move" | "resize") {
    e.stopPropagation();
    e.preventDefault();
    useEditor.getState().select(field.id);
    const box = (e.currentTarget.closest("[data-field]") as HTMLElement);
    box.focus();
    const page = box.parentElement!.getBoundingClientRect();
    const [sx, sy] = [e.clientX, e.clientY];
    let next = field;
    const move = (ev: globalThis.PointerEvent) => {
      const dx = (ev.clientX - sx) / page.width, dy = (ev.clientY - sy) / page.height;
      next = mode === "move" ? snap({ ...field, x: field.x + dx, y: field.y + dy }, useEditor.getState().fields)
        : { ...field, w: Math.min(field.w + dx, 1 - field.x), h: Math.min(field.h + dy, 1 - field.y) };
      setLive(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLive(undefined);
      if (next !== field) useEditor.getState().update(field.id, next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <div data-field tabIndex={0} role="button" aria-pressed={selected} aria-label={`${FIELD_META[field.type].label} for ${who}, page ${field.page}`}
      onPointerDown={(e) => start(e, "move")} onFocus={() => useEditor.getState().select(field.id)}
      className={cx("absolute flex cursor-move touch-none items-center overflow-hidden border-2 px-1 text-[11px] font-medium leading-none", selected && "ring-2 ring-primary ring-offset-1")}
      style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, borderColor: color, color, background: `${color}1c` }}>
      <span className="truncate">{field.type === "readonly" ? field.value : FIELD_META[field.type].label}{field.required ? "" : " (optional)"}</span>
      <span aria-hidden onPointerDown={(e) => start(e, "resize")} className="absolute bottom-0 right-0 size-3 cursor-se-resize" style={{ background: color }} />
    </div>
  );
}

export function FieldEditor({ doc, url }: { doc: DocDetail; url: string }) {
  const people = doc.recipients.filter((r) => r.role !== "cc");
  const [active, setActive] = useState(people[0]?.id ?? "");
  const [saveState, setSaveState] = useState("All changes saved");
  const [error, setError] = useState("");
  const { fields, selected, version, add, update, remove, duplicate, undo, redo, past, future } = useEditor();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  // Load once per document; later refetches must not overwrite local edits.
  useLayoutEffect(() => {
    useEditor.getState().load(doc.fields.map((f) => ({ ...f, options: f.options ?? [] })));
  }, [doc.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!people.some((p) => p.id === active)) setActive(people[0]?.id ?? "");
  }, [people, active]);

  const make = useCallback((type: FieldType, page: number, x: number, y: number) => {
    const meta = FIELD_META[type];
    add({ recipient_id: active, type, label: "", page, x, y, w: meta.w, h: meta.h, required: type !== "checkbox" && type !== "readonly",
      options: type === "dropdown" || type === "radio" ? ["Yes", "No"] : [], value: type === "readonly" ? "Fixed text" : null });
  }, [active, add]);

  // Adding by click or keyboard: start under whatever already sits there.
  const addClear = (type: FieldType) => {
    const page = fields.find((f) => f.id === selected)?.page ?? 1;
    const { w, h } = FIELD_META[type];
    let y = 0.1;
    for (const f of fields.filter((f) => f.page === page).sort((a, b) => a.y - b.y)) {
      if (f.x < 0.1 + w && f.x + f.w > 0.1 && f.y < y + h && f.y + f.h > y) y = f.y + f.h + 0.01;
    }
    make(type, page, 0.1, y);
  };

  // Autosave shortly after the last change. Saves are queued, never overlapped.
  const queue = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(() => {});
  save.current = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const snapshot = useEditor.getState().fields.filter((f) => people.some((p) => p.id === f.recipient_id));
    queue.current = queue.current.then(async () => {
      try {
        await api("PUT", `/documents/${doc.id}/fields`, { body: { fields: snapshot } });
        setSaveState("All changes saved");
        setError("");
      } catch (e) {
        setSaveState("Not saved");
        setError(message(e));
      }
    });
  };
  useEffect(() => {
    if (version === 0) return;
    setSaveState("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), 600);
  }, [version]);
  // Sending, or leaving the page, must not drop a change still on the timer.
  useEffect(() => {
    const flush = () => {
      if (timer.current !== undefined) save.current();
      return queue.current;
    };
    pendingSave.flush = flush;
    return () => {
      void flush();
      pendingSave.flush = async () => {};
    };
  }, []);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const f = s.fields.find((x) => x.id === s.selected);
      const step = e.shiftKey ? 0.02 : 0.002;
      const nudge: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); s.redo(); }
      else if (f && mod && e.key.toLowerCase() === "d") { e.preventDefault(); s.duplicate(f.id); }
      else if (f && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); s.remove(f.id); }
      else if (f && nudge[e.key]) { e.preventDefault(); s.update(f.id, { x: f.x + nudge[e.key][0], y: f.y + nudge[e.key][1] }); }
      else if (e.key === "Escape") s.select(undefined);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  function dropped({ active: item, over, delta, activatorEvent }: DragEndEvent) {
    const type = item.data.current?.type as FieldType | undefined;
    if (!type || !over) return;
    const start = activatorEvent as unknown as globalThis.PointerEvent;
    const px = start.clientX + delta.x, py = start.clientY + delta.y;
    // dnd-kit measures rects before scrolling, so read the live element.
    const target = document.elementsFromPoint(px, py).find((el) => el.hasAttribute("data-page")) as HTMLElement | undefined;
    if (!target) return;
    const r = target.getBoundingClientRect();
    make(type, Number(target.dataset.page), (px - r.left) / r.width - FIELD_META[type].w / 2, (py - r.top) / r.height - FIELD_META[type].h / 2);
  }

  const current = fields.find((f) => f.id === selected);
  const color = (id: string) => RECIPIENT_COLORS[Math.max(0, people.findIndex((p) => p.id === id)) % RECIPIENT_COLORS.length];

  if (!people.length) return <Alert tone="info">Add a signer or approver first, then place their fields on the document.</Alert>;

  return (
    <DndContext sensors={sensors} onDragEnd={dropped} autoScroll={false}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:h-full lg:grid-cols-[15rem_minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-4 lg:overflow-y-auto lg:pr-1">
          <div className="rounded-3xl border border-line bg-surface p-4 shadow-lift lg:p-5">
            <label className="mb-1 block text-sm font-medium" htmlFor="assign">Placing fields for</label>
            <div className="flex items-center gap-2">
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: color(active) }} />
              <Select id="assign" value={active} onValueChange={setActive} options={people.map((p) => ({ value: p.id, label: `${p.name} (${p.role})` }))} />
            </div>
            <p className="my-3 text-xs text-ink-soft">Drag a field onto the page, or select it to add it to page 1.</p>
            <div className="-mx-1 grid auto-cols-max grid-flow-col grid-rows-2 gap-1.5 overflow-x-auto px-1 pb-1 lg:mx-0 lg:grid-flow-row lg:auto-cols-auto lg:grid-cols-2 lg:grid-rows-none lg:overflow-visible lg:px-0 lg:pb-0">
              {(Object.keys(FIELD_META) as FieldType[]).map((t) => <PaletteItem key={t} type={t} onAdd={() => addClear(t)} />)}
            </div>
          </div>
        </div>
        <div className="min-w-0 space-y-2 lg:flex lg:min-h-0 lg:flex-col">
          {error && <Alert>{error}</Alert>}
          <PdfView fill url={url}
            toolbarExtra={
              <span className="flex items-center gap-1">
                <span aria-live="polite" className="text-xs text-ink-soft">{saveState}</span>
                <Button variant="ghost" aria-label="Undo" disabled={!past.length} onClick={undo}><Undo2 size={16} /></Button>
                <Button variant="ghost" aria-label="Redo" disabled={!future.length} onClick={redo}><Redo2 size={16} /></Button>
              </span>
            }
            overlay={(page) => (
              <DropPage page={page}>
                <div data-page={page} className="absolute inset-0">
                  {fields.filter((f) => f.page === page).map((f) => <Box key={f.id} field={f} color={color(f.recipient_id)} who={people.find((p) => p.id === f.recipient_id)?.name ?? ""} />)}
                </div>
              </DropPage>
            )} />
        </div>
        <div className="min-w-0 space-y-4 lg:overflow-y-auto lg:pr-1">
          {current && (
            <div className="space-y-3 rounded-3xl border border-line bg-surface p-5 text-sm shadow-lift">
              <h3 className="font-medium">{FIELD_META[current.type].label}</h3>
              <div className="block space-y-1"><span>Filled in by</span>
                <Select aria-label="Filled in by" value={current.recipient_id} onValueChange={(v) => update(current.id, { recipient_id: v })} options={people.map((p) => ({ value: p.id, label: p.name }))} />
              </div>
              <label className="block">Label shown to the signer
                <input className={inputClass} value={current.label ?? ""} onChange={(e) => update(current.id, { label: e.target.value })} />
              </label>
              {current.type === "readonly" && (
                <label className="block">Text on the document
                  <input className={inputClass} value={current.value ?? ""} onChange={(e) => update(current.id, { value: e.target.value })} />
                </label>
              )}
              {(current.type === "dropdown" || current.type === "radio") && (
                <label className="block">Options, one per line
                  <textarea className={inputClass} rows={4} value={(current.options ?? []).join("\n")} onChange={(e) => update(current.id, { options: e.target.value.split("\n") })}
                    onBlur={() => update(current.id, { options: (current.options ?? []).map((o) => o.trim()).filter(Boolean) })} />
                </label>
              )}
              <label className="flex items-center gap-2.5"><Checkbox checked={current.required} onCheckedChange={(c) => update(current.id, { required: c === true })} /> Required</label>
              <div className="flex gap-2">
                <Button onClick={() => duplicate(current.id)}><Copy size={14} aria-hidden /> Duplicate</Button>
                <Button variant="danger" onClick={() => remove(current.id)}><Trash2 size={14} aria-hidden /> Remove</Button>
              </div>
            </div>
          )}
          {!current && (
            <div className="rounded-3xl border border-dashed border-line p-5 text-sm leading-relaxed text-ink-soft">Select a field on the page to change its label, who fills it in, and whether it is required.</div>
          )}
          {fields.length > 0 && (
            <div className="rounded-3xl border border-line bg-surface p-5 text-sm shadow-lift">
              <h3 className="mb-2 font-medium">Placed fields</h3>
              <ul className="space-y-1.5">
                {fields.map((f) => (
                  <li key={f.id}>
                    <button type="button" className="text-left hover:underline" onClick={() => {
                      useEditor.getState().select(f.id);
                      document.querySelector(`[data-page="${f.page}"]`)?.scrollIntoView({ block: "center" });
                    }}>
                      <span style={{ color: color(f.recipient_id) }}>● </span>{FIELD_META[f.type].label}, page {f.page}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </DndContext>
  );
}
