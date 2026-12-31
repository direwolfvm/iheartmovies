// Manage who can use the list. Membership lives in the database, so no email
// addresses are stored in the repository.
//
//   npm run member -- list
//   npm run member -- add someone@example.com
//   npm run member -- remove someone@example.com
//
// Uses your gcloud application-default credentials.
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const [action, rawEmail] = process.argv.slice(2);
const projectId = process.env.GOOGLE_CLOUD_PROJECT || "permitting-ai-helper";
const db = getFirestore(
  initializeApp({ credential: applicationDefault(), projectId }),
  process.env.FIRESTORE_DATABASE || "iheartmovies",
);
const members = db.collection("members");
const email = (rawEmail ?? "").trim().toLowerCase();

if (action === "list") {
  const snap = await members.get();
  console.log(snap.docs.map((d) => d.id).sort().join("\n") || "(no members yet)");
} else if ((action === "add" || action === "remove") && /^[^@\s]+@[^@\s]+$/.test(email)) {
  if (action === "add") await members.doc(email).set({ email, addedAt: new Date().toISOString() });
  else await members.doc(email).delete();
  console.log(`${action === "add" ? "Added" : "Removed"} ${email}`);
} else {
  console.error("Usage: npm run member -- list | add <email> | remove <email>");
  process.exitCode = 1;
}
