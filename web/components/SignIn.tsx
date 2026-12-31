"use client";

import { useState, type FormEvent } from "react";
import { SignInError, sendPasswordReset, signIn, signUp } from "@/lib/session";

type Mode = "in" | "up";

export function SignIn({ onSignedIn, notice = "" }: { onSignedIn(email: string): void; notice?: string }) {
  const [mode, setMode] = useState<Mode>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(notice);
  const [tone, setTone] = useState<"info" | "bad">("info");
  const [busy, setBusy] = useState(false);

  const say = (text: string, bad = false) => {
    setMessage(text);
    setTone(bad ? "bad" : "info");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!address || !password) return say("Enter your email and password.", true);
    setBusy(true);
    try {
      if (mode === "up") {
        if (password.length < 8) return say("Choose a password with at least 8 characters.", true);
        await signUp(address, password);
        setMode("in");
        setPassword("");
        say("Check your email for a verification link, then sign in here.");
      } else {
        onSignedIn(await signIn(address, password));
      }
    } catch (err) {
      say(err instanceof SignInError ? err.message : "Sign-in did not work. Try again.", true);
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    const address = email.trim().toLowerCase();
    if (!address) return say("Enter your email first, then choose Forgot password.", true);
    setBusy(true);
    await sendPasswordReset(address);
    setBusy(false);
    say("If that email has an account, a reset link is on its way.");
  };

  return (
    <form className="signin" onSubmit={submit} noValidate>
      <h2>{mode === "in" ? "Grown-ups, sign in" : "Create an account"}</h2>
      <p className="signin-lead">
        {mode === "in"
          ? "Our list is just for our family."
          : "Use the email the list owner added for you. We will send a link to confirm it."}
      </p>
      <label className="field">
        <span>Email</span>
        <input
          type="email"
          name="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label className="field">
        <span>Password</span>
        <input
          type="password"
          name="password"
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <p className={`signin-message${tone === "bad" ? " is-bad" : ""}`} role="status" aria-live="polite">
        {message}
      </p>
      <button type="submit" className="big-button" disabled={busy}>
        {mode === "in" ? "Sign in" : "Create account"}
      </button>
      <div className="signin-links">
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setMode(mode === "in" ? "up" : "in");
            say("");
          }}
        >
          {mode === "in" ? "Create an account" : "I already have an account"}
        </button>
        {mode === "in" && (
          <button type="button" className="link-button" disabled={busy} onClick={forgot}>
            Forgot password?
          </button>
        )}
      </div>
    </form>
  );
}
