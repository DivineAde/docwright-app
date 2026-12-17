"use client";
import { Alert, Button, TextField } from "@docwright/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, MailCheck, MailSearch } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/auth-card";
import { api, message } from "@/lib/api";

const schema = z
  .object({
    name: z.string().trim().min(1, "Enter your name."),
    email: z.email("Enter a valid email address."),
    password: z.string().min(10, "Use at least 10 characters."),
    confirm: z.string().min(1, "Type the password again."),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords don’t match." });

const inboxes: Record<string, [string, string]> = {
  "gmail.com": ["Gmail", "https://mail.google.com"],
  "googlemail.com": ["Gmail", "https://mail.google.com"],
  "outlook.com": ["Outlook", "https://outlook.live.com/mail"],
  "hotmail.com": ["Outlook", "https://outlook.live.com/mail"],
  "live.com": ["Outlook", "https://outlook.live.com/mail"],
  "yahoo.com": ["Yahoo Mail", "https://mail.yahoo.com"],
  "icloud.com": ["iCloud Mail", "https://www.icloud.com/mail"],
};

function CheckInbox({ email, onBack }: { email: string; onBack: () => void }) {
  const inbox = inboxes[email.split("@")[1]?.toLowerCase() ?? ""];
  return (
    <div role="status" className="animate-rise text-center">
      <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_30px_-10px_var(--accent)]"><MailCheck className="size-8" aria-hidden /></span>
      <h1 className="display mt-6 text-[1.7rem] font-semibold leading-tight">Check your email</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">We sent a confirmation link to<br /><strong className="break-all font-semibold text-ink">{email}</strong></p>
      <ol className="mt-7 space-y-3 rounded-3xl bg-surface-2 p-5 text-left text-sm">
        {["Open the email from Docwright.", "Select “Confirm email”. The link works for 24 hours.", "Come back here and sign in."].map((t, i) => (
          <li key={t} className="flex items-center gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>{t}</li>
        ))}
      </ol>
      <div className="mt-6 flex flex-col gap-2.5">
        {inbox && <Button asChild variant="primary" size="lg"><a href={inbox[1]} target="_blank" rel="noreferrer"><MailSearch /> Open {inbox[0]}</a></Button>}
        <Button asChild variant={inbox ? "quiet" : "primary"} size="lg"><Link href="/login">Go to sign in</Link></Button>
      </div>
      <p className="mt-5 text-sm text-ink-soft">Nothing after a few minutes? Check your spam folder, or</p>
      <button type="button" onClick={onBack} className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-leaf underline underline-offset-4"><ArrowLeft className="size-3.5" /> try a different address</button>
    </div>
  );
}

export default function Register() {
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  const submit = handleSubmit(async ({ confirm: _confirm, ...v }) => {
    setError("");
    try {
      await api<{ message: string }>("POST", "/auth/register", { body: v });
      setSentTo(v.email);
    } catch (e) {
      setError(message(e));
    }
  });
  return (
    <AuthCard
      redirectIfSignedIn
      title={sentTo ? "" : "Create your account"}
      subtitle={sentTo ? undefined : "Free for 5 sends a month. No card needed."}
      footer={sentTo ? undefined : <>Already registered? <Link className="text-leaf underline" href="/login">Sign in</Link></>}
    >
      {sentTo ? (
        <CheckInbox email={sentTo} onBack={() => setSentTo("")} />
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <Alert>{error}</Alert>}
          <TextField label="Your name" autoComplete="name" error={errors.name?.message} {...register("name")} />
          <TextField label="Work email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
          <TextField label="Password" type="password" autoComplete="new-password" hint="At least 10 characters." error={errors.password?.message} {...register("password")} />
          <TextField label="Confirm password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register("confirm")} />
          <Button type="submit" variant="primary" size="lg" busy={isSubmitting} className="w-full">Create account</Button>
        </form>
      )}
    </AuthCard>
  );
}
