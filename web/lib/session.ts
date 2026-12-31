// Browser-side sign-in. Talks straight to the Firebase Identity Toolkit REST API for this
// app's own sign-in tenant; no Firebase SDK. The server checks the resulting token on every call.

import type { PublicConfig } from "./types";

export interface Session {
  idToken: string;
  refreshToken: string;
  email: string;
  /** Milliseconds since 1970. */
  expiresAt: number;
}

const KEY = "ihm.session";
const REFRESH_EARLY_MS = 5 * 60 * 1000;

let config: PublicConfig | null = null;
let session: Session | null = null;
let refreshing: Promise<string> | null = null;

const FRIENDLY: Record<string, string> = {
  EMAIL_EXISTS: "That email already has an account. Sign in instead.",
  INVALID_LOGIN_CREDENTIALS: "Check your email and password and try again.",
  INVALID_PASSWORD: "Check your email and password and try again.",
  EMAIL_NOT_FOUND: "Check your email and password and try again.",
  INVALID_EMAIL: "Check your email and password and try again.",
  MISSING_PASSWORD: "Enter your password.",
  WEAK_PASSWORD: "Choose a password with at least 8 characters.",
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: "Choose a longer password.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Too many attempts. Wait a few minutes and try again.",
  USER_DISABLED: "This account has been disabled.",
};

export class SignInError extends Error {}

function store(next: Session | null): void {
  session = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing: the session simply lasts until the tab closes.
  }
}

/** Loads the public sign-in settings and any saved session. Call once before anything else. */
export async function start(): Promise<{ config: PublicConfig; email: string | null }> {
  const res = await fetch("/api/config", { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load sign-in settings");
  config = (await res.json()) as PublicConfig;
  if (config.authMode === "firebase") {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
      if (saved?.idToken && saved.refreshToken) session = saved;
    } catch {
      session = null;
    }
  }
  return { config, email: session?.email ?? null };
}

export const needsSignIn = () => config?.authMode === "firebase";

async function identity(method: string, body: Record<string, unknown>): Promise<Record<string, string>> {
  if (!config) throw new SignInError("Sign-in is not ready yet.");
  let res: Response;
  try {
    res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${encodeURIComponent(config.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, tenantId: config.tenantId }),
      },
    );
  } catch {
    throw new SignInError("Could not reach the sign-in service. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & Record<string, string>;
  if (!res.ok) {
    const code = (data.error?.message ?? "UNKNOWN").split(/[ :]/)[0] ?? "UNKNOWN";
    throw new SignInError(FRIENDLY[code] ?? `Sign-in failed (${code}).`);
  }
  return data;
}

export async function signIn(email: string, password: string): Promise<string> {
  const r = await identity("signInWithPassword", { email, password, returnSecureToken: true });
  store({
    idToken: r.idToken ?? "",
    refreshToken: r.refreshToken ?? "",
    email: r.email ?? email,
    expiresAt: Date.now() + Number(r.expiresIn ?? 3600) * 1000,
  });
  return session!.email;
}

/** Creates the account and sends the verification email. The person signs in after verifying. */
export async function signUp(email: string, password: string): Promise<void> {
  const r = await identity("signUp", { email, password, returnSecureToken: true });
  await identity("sendOobCode", { requestType: "VERIFY_EMAIL", idToken: r.idToken });
}

export async function sendPasswordReset(email: string): Promise<void> {
  // Answers the same way whether or not the email has an account.
  await identity("sendOobCode", { requestType: "PASSWORD_RESET", email }).catch(() => undefined);
}

export function signOut(): void {
  store(null);
}

async function refresh(current: Session): Promise<string> {
  const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(config!.apiKey)}`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: current.refreshToken }),
  });
  if (!res.ok) {
    store(null);
    throw new SignInError("Your session has expired. Please sign in again.");
  }
  const r = (await res.json()) as { id_token: string; refresh_token: string; expires_in: string };
  store({
    ...current,
    idToken: r.id_token,
    refreshToken: r.refresh_token,
    expiresAt: Date.now() + Number(r.expires_in) * 1000,
  });
  return r.id_token;
}

/** The header to send with API calls, refreshing the token first when it is about to run out. */
export async function authHeader(): Promise<Record<string, string>> {
  if (!needsSignIn()) return {};
  if (!session) throw new SignInError("Please sign in.");
  let token = session.idToken;
  if (session.expiresAt - Date.now() < REFRESH_EARLY_MS) {
    // Several calls may notice at once; they share one refresh.
    refreshing ??= refresh(session).finally(() => {
      refreshing = null;
    });
    token = await refreshing;
  }
  return { Authorization: `Bearer ${token}` };
}
