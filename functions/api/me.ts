import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "../lib/authGuard.ts";

// Current user, always read fresh from the DB via the auth guard
// (ARCHITECTURE.md §5: GET me). Role/status are never taken from the token.
export const onRequestGet: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  return Response.json(
    { user: guard.user },
    { headers: { "Cache-Control": "no-store" } },
  );
};
