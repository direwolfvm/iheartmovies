import { BadRequest, jsonBody, respond } from "@/lib/http";
import { setSeasonSeen } from "@/lib/library";

export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  return respond(req, async () => {
    const { id, n } = await params;
    const seasonNumber = Number(n);
    if (!Number.isInteger(seasonNumber)) throw new BadRequest("Season must be a number");
    const { seen } = await jsonBody(req);
    if (typeof seen !== "boolean") throw new BadRequest("seen must be true or false");
    return setSeasonSeen(id, seasonNumber, seen);
  });
}
