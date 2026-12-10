/**
 * Minimal SSE stream over a polling snapshot loader (Pages Functions have
 * no pub/sub bus; loaders re-read D1 every tick and only emit on change).
 * Sends `event: snapshot` frames with the JSON payload plus `: ping`
 * heartbeats so intermediaries and clients can tell a live-but-idle
 * stream from a dead one.
 */
export function streamEvents(
  loadSnapshot: () => Promise<string>,
  options: { intervalMs?: number; heartbeatEveryTicks?: number } = {},
): Response {
  const intervalMs = options.intervalMs ?? 2500;
  const heartbeatEveryTicks = options.heartbeatEveryTicks ?? 5;
  const encoder = new TextEncoder();
  let cancelled = false;
  let inFlight = false;
  let lastSent: string | null = null;
  let unchangedTicks = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        if (!cancelled) {
          controller.enqueue(encoder.encode(text));
        }
      };
      const tick = async () => {
        if (inFlight || cancelled) return;
        inFlight = true;
        try {
          const snapshot = await loadSnapshot();
          if (snapshot !== lastSent) {
            send(`event: snapshot\ndata: ${snapshot}\n\n`);
            lastSent = snapshot;
            unchangedTicks = 0;
          } else {
            unchangedTicks += 1;
            if (unchangedTicks >= heartbeatEveryTicks) {
              send(": ping\n\n");
              unchangedTicks = 0;
            }
          }
        } catch {
          send(": ping\n\n");
        } finally {
          inFlight = false;
        }
      };
      void tick();
      timer = setInterval(tick, intervalMs);
    },
    cancel() {
      cancelled = true;
      if (timer !== undefined) {
        clearInterval(timer);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    },
  });
}
