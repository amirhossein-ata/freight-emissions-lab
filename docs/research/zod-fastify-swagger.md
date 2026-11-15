# Research: one source of truth for Zod, Fastify validation, and Swagger

Issue #9. Researched 2026-11-15 against npm, GitHub repositories, release notes, and official docs. This note compares options; it does not pick one (that is issue #10).

## Summary

The goal: write each request and response shape once, as a Zod schema, and get from it (1) runtime validation of requests and responses in Fastify, (2) TypeScript types in the route handler, and (3) an OpenAPI document (a machine-readable description of the API) that Swagger UI renders as interactive docs.

Some Fastify background. Fastify routes accept a `schema` object (`body`, `querystring`, `params`, `headers`, `response`). By default Fastify expects JSON Schema there, validates input with Ajv (a JSON Schema validator), and serializes output with fast-json-stringify. Two hooks change that: a **validator compiler** and a **serializer compiler** (functions that turn a route's schema into a validate or serialize function), so you can plug Zod in. A **type provider** is a TypeScript-only feature that teaches Fastify how to infer handler types (`req.body`, `reply.send`) from whatever you put in `schema`. `@fastify/swagger` walks every registered route's `schema` and builds the OpenAPI document; its `transform` option lets a library convert Zod schemas to JSON Schema on the way. `@fastify/swagger-ui` serves Swagger UI on top of that document.

Current versions: Fastify 5.12.8 (2026-11-02), Zod 4.6.7 (2026-10-12). Every option below targets Fastify 5 and Zod 4.

| Option | What it is | Latest release | Maintenance signal | Fastify / Zod support | Validation runs with | OpenAPI metadata style |
|---|---|---|---|---|---|---|
| `@fastify/type-provider-zod` | Official Fastify-organization fork of the community package below | 1.0.3 (2026-10-25) | New (first release 2026-04-19); listed in Fastify's own Type Providers docs; about 66 thousand weekly downloads | Fastify `^5.5.0`, Zod `>=4.2.0` | Zod | `.describe()` and `.meta()`, schema ids through `z.globalRegistry` |
| `fastify-type-provider-zod` | The original community type provider (turkerdev) | 7.0.0 (2026-06-24) | Active (commits 2026-11-08); about 2 million weekly downloads; 75 open issues; maintainer says it will keep going alongside the fork | Fastify `^5.5.0`, Zod `>=4.1.5` (README says 4.2+ for v7) | Zod | Same as above (identical API) |
| `fastify-zod-openapi` + `zod-openapi` | Type provider built on the `zod-openapi` document generator (samchungy) | 5.7.0 (2026-07-20); `zod-openapi` 6.0.2 (2026-08-31) | Active, single main maintainer; about 106 thousand weekly downloads; 11 open issues | Fastify `5`, Zod `^3.25.74 \|\| ^4`; pins `zod-openapi ^5.4.0`, not the newer 6.x | Zod | `.meta({ description, example, id })`, richer OpenAPI-specific options (`param`, `header`, `override`, response `content` objects) |
| Zod's built-in `z.toJSONSchema()` with plain Fastify | No extra library: convert Zod to JSON Schema yourself and give it to Fastify | Part of Zod 4 | Maintained by Zod itself | Any Fastify 5 | Ajv (Zod does not run) | Whatever `.meta()` / `.describe()` puts in the JSON Schema |
| `@fastify/swagger` + `@fastify/swagger-ui` | The document generator and UI that all options above plug into | 9.9.4 (2026-11-13) and 6.1.4 (2026-11-14) | Official Fastify plugins, released every few weeks | swagger 9.x and swagger-ui 5.x/6.x require Fastify 5 | not applicable | Generates OpenAPI 3.0, 3.1, or 3.2 |

Also seen, and why they are side notes:

- `zod-to-json-schema`: deprecated by its author in November 2025 because Zod 4 has `z.toJSONSchema()` built in. Do not start with it.
- `@asteasolutions/zod-to-openapi` 9.1.0 (2026-07-19): a popular registry-style OpenAPI generator for Zod 4, but it has no Fastify integration, so you would wire validation and document generation separately. Useful for framework-free document generation, not for this question.
- `@fastify/type-provider-typebox` and `@fastify/type-provider-json-schema-to-ts`: official, but they replace Zod as the schema language, so they do not meet the "Zod as source of truth" goal.

All three Zod-based options (the first three rows) were installed together and run in a scratch project on 2026-11-15 with Fastify 5.12.8 and Zod 4.6.7: each type-checked, returned 201 for a valid body and 400 for an invalid one, and produced an OpenAPI path entry.

## Minimal examples

All examples use the same shipment route so they are easy to compare. `app.inject()` is Fastify's built-in way to send a fake request without opening a port (handy in tests).

### 1. `@fastify/type-provider-zod` (or `fastify-type-provider-zod`)

The two packages have the same API; only the import path changes.

```ts
import Fastify from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { z } from 'zod';
import {
  type ZodTypeProvider,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from '@fastify/type-provider-zod'; // or 'fastify-type-provider-zod'

const app = Fastify().withTypeProvider<ZodTypeProvider>();
app.setValidatorCompiler(validatorCompiler);   // Zod validates requests
app.setSerializerCompiler(serializerCompiler); // Zod checks responses

await app.register(swagger, {
  openapi: { info: { title: 'Freight Emissions API', version: '0.1.0' } },
  transform: jsonSchemaTransform, // turns Zod schemas into JSON Schema for the document
});
await app.register(swaggerUi, { routePrefix: '/docs' }); // Swagger UI at /docs

const CreateShipment = z.object({
  origin: z.string().length(5).describe('Origin location code'),
  destination: z.string().length(5),
  weightKg: z.number().positive(),
});
const Shipment = CreateShipment.extend({ id: z.uuid() });

app.post('/shipments', {
  schema: { body: CreateShipment, response: { 201: Shipment } },
}, async (req, reply) => {
  // req.body is typed as z.output<typeof CreateShipment>
  return reply.code(201).send({ ...req.body, id: crypto.randomUUID() });
});
```

To make a schema a named, reusable component in the document, register it: `z.globalRegistry.add(Shipment, { id: 'Shipment' })`.

### 2. `fastify-zod-openapi`

```ts
import Fastify from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { z } from 'zod';
import {
  type FastifyZodOpenApiSchema,
  type FastifyZodOpenApiTypeProvider,
  fastifyZodOpenApiPlugin,
  fastifyZodOpenApiTransformers,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-zod-openapi';

const app = Fastify().withTypeProvider<FastifyZodOpenApiTypeProvider>();
app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

await app.register(fastifyZodOpenApiPlugin); // collects components across routes
await app.register(swagger, {
  openapi: { openapi: '3.1.0', info: { title: 'Freight Emissions API', version: '0.1.0' } },
  ...fastifyZodOpenApiTransformers, // spreads in `transform` and `transformObject`
});
await app.register(swaggerUi, { routePrefix: '/docs' });

const CreateShipment = z.object({
  origin: z.string().length(5).meta({ description: 'Origin location code', example: 'CNSHA' }),
  destination: z.string().length(5),
  weightKg: z.number().positive(),
});
// `id` in .meta() makes this a named component, referenced from every route that uses it
const Shipment = CreateShipment.extend({ id: z.uuid() }).meta({ id: 'Shipment' });

app.post('/shipments', {
  schema: { body: CreateShipment, response: { 201: Shipment } } satisfies FastifyZodOpenApiSchema,
}, async (req, reply) => {
  return reply.code(201).send({ ...req.body, id: crypto.randomUUID() });
});
```

### 3. Zod's `z.toJSONSchema()` with plain Fastify

No Zod integration package. Zod only produces JSON Schema and types; Fastify's default Ajv validator does the checking.

```ts
import Fastify from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { z } from 'zod';

const app = Fastify();
await app.register(swagger, { openapi: { info: { title: 'Freight Emissions API', version: '0.1.0' } } });
await app.register(swaggerUi, { routePrefix: '/docs' });

const CreateShipment = z.object({
  origin: z.string().length(5),
  destination: z.string().length(5),
  weightKg: z.number().positive(),
});
type CreateShipment = z.infer<typeof CreateShipment>;

app.post<{ Body: CreateShipment }>('/shipments', { // type passed by hand, not inferred
  schema: { body: z.toJSONSchema(CreateShipment, { target: 'draft-07' }) },
}, async (req, reply) => reply.code(201).send({ ...req.body, id: crypto.randomUUID() }));
```

## Caveats

- **Two packages with the same API.** `@fastify/type-provider-zod` is a fork of `fastify-type-provider-zod`, published under the Fastify organization in April 2026. The community package is far more widely used and still active; its maintainer said in issue #251 that they intend to keep maintaining it and pull improvements from the fork. It is not yet clear which one the ecosystem will settle on. Switching between them is a one-line import change.
- **Response types use the output side.** From `fastify-type-provider-zod` 7 (and in the official fork), response serialization uses Zod's `.encode()` and types responses as `z.output<T>`, not `z.input<T>`. This matters only if a response schema uses transforms or codecs.
- **Known open bugs in the type provider:** issue #306 (content-type-specific responses lose fields in the document transform) and issues #244 and #247 (problems generating docs for `params` and `querystring` in some setups). Worth checking before relying on those features.
- **`fastify-zod-openapi` lags its own engine.** It depends on `zod-openapi ^5.4.0`, while `zod-openapi` 6 (June 2026) added OpenAPI 3.2 and dropped Zod 3. A fresh install pulls `zod-openapi` 5.4.6 as a nested dependency. Works today, but a version mismatch to watch. It also has one main maintainer.
- **Plain `z.toJSONSchema()` is not really "Zod validation".** Anything that cannot be expressed in JSON Schema is dropped or throws: `.refine()`, `.transform()`, `z.date()`, `bigint`, `map`, `set`, custom types. Zod's docs list these as "unrepresentable" (the default is to throw). Ajv and Zod can also disagree at the edges (for example coercion and default values), and the handler type is not inferred from the schema; you pass it as a generic yourself.
- **OpenAPI version.** `@fastify/swagger` defaults to OpenAPI 3.0 and can emit 3.1 or 3.2 if you set `openapi: '3.1.0'`. Zod's JSON Schema output defaults to JSON Schema draft 2020-12, which lines up with OpenAPI 3.1; the libraries handle the conversion for you, but if you see odd schemas in Swagger UI, check this setting first.
- **Registration order.** `@fastify/swagger` only documents routes registered after it (or inside `app.after()`), so register it before your routes.

## Links

- Fastify Type Providers docs: https://fastify.dev/docs/latest/Reference/Type-Providers/
- Fastify Validation and Serialization docs: https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/
- `@fastify/type-provider-zod`: https://github.com/fastify/fastify-type-provider-zod and https://www.npmjs.com/package/@fastify/type-provider-zod
- `fastify-type-provider-zod`: https://github.com/turkerdev/fastify-type-provider-zod (release 7.0.0: https://github.com/turkerdev/fastify-type-provider-zod/releases/tag/7.0.0; future-of-repo discussion: https://github.com/turkerdev/fastify-type-provider-zod/issues/251)
- `fastify-zod-openapi`: https://github.com/samchungy/fastify-zod-openapi
- `zod-openapi`: https://github.com/samchungy/zod-openapi (6.0.0 notes: https://github.com/samchungy/zod-openapi/releases/tag/zod-openapi%406.0.0)
- `@fastify/swagger` (compatibility table, `transform`, dynamic mode): https://github.com/fastify/fastify-swagger
- `@fastify/swagger-ui`: https://github.com/fastify/fastify-swagger-ui
- Zod JSON Schema docs: https://zod.dev/json-schema
- `zod-to-json-schema` deprecation notice: https://github.com/StefanTerdell/zod-to-json-schema
- `@asteasolutions/zod-to-openapi`: https://github.com/asteasolutions/zod-to-openapi
