"use client";
import { Alert, Button, TextField } from "@docwright/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/auth-card";
import { api, message } from "@/lib/api";

const schema = z.object({ name: z.string().trim().min(1, "Enter your name."), email: z.email("Enter a valid email address."), password: z.string().min(10, "Use at least 10 characters.") });

export default function Register() {
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  const submit = handleSubmit(async (v) => {
    setError("");
    try {
      const out = await api<{ message: string }>("POST", "/auth/register", { body: v });
      setDone(out.message);
    } catch (e) {
      setError(message(e));
    }
  });
  return (
    <AuthCard redirectIfSignedIn title="Create your account" subtitle="Free for 5 sends a month. No card needed." footer={<>Already registered? <Link className="text-leaf underline" href="/login">Sign in</Link></>}>
      {done ? (
        <Alert tone="good">{done}</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <Alert>{error}</Alert>}
          <TextField label="Your name" autoComplete="name" error={errors.name?.message} {...register("name")} />
          <TextField label="Work email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
          <TextField label="Password" type="password" autoComplete="new-password" hint="At least 10 characters." error={errors.password?.message} {...register("password")} />
          <Button type="submit" variant="primary" size="lg" busy={isSubmitting} className="w-full">Create account</Button>
        </form>
      )}
    </AuthCard>
  );
}
