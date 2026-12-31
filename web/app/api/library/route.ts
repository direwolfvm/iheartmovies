import { respond } from "@/lib/http";
import { getLibrary } from "@/lib/library";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return respond(req, () => getLibrary());
}
