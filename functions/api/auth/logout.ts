import { clearSessionCookie } from "../../lib/session.ts";

// Stateless JWT logout: clearing the cookie is the whole operation.
// (A copied token remains technically valid until its expiry — see T-103
// for DB-rechecked authorization on sensitive routes.)
export const onRequestPost: PagesFunction = async () =>
  Response.json(
    { ok: true },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": clearSessionCookie(),
      },
    },
  );
