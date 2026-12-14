"use client";
import { ApiError } from "@docwright/api-client";
import { Alert, Button, TextField } from "@docwright/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/auth-card";
import { api, context, message } from "@/lib/api";

const schema = z.object({ email: z.email("Enter your email address."), password: z.string().min(1, "Enter your password."), code: z.string().optional() });

export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [mfa, setMfa] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  const submit = handleSubmit(async (v) => {
    setError("");
    try {
      const out = await api<{ csrf_token: string }>("POST", "/auth/login", { body: v });
      context.csrf = out.csrf_token;
      const next = new URLSearchParams(location.search).get("next");
      // Only same-site relative paths, never a full URL.
      router.push(next && /^\/(?![/\\])/.test(next) ? next : "/app");
    } catch (e) {
      if (e instanceof ApiError && e.code === "AUTH_MFA_REQUIRED") setMfa(true);
      setError(message(e));
    }
  });
  return (
    <AuthCard redirectIfSignedIn title="Welcome back" subtitle="Sign in to send and track your documents." footer={<>New here? <Link className="text-leaf underline" href="/register">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <TextField label="Email" type="email" autoComplete="username" error={errors.email?.message} {...register("email")} />
        <TextField label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register("password")} />
        {mfa && <TextField label="Verification code" inputMode="numeric" autoComplete="one-time-code" hint="From your authenticator app, or a recovery code." {...register("code")} />}
        <Button type="submit" variant="primary" size="lg" busy={isSubmitting} className="w-full">Sign in</Button>
        <p className="text-sm"><Link className="text-leaf underline" href="/forgot-password">Forgot your password?</Link></p>
      </form>
    </AuthCard>
  );
}
