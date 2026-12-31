import { BadRequest, jsonBody, optionalBool, respond } from "@/lib/http";
import { addTitle } from "@/lib/library";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return respond(req, async () => {
    const body = await jsonBody(req);
    const { tmdbId, mediaType } = body;
    if (typeof tmdbId !== "number" || !Number.isInteger(tmdbId) || tmdbId <= 0) {
      throw new BadRequest("tmdbId must be a positive whole number");
    }
    if (mediaType !== "movie" && mediaType !== "tv") throw new BadRequest('mediaType must be "movie" or "tv"');
    return addTitle({
      tmdbId,
      mediaType,
      seen: optionalBool(body, "seen"),
      holiday: optionalBool(body, "holiday"),
      wholeSeries: optionalBool(body, "wholeSeries"),
    });
  });
}
