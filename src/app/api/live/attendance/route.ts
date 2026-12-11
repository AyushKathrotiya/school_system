/**
 * Server-Sent Events for the office dashboard (DSH-07). Office staff only. Sends an "attendance" event
 * each time a class is saved, and a comment every 25 s so proxies keep the connection open.
 */
import { getCurrentUser } from "@/lib/auth/session";
import { redis } from "@/lib/redis";
import { liveChannel } from "@/lib/live";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Log in first", { status: 401 });
  if (user.role !== "admin" && user.role !== "principal") return new Response("Office only", { status: 403 });

  const channel = liveChannel(user.schoolId);
  const sub = redis.duplicate();
  const enc = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => {
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          /* stream already closed */
        }
      };
      const close = () => {
        clearInterval(heartbeat);
        sub.disconnect();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      sub.on("message", (ch, message) => {
        if (ch === channel) send(`event: attendance\ndata: ${message}\n\n`);
      });
      sub.on("error", close);
      await sub.subscribe(channel);
      send(`retry: 5000\nevent: ready\ndata: {}\n\n`);
      heartbeat = setInterval(() => send(`: keep-alive\n\n`), 25_000);
      req.signal.addEventListener("abort", close);
    },
    cancel() {
      clearInterval(heartbeat);
      sub.disconnect();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
