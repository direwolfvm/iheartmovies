// One Firebase Admin app per server process. On Cloud Run it runs as the service's own
// account (no key file); locally it uses gcloud application-default credentials.

import { applicationDefault, getApps, initializeApp, type App } from "firebase-admin/app";
import { projectId } from "./env";

export function adminApp(): App {
  return getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: projectId() });
}
