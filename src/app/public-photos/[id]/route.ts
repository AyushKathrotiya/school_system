/** Website gallery photos: only photos the office approved, of events shown on the website. */
import { and, eq } from "drizzle-orm";
import { eventPhotos, events } from "@/db/schema";
import { systemDb } from "@/lib/db";
import { getFile } from "@/lib/storage";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found.", { status: 404 });
  const [p] = await systemDb
    .select({ f: eventPhotos.fileKey, t: eventPhotos.thumbKey })
    .from(eventPhotos)
    .innerJoin(events, eq(events.id, eventPhotos.eventId))
    .where(and(eq(eventPhotos.id, id), eq(eventPhotos.isPublic, true), eq(events.showOnWebsite, true)));
  if (!p) return new Response("Not found.", { status: 404 });
  const f = await getFile(new URL(req.url).searchParams.has("thumb") ? p.t : p.f);
  if (!f) return new Response("Not found.", { status: 404 });
  return new Response(new Uint8Array(f.body), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
}
