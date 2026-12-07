"use client";

import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "./actions";

export default function LoginPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [state, action, pending] = useActionState<AuthState, FormData>(
    mode === "in" ? signIn : signUp,
    {},
  );

  return (
    <div className="mx-auto max-w-sm card">
      <h1 className="mb-6 text-2xl font-semibold">
        {mode === "in" ? "Sign in" : "Create your account"}
      </h1>
      <form action={action} className="space-y-4">
        {mode === "up" && (
          <div>
            <label className="label" htmlFor="full_name">Full name</label>
            <input className="input" id="full_name" name="full_name" required />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" minLength={8} required />
        </div>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state.message && <p className="text-sm text-green-700">{state.message}</p>}
        <button className="btn w-full" disabled={pending}>
          {pending ? "Please wait…" : mode === "in" ? "Sign in" : "Sign up"}
        </button>
      </form>
      <button
        className="mt-4 w-full text-sm text-blue-700 hover:underline"
        onClick={() => setMode(mode === "in" ? "up" : "in")}
      >
        {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </div>
  );
}
