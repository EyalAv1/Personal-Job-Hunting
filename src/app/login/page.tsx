"use client";

import { useActionState, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { signIn, signUp, type AuthState } from "./actions";

export default function LoginPage() {
  const { t } = useT();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [state, action, pending] = useActionState<AuthState, FormData>(
    mode === "in" ? signIn : signUp,
    {},
  );

  return (
    <div className="mx-auto max-w-sm card">
      <h1 className="mb-6 font-display text-2xl font-bold">
        {mode === "in" ? t.login.signInTitle : t.login.signUpTitle}
      </h1>
      <form action={action} className="space-y-4">
        {mode === "up" && (
          <div>
            <label className="label" htmlFor="full_name">{t.login.fullName}</label>
            <input className="input" id="full_name" name="full_name" required />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">{t.login.email}</label>
          <input className="input" id="email" name="email" type="email" dir="ltr" required />
        </div>
        <div>
          <label className="label" htmlFor="password">{t.login.password}</label>
          <input className="input" id="password" name="password" type="password" dir="ltr" minLength={8} required />
        </div>
        {state.error && <p className="text-sm text-rose-400">{state.error}</p>}
        {state.message && <p className="text-sm text-emerald-400">{state.message}</p>}
        <button className="btn w-full" disabled={pending}>
          {pending ? t.login.pleaseWait : mode === "in" ? t.login.signIn : t.login.signUp}
        </button>
      </form>
      <button
        className="mt-4 w-full text-sm text-cyan-300 hover:underline"
        onClick={() => setMode(mode === "in" ? "up" : "in")}
      >
        {mode === "in" ? t.login.toSignUp : t.login.toSignIn}
      </button>
    </div>
  );
}
