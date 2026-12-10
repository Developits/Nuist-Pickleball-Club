interface Env {
  DB: D1Database;
}

// Scaffold probe (T-002): proves the Pages Functions + D1 binding path.
// The DB binding is not queried until the Epic 1 schema lands.
export const onRequestGet: PagesFunction<Env> = async () =>
  Response.json({
    ok: true,
    service: "nuist-pickleball-club",
    timestamp: new Date().toISOString(),
  });
