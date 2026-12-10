import {
  applySecurityHeaders,
  checkRateLimit,
  rateLimitedResponse,
} from "./lib/rateLimit.ts";

// Runs before every Pages Function (and static asset) request:
// fixed-window rate limiting per bucket (T-802) + security headers on
// every response. Fail-open on limiter DB errors (see lib/rateLimit.ts).
export const onRequest: PagesFunction<{ DB: D1Database }> = async (context) => {
  const decision = await checkRateLimit(context.env, context.request);
  if (!decision.allowed) {
    return applySecurityHeaders(rateLimitedResponse(decision));
  }
  const response = await context.next();
  return applySecurityHeaders(response);
};
