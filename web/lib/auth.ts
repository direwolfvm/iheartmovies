// Who is calling. Hosted: a Firebase ID token for this app's own sign-in tenant, checked on
// every request, and the email must be on the members list. Local development: no sign-in.

import { authMode, onCloudRun, required } from "./env";
import { persistence } from "./persistence";

export interface Viewer {
  uid: string;
  email: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Verify = (token: string) => Promise<Viewer>;

const globalForAuth = globalThis as unknown as { __ihmVerify?: Promise<Verify> };

async function firebaseVerifier(): Promise<Verify> {
  const tenantId = required("FIREBASE_TENANT_ID");
  const { getAuth } = await import("firebase-admin/auth");
  const { adminApp } = await import("./firebase");
  const auth = getAuth(adminApp()).tenantManager().authForTenant(tenantId);
  return async (token) => {
    try {
      // `true` also rejects tokens from sessions that were revoked or accounts that were disabled.
      const decoded = await auth.verifyIdToken(token, true);
      if (!decoded.email || !decoded.email_verified) {
        throw new HttpError(403, "Verify your email address, then sign in again.");
      }
      return { uid: decoded.uid, email: decoded.email.toLowerCase() };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error("Identity verification failed", { code: (error as { code?: string }).code ?? "unknown" });
      throw new HttpError(401, "Please sign in again.");
    }
  };
}

/** Lets tests stand in for Firebase. */
export function setVerifier(verify: Verify | undefined): void {
  globalForAuth.__ihmVerify = verify ? Promise.resolve(verify) : undefined;
}

export async function requireMember(req: Request): Promise<Viewer> {
  if (authMode() === "dev") {
    if (onCloudRun()) throw new HttpError(500, "Sign-in is not configured.");
    return { uid: "local", email: "local" };
  }
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ") || header.length < 20) throw new HttpError(401, "Please sign in.");
  const verify = await (globalForAuth.__ihmVerify ??= firebaseVerifier());
  const viewer = await verify(header.slice(7));
  if (!(await persistence().isMember(viewer.email))) {
    throw new HttpError(403, "This account is not on the family's list. Ask the owner to add your email.");
  }
  return viewer;
}
