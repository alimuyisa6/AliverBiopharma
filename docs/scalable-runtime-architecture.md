# AliverBiopharm Scalable Runtime Architecture

## Current verified architecture

This repository is deployed as a Vite static frontend and a Vercel Node.js serverless API.

- Static frontend assets are served by Vercel's global delivery network and receive immutable caching when fingerprinted under `/assets/`.
- API requests matching `/api/*` are routed to `api/server.js`.
- `api/server.js` dispatches requests to feature modules under `lib/`; modules are loaded dynamically.
- Vercel's configured function region is `dub1`.
- The connected Supabase project is in `eu-west-1`, so the application function and primary database are both in the Dublin region.
- Server-side Supabase clients are created at module scope in `lib/core.js`, allowing warm function instances to reuse the client.
- Supabase requests have a bounded timeout. Request and database latency telemetry are emitted to platform logs.
- Production rate limiting requires Upstash Redis credentials. Production rate-limit checks fail closed with HTTP 503 when Redis is unavailable; the in-memory implementation is a development fallback.
- Gateman user-incident counts, IP reputation scores, and public API-key rate limits use shared atomic Redis increments with fixed-window expiry.
- Blocked-IP lookup caching uses Redis so instances share cached decisions; explicit block/unblock actions refresh the shared cache.
- Analytics consent is checked against PostgreSQL for each tracking request rather than relying on a per-instance consent cache.
- Selected public GET routes have explicit shared-cache TTLs. Other API responses default to `no-store`.

## Scaling model

Do not provision or operate a separate load balancer or manually managed server fleet for the current application.

Vercel routes requests to available serverless function instances and scales function execution capacity according to platform availability and project limits. Its CDN handles static asset delivery. Supabase remains the managed persistent database and authentication layer. Upstash Redis provides shared, cross-instance rate-limit state.

The API is currently one serverless function entry point with module-based dispatch. This is not one permanently running server. Multiple function instances can serve requests concurrently, while durable business state must remain in shared managed services.

## Required invariants

1. Never store authoritative business, authorization, subscription, curriculum, payment, or user state in process memory.
2. Any state used to make security decisions across requests must be persisted in a shared store or database transaction/RPC. A local cache may accelerate reads only when the authoritative source remains shared and cache invalidation is defined.
3. Keep rate limiting backed by Upstash Redis in production. Do not silently allow production to fall back to per-instance memory counters.
4. Keep server-only Supabase service credentials inside server runtime environment variables. Never expose them through Vite client variables or browser bundles.
5. Keep database access scoped, validated, and protected by the existing authorization and RLS model. Scaling must not move sensitive decisions into React.
6. Preserve regional proximity between Vercel functions and Supabase unless measured traffic or a deliberate multi-region database design justifies a change.
7. Cache only explicitly reviewed public GET responses. Never shared-cache authenticated, personalized, private, or mutation responses.
8. Keep function handlers stateless between invocations. Do not depend on a particular instance receiving a user's next request.
9. Use idempotency and database uniqueness/transactions for payment callbacks, retries, and other operations that may execute more than once.
10. Do not split the API into separate services until measured bottlenecks or independent release/security boundaries justify the added operational complexity.

## Verified scaling gap

The process-local user incident counter, IP reputation score, blocked-IP cache, and public API rate-limit buckets have been replaced with shared Redis operations. Redis `INCR` and `INCRBY` provide atomic increments, while `EXPIRE ... NX` establishes a fixed window without extending it on every request. Automatic suspension now uses insert-if-absent upsert semantics against the unique `user_restrictions.user_id` key so concurrent threshold crossings do not overwrite an existing restriction or emit duplicate suspension actions.

The curriculum-country authorization-scope cache now uses shared Redis with a 10-second TTL and is explicitly invalidated after onboarding country changes. The active curriculum level/group scope cache also uses shared Redis with an 8-second TTL and is invalidated after onboarding and profile class changes. Analytics consent is read from PostgreSQL for each tracking request. The remaining process-local Maps/Sets in server modules are request-local aggregation/index structures, in-flight request deduplication, development-only rate-limit fallback state, or short-lived response/configuration caches. They are not authoritative business or authorization state.

## Staged implementation plan

### Stage 1 — retain the managed serverless architecture

- Keep the current Vercel function region aligned with Supabase `eu-west-1`.
- Keep the existing API gateway and feature-module boundaries.
- Verify the production environment contains the required Supabase server credentials, session fingerprint salt, and Upstash Redis REST URL/token. Check variable names and environment availability without printing secret values.
- Confirm Vercel's current plan limits, function duration, memory, concurrency, and deployment limits before changing function resource settings.
- Do not add a manually managed load balancer or a second always-on API server.

### Stage 2 — make security state fully multi-instance safe

- Keep Gateman incident counts, IP reputation, blocked-IP decisions, and public API rate limits on shared Redis.
- Keep production rate-limit enforcement fail-closed with an HTTP 503 response when Redis is unavailable, and retain structured error logs for diagnosis.
- Continue classifying each server-side Map, Set, module-level mutable object, and timer as request-local aggregation, disposable cache, or authoritative state.
- Test concurrent requests against shared counters, including threshold boundaries and expiry.

### Stage 3 — measure before scaling resources

Track request volume, p50/p95/p99 latency, 4xx/5xx rates, cold starts, function duration, Supabase query latency, database connection pressure, Redis latency/errors, and cache hit ratio.

Use these measurements to decide whether to:
- adjust function memory or maximum duration;
- optimize slow database queries and indexes;
- add caching for reviewed public reads;
- move long-running non-request work to a durable queue/workflow;
- split a high-volume or independently governed module into a separately deployed service.

### Stage 4 — validate resilience

- Load-test anonymous and authenticated traffic separately.
- Test concurrent writes, retries, duplicate webhook delivery, Redis unavailability, Supabase timeouts, and function instance recycling.
- Confirm no user-facing or security-critical behavior depends on instance affinity.
- Review logs and alerts for request IDs and traceable failures.

## Database performance audit baseline

The current Supabase performance advisor reports:

- Two RLS initialization-plan warnings on Supabase-managed `realtime.messages` policies. The Realtime schema is platform-managed and should not be modified as part of this application change.
- Four duplicate-index pairs across `ad_campaign_placements`, `curriculum_unit_blocks`, `recall_sessions`, and `user_subscriptions`.
- 193 multiple-permissive-policy findings across public tables. These require table-by-table policy review; removing policies globally could change access semantics.

The duplicate-index inspection found that some duplicate indexes are backing unique constraints, and the `recall_sessions.session_id` index is referenced by foreign keys. These are not safe candidates for blind `DROP INDEX` operations. Any cleanup must preserve the intended uniqueness guarantees and foreign-key dependencies in a reviewed migration.

No database indexes or RLS policies were changed in this branch. The available log sample is not sufficient to establish a database bottleneck or justify increasing Vercel function memory, duration, or concurrency. Continue collecting p95/p99 request and query latency, connection pressure, and cache metrics before changing resource settings.

## Deployment and change-control status

The code changes in this branch move security counters, blocked-IP decisions, and curriculum-country authorization caching to shared Redis, and remove stale per-instance analytics-consent caching. They do not change production configuration, database schema, secrets, function limits, or deployment state. No production deployment should be made until automated tests, security review, and performance checks have passed.
