# ADR 0012: Authentication and authorization: designed now, built in a later slice

- **Status:** accepted (slice 1 builds only the URL shape and the customer filter; the rest is built in a later slice)
- **Date:** 2026-12-01

## Context

Slice 1 has no sign-in, but `POST /shipment` still has to know which customer a shipment belongs to, and every read has to stay inside one customer. How that is done now decides how hard real sign-in is later. Authentication (who is calling) and authorization (which customers' data they may see, and what they may do with it) deserve a proper design, so we designed them in full while settling [issue #27](https://github.com/amirhossein-ata/freight-emissions-lab/issues/27), and chose to build them later so they don't push back Kafka and the outbox.

## Options considered

**Who calls the API**
- Only a customer's own employees, each belonging to one customer: the token alone says which customer.
- Customer employees plus internal staff who look after several customers: the request has to name the customer, and the server checks the caller may see it.
- Also other systems (for example a customer's ERP): adds API keys or client credentials next to user sign-in.

**How the customer is named in slice 1**
- A `customer_id` in the body: simplest, but the client chooses its own customer.
- A header standing in for sign-in: one hook knows where the customer comes from, but it can't express a caller with several customers.
- The customer in the URL (`/customer/:customer_id/...`): says whose data is wanted, which is what a caller with several customers needs.

**How a caller proves who they are**
- Sessions with a cookie: easy to revoke, but we would write password handling ourselves.
- Tokens the API signs itself: no lookup per request, still our own password code, and hard to revoke.
- An external identity provider with OpenID Connect (Keycloak locally): sign-in and passwords live in a dedicated service; the API only verifies the token's signature.

**Where customer memberships live**
- In Postgres, checked on each request: removing someone takes effect on their next request.
- In the token: no lookup, but a removal only takes effect when the token expires, and business data moves into the identity provider.
- Split (broad role in the token, memberships in Postgres): role information in two places for little gain.

**Where the checks run**
- In the API code only: a hook checks membership and every query filters by `customer_id`. Clear and testable, but one forgotten filter leaks data.
- In Postgres only, with row-level security: a forgotten filter can't leak, but errors become empty results and pooling needs care.
- Both.

## Decision

- **Callers** are customer employees and internal staff who may look after several customers. Machine callers are later work.
- **The customer is in the URL**: `/customer/:customer_id/shipment`, `/customer/:customer_id/shipment/:id`, and `/customer/:customer_id/shipment/:id/emissions`.
- **404 or 403:** a caller who cannot see the customer or the resource at all gets 404, so the response never confirms it exists. A caller who can see it but may not do the action gets 403.
- **Authentication** uses an external OpenID Connect identity provider (Keycloak in docker-compose). The API verifies the token in one Fastify hook and reads the user id from it. The token says who you are, never what you may see.
- **Memberships** live in Postgres (`customer_membership`: user id, customer id, role), checked on every request. Roles start as `viewer` and `editor`.
- **Checks run in both layers.** The API hook gives the clear 404 and 403 answers and every query filters by `customer_id`. Postgres row-level security underneath hides other customers' rows even if a query forgets the filter. The customer is set with `SET LOCAL` inside each transaction (never a plain `SET`, which leaks through the connection pool), the API connects as a role that does not own the tables, and the tables use `FORCE ROW LEVEL SECURITY`. With no customer set, nothing is visible.
- **Permissions, not roles:** each route declares the permission it needs (`shipment.read`, `shipment.create`). One map gives each role its permissions, and one function, `isAllowed(caller, permission, customer_id)`, makes every decision. A route that declares no permission fails at startup or in a test.
- **Plans:** a customer's plan (what the account has paid for) is stored on the customer in Postgres, and one map gives each plan its features and limits. `isAllowed()` allows a request only if the role grants the permission **and** the plan includes the feature. The two refusals are both 403 with different codes (`missing_permission`, `plan_does_not_include`) so the web app can say "ask your admin" or "upgrade your plan". A limit (such as shipments per month) is checked by counting and inserting in one transaction.
- **Sharing** (access that doesn't come from membership) starts with a grants table plus revocable share links behind `isAllowed()`, and later migrates to relationship-based authorization (the Zanzibar model, with OpenFGA or SpiceDB) as a study case.

**Slice 1 builds only this:** the final URLs, and every query filtered by the `customer_id` from the URL, so another customer's shipment returns 404. There is no sign-in, no memberships table and no `isAllowed()` yet. The web app's customer picker chooses which URL to call.

## Consequences

- Adding sign-in later adds a hook in front of the routes. The routes, their schemas and the customer filter in every query stay as they are.
- In slice 1 anyone who can reach the API can use any customer's URLs. That is acceptable for a local learning setup and must not be deployed.
- Membership changes and plan changes take effect on the next request, at the cost of one lookup per request (cacheable if it ever matters).
- Row-level security is the trickiest part: the pool, the table owner, and debugging empty results. Every route needs a test that another customer gets 404, and the role-by-route permission matrix needs a test too.
- Because every decision goes through `isAllowed()`, moving sharing to a relationship-based service later changes `isAllowed()`, not the routes. Its tuples would have to be kept in step with Postgres, for example through the outbox, and "list everything this user can see, paged" becomes the hard query.
- ADR 0006 and older issues name routes without the customer prefix (`/shipment/:id/emissions`); they mean the routes above.
- Revisit for machine callers (API keys or client credentials), and if roles or sharing rules start to depend on attributes such as region, where a policy engine (Cedar, OPA) may fit.
