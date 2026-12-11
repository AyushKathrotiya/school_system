/** Uptime monitors call this: 200 when the database and Redis answer, 503 otherwise. No personal data. */
import { checkHealth } from "@/lib/health";

export async function GET() {
  const h = await checkHealth();
  return Response.json(h, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
