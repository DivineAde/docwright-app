"use client";
// The recipient experience, used both on /sign and inside the embed frame.
import { ApiError, type Field, type SigningSession } from "@docwright/api-client";
import { Alert, Button, buttonClass, Checkbox, cx, Dialog, Loading, Textarea, TextField } from "@docwright/ui";
import { BadgeCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api, formatDate, message } from "@/lib/api";
import { FIELD_META } from "@/lib/editor-store";
import { PdfView } from "./pdf-view";
import { SignaturePad, type Mark } from "./signature-pad";

interface LinkInfo { title: string; organization: string; brand_color: string; status: string; email: string; embedded: boolean; origin: string; requires_access_code: boolean }

const AUTO = ["name", "email", "date_signed", "readonly"];

export function Signer({ token }: { token: string }) {
  const [info, setInfo] = useState<LinkInfo>();
  const [session, setSession] = useState<string>();
  const [data, setData] = useState<SigningSession>();
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<"" | "completed" | "declined">("");

  // Tell the embedding page what happened, only at its registered origin.
  const notify = useCallback((type: string, extra: object = {}) => {
    if (info?.embedded && window.parent !== window) window.parent.postMessage({ source: "docwright", type, ...extra }, info.origin);
  }, [info]);

  useEffect(() => {
    api<LinkInfo>("GET", `/signing/link/${token}`).then(setInfo).catch((e) => setError(message(e)));
  }, [token]);

  const load = useCallback(async (s: string) => {
    setData(await api<SigningSession>("GET", "/signing/session", { signer: s }));
  }, []);

  const start = useCallback(async (code: string, accessCode: string) => {
    const out = await api<{ session_token: string }>("POST", `/signing/link/${token}/verify`, { body: { code, access_code: accessCode } });
    setSession(out.session_token);
    await load(out.session_token);
  }, [token, load]);

  // Embedded sessions were authorised by the host application's server.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (info?.embedded && !started) {
      setStarted(true);
      start("", "").then(() => notify("ready")).catch((e) => { setError(message(e)); notify("error", { message: message(e) }); });
    }
  }, [info, started, start, notify]);

  if (error) return <main className="mx-auto max-w-md p-6"><Alert>{error}</Alert></main>;
  if (!info) return <main className="mx-auto max-w-md p-10"><Loading /></main>;
  if (!data) return info.embedded ? <main className="p-10"><Loading /></main> : <Verify token={token} info={info} onVerify={start} />;

  const me = data.recipient;
  const header = (
    <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3 sm:px-8">
      <span aria-hidden className="size-9 shrink-0 rounded-xl" style={{ background: data.brand_color || "var(--accent)" }} />
      <span className="min-w-0"><span className="block truncate text-xs text-ink-soft">{data.organization}</span><h1 className="display truncate text-lg font-semibold leading-tight">{data.document.title}</h1></span>
    </header>
  );
  const note = (title: string, body: React.ReactNode) => (
    <>{header}<main className="mx-auto max-w-md p-6 pt-14"><div className="rounded-[28px] border border-line bg-surface p-8 text-center shadow-float"><span aria-hidden className="animate-stamp mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-seal-soft text-seal"><BadgeCheck className="size-7" /></span><h2 className="display text-2xl font-semibold">{title}</h2><div className="mt-3 text-[15px] leading-relaxed text-ink-soft [&>div]:justify-center">{body}</div></div></main></>
  );

  if (data.document.status === "completed") {
    return note("Everyone has signed", (
      <div className="flex flex-wrap gap-2">
        {data.download_url && <a className={buttonClass("primary")} href={data.download_url}>Download signed PDF</a>}
        {data.certificate_url && <a className={buttonClass()} href={data.certificate_url}>Download certificate</a>}
      </div>
    ));
  }
  if (outcome === "declined" || me.status === "declined") return note("You declined", "The sender has been told. You can close this page.");
  if (outcome === "completed" || me.status === "completed") return note(me.role === "approver" ? "Approved" : "Signed", "Your part is recorded. We will email you the completed copy once everyone has signed.");
  if (!data.file_url) return note("Not open for you yet", ["sent", "partially_signed"].includes(data.document.status) ? "Other people sign first. We will email you when it is your turn." : `This document is ${data.document.status.replace(/_/g, " ")}.`);

  return (
    <>
      {header}
      <SignForm data={data} session={session!} onDone={(o) => { setOutcome(o); notify(o); }} />
    </>
  );
}

function Verify({ token, info, onVerify }: { token: string; info: LinkInfo; onVerify: (c: string, a: string) => Promise<void> }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [access, setAccess] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  const send = () => act(async () => { await api("POST", `/signing/link/${token}/code`); setSent(true); });
  return (
    <main className="mx-auto max-w-md px-4 py-12 sm:py-20">
      <div className="rounded-[28px] border border-line bg-surface p-8 shadow-float">
        <span aria-hidden className="mb-5 block size-11 rounded-2xl" style={{ background: info.brand_color || "var(--accent)" }} />
        <p className="text-sm text-ink-soft">{info.organization} sent you</p>
        <h1 className="display mb-5 text-2xl font-semibold">{info.title}</h1>
        {error && <div className="mb-3"><Alert>{error}</Alert></div>}
        {!sent ? (
          <>
            <p className="mb-4 text-sm">To confirm it is you, we will email a 6-digit code to {info.email}.</p>
            <Button variant="primary" size="lg" busy={busy} onClick={send} className="w-full">Email me a code</Button>
          </>
        ) : (
          <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); act(() => onVerify(code, access)); }}>
            <TextField label="Code from your email" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
            {info.requires_access_code && <TextField label="Access code from the sender" required value={access} onChange={(e) => setAccess(e.target.value)} />}
            <Button type="submit" variant="primary" busy={busy} className="w-full">Open document</Button>
            <Button variant="ghost" onClick={send}>Send a new code</Button>
          </form>
        )}
      </div>
    </main>
  );
}

function SignForm({ data, session, onDone }: { data: SigningSession; session: string; onDone: (o: "completed" | "declined") => void }) {
  const me = data.recipient;
  const mine = useMemo(() => data.fields.filter((f) => f.recipient_id === me.id && !AUTO.includes(f.type)), [data.fields, me.id]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [signature, setSignature] = useState<Mark | null>(null);
  const [initials, setInitials] = useState<Mark | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [capture, setCapture] = useState<"" | "signature" | "initials" | "decline">("");
  const [draft, setDraft] = useState<Mark | null>(null);
  const [reason, setReason] = useState("");

  const filled = (f: Field) => f.type === "signature" ? !!signature : f.type === "initials" ? !!initials : !!values[f.id]?.trim();
  const remaining = mine.filter((f) => f.required && !filled(f));
  const next = () => {
    const el = document.getElementById(`f-${remaining[0]?.id}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await api("POST", "/signing/session/sign", {
        signer: session,
        body: { values, consent, signature_png: signature?.png ?? "", initials_png: initials?.png ?? "", signature_method: signature?.method ?? "" },
      });
      onDone("completed");
    } catch (e) {
      // A retry after a lost response must not look like a failure.
      if (e instanceof ApiError && e.code === "SIGNING_ALREADY_COMPLETED") onDone("completed");
      else setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function control(f: Field) {
    const auto: Record<string, string> = { name: me.name, email: me.email, date_signed: "Date added on signing" };
    const style = { left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%` };
    const label = f.label || FIELD_META[f.type].label;
    if (AUTO.includes(f.type) || f.recipient_id !== me.id) {
      return <div key={f.id} style={style} className="absolute flex items-center overflow-hidden px-1 text-xs">{f.type === "readonly" ? f.value : auto[f.type]}</div>;
    }
    const base = cx("absolute overflow-hidden rounded-md border-2 text-xs transition-colors", filled(f) ? "border-seal bg-seal/10" : "border-amber bg-amber/25");
    const p = { id: `f-${f.id}`, "aria-label": label + (f.required ? " (required)" : ""), style };
    const set = (v: string) => setValues((s) => ({ ...s, [f.id]: v }));
    if (f.type === "signature" || f.type === "initials") {
      const mark = f.type === "signature" ? signature : initials;
      return (
        <button key={f.id} {...p} type="button" className={cx(base, "flex items-center justify-center font-semibold text-[#231a00]")} onClick={() => { setDraft(null); setCapture(f.type as "signature" | "initials"); }}>
          {mark ? <img src={mark.png} alt={`Your ${f.type}`} className="h-full w-full object-contain" /> : f.type === "signature" ? "Sign here" : "Initial here"}
        </button>
      );
    }
    if (f.type === "checkbox") return <input key={f.id} {...p} type="checkbox" className="absolute accent-[#1d3fd8]" checked={values[f.id] === "true"} onChange={(e) => set(e.target.checked ? "true" : "")} />;
    if (f.type === "dropdown" || f.type === "radio") {
      return (
        <select key={f.id} {...p} className={cx(base, "text-[#0f1a4a]")} value={values[f.id] ?? ""} onChange={(e) => set(e.target.value)}>
          <option value="">{label}</option>
          {(f.options ?? []).map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    }
    if (f.type === "multiline" || f.type === "address") return <textarea key={f.id} {...p} placeholder={label} className={cx(base, "resize-none p-1 text-[#0f1a4a]")} value={values[f.id] ?? ""} onChange={(e) => set(e.target.value)} />;
    return <input key={f.id} {...p} placeholder={label} className={cx(base, "px-1 text-[#0f1a4a]")} value={values[f.id] ?? ""} onChange={(e) => set(e.target.value)} />;
  }

  const verb = me.role === "approver" ? "Approve" : "Finish signing";
  return (
    <main className="mx-auto grid max-w-6xl gap-4 p-4 max-lg:pb-20 lg:grid-cols-[1fr_19rem]">
      <div className="min-w-0">
        <PdfView url={data.file_url!} overlay={(page) => <>{data.fields.filter((f) => f.page === page).map(control)}</>} />
      </div>
      <aside className="h-fit space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lift lg:sticky lg:top-4">
        {data.document.message && <p className="border-l-4 border-line pl-3 text-sm">{data.document.message}</p>}
        {data.document.expires_at && <p className="text-sm text-ink-soft">Open until {formatDate(data.document.expires_at)}</p>}
        {remaining.length > 0 ? (
          <div className="max-lg:glass max-lg:fixed max-lg:inset-x-3 max-lg:bottom-3 max-lg:z-30 max-lg:rounded-full max-lg:p-2">
            <Button variant="primary" size="lg" onClick={next} className="w-full">Next required field ({remaining.length} left)</Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm font-medium text-seal"><BadgeCheck className="size-4" /> All required fields are filled.</p>
        )}
        <label className="flex items-start gap-3 text-sm leading-relaxed">
          <Checkbox className="mt-0.5" checked={consent} onCheckedChange={(c) => setConsent(c === true)} />
          <span>{data.consent_text}</span>
        </label>
        {error && <Alert>{error}</Alert>}
        <Button variant="primary" busy={busy} disabled={!consent || remaining.length > 0} onClick={submit} className="w-full">{verb}</Button>
        <Button variant="ghost" onClick={() => setCapture("decline")} className="w-full">Decline to sign</Button>
      </aside>

      <Dialog open={capture === "signature" || capture === "initials"} onOpenChange={() => setCapture("")} title={capture === "initials" ? "Add your initials" : "Add your signature"}>
        <SignaturePad key={capture} label={capture === "initials" ? "Initials" : "Signature"} onChange={setDraft}
          defaultText={capture === "initials" ? me.name.split(/\s+/).map((w) => w[0]).join("") : me.name} />
        <div className="mt-4 flex justify-end">
          <Button variant="primary" disabled={!draft} onClick={() => { (capture === "initials" ? setInitials : setSignature)(draft); setCapture(""); }}>Use this</Button>
        </div>
      </Dialog>
      <Dialog open={capture === "decline"} onOpenChange={() => setCapture("")} title="Decline to sign" description="This closes the document for everyone.">
        <label className="block text-sm">Reason for the sender (optional)
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="mt-4 flex justify-end">
          <Button variant="danger" busy={busy} onClick={async () => {
            setBusy(true);
            try { await api("POST", "/signing/session/decline", { signer: session, body: { reason } }); onDone("declined"); }
            catch (e) { setError(message(e)); setCapture(""); }
            finally { setBusy(false); }
          }}>Decline document</Button>
        </div>
      </Dialog>
    </main>
  );
}
