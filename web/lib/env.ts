// Which sign-in and storage the server uses, decided once from the environment.
//
//   AUTH_MODE=dev    no sign-in; anyone who can reach the server is a member (local only)
//   AUTH_MODE unset  Firebase Identity Platform ID tokens, checked on every request
//   STORE=file       one JSON file under DATA_DIR (local only)
//   STORE unset      Firestore
//
// `npm run dev` sets both local shortcuts. They are refused on Cloud Run.

export type AuthMode = "firebase" | "dev";
export type StoreMode = "firestore" | "file";

export const onCloudRun = () => Boolean(process.env.K_SERVICE);
export const authMode = (): AuthMode => (process.env.AUTH_MODE === "dev" ? "dev" : "firebase");
export const storeMode = (): StoreMode => (process.env.STORE === "file" ? "file" : "firestore");
export const projectId = () => process.env.GOOGLE_CLOUD_PROJECT || "permitting-ai-helper";
export const firestoreDatabase = () => process.env.FIRESTORE_DATABASE || "iheartmovies";

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

/** Fails loudly if a local shortcut, or a missing setting, would reach production. */
export function assertSafeEnvironment(): void {
  if (onCloudRun() && (authMode() === "dev" || storeMode() === "file")) {
    throw new Error("AUTH_MODE=dev and STORE=file are refused on Cloud Run.");
  }
  if (authMode() === "firebase") {
    required("FIREBASE_TENANT_ID");
    required("FIREBASE_API_KEY");
  }
}
