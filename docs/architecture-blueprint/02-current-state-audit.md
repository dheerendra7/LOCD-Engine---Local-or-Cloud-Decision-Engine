# 02 — Current-state architecture audit

**Audit baseline:** main commit 14bf5ae4f00b291d98027f2a95d8717e90ea70a6, inspected on 3 December 2026. The planning branch began from the same commit.

This document describes what exists in source. It does not treat roadmap language or a passing CI run as proof of production readiness.

## 1. Repository shape

The repository is already a JavaScript modular monolith with a Node.js HTTP entry point, a browser-served console, a separate optional state-service process and domain packages.

### Applications
- apps/api/src/server.js — main HTTP API, dependency composition, authentication, rate limiting, idempotency, route handlers, execution admission, status and static web serving. It is 2,329 lines and therefore carries too many application and transport responsibilities in one file.
- apps/state-service/src/server.js — optional private HTTP state service backed by SQLite, exposing telemetry, policies and coordination operations.
- apps/web/index.html, styles.css and app.js — public website plus authenticated console. The main files are large (approximately 80 KB HTML, 127 KB CSS and 111 KB JavaScript); workspace-home.js and workspace-home.css are additional focused files.
- packages/cli — dependency-free CLI wrapper.
- packages/sdk — JavaScript API client.

### Domain and infrastructure packages
- core — request normalization, hard constraint evaluation, scoring, ranking and explanation.
- policy — built-in profiles and workload-aware rule resolution.
- policy-store — tenant custom policy storage and version history.
- planner — hybrid stage validation.
- execution — adapter registry, dry-run adapter, sequential plan executor and signed-plan authorization.
- adapters and registry — normalized target adapters and registry.
- providers — OpenAI-compatible, native Anthropic and native Ollama provider adapters/config loading.
- tenancy and auth — tenant normalization, credential-derived tenant context and API-key scope checks.
- costing, calibration and reliability — estimates, outcome-based calibration and SLO calculations.
- probing and resilience — probe scheduling and tenant-scoped circuit-breaker state.
- coordination and runtime — shared-state contract consumers, rate limiting and idempotency.
- telemetry and observability — decision metadata storage and structured, redacting logs.
- sqlite, postgres, state-client and state-contract — alternative persistence and state-service clients/contracts.

## 2. Current request flow

~~~mermaid
flowchart TD
  Client[Browser / SDK / CLI / Service] --> API[Node HTTP API]
  API --> Auth[API-key authentication and scope]
  Auth --> Tenant[Credential-derived tenant context]
  Tenant --> Routes[HTTP route handlers]
  Routes --> Core[Decision core]
  Core --> Policy[Policy resolver]
  Core --> Registry[Tenant target registry]
  Routes --> Planner[Hybrid planner]
  Routes --> Executor[Execution boundary]
  Executor --> Providers[Configured provider adapters]
  Routes --> Stores[Telemetry / policy / coordination stores]
  Registry --> Probes[Probe scheduler]
  Probes --> Providers
  Stores --> SQLite[SQLite]
  Stores --> Postgres[PostgreSQL]
  Stores --> StateService[Optional HTTP State Service]
  API --> Web[Same-origin static console]
~~~

The decision core itself is isolated from HTTP and database packages. The API composes the dependencies around it.

## 3. Implemented decision behaviour

The current core documents and tests the following sequence:

1. Validate and normalize the request.
2. Resolve policy profiles and rules.
3. Normalize candidate signals.
4. Apply availability, capability, latency, cost, region, privacy and freshness checks.
5. Reject candidates that violate hard constraints.
6. Score eligible candidates using soft factors such as privacy fit, latency, cost, capacity and reliability.
7. Apply deterministic tie-breaking.
8. Return the winner, confidence, reasons, alternatives and rejected candidates.

The core preserves unknown estimates as null rather than treating missing cost or latency as zero. Relative cost/latency scoring is used only when the eligible set has enough known, distinct values. These are important invariants to preserve.

Source: packages/core/src/engine.js and docs/architecture.md.

## 4. Current HTTP surface

The main API currently provides:

| Surface | Current routes |
| --- | --- |
| Health and capabilities | GET /health, /ready, /capabilities |
| Placement | POST /v1/decide |
| Hybrid planning | POST /v1/hybrid-plan |
| Execution | POST /v1/execute |
| Targets | GET/POST /v1/targets; POST probe and heartbeat; DELETE target |
| Policies | GET/POST/PUT/DELETE /v1/policies; history, rollback and simulation |
| Feedback | POST /v1/outcomes |
| Activity | GET /v1/decisions and /v1/metrics |
| Reliability | GET /v1/reliability |
| Calibration | GET /v1/calibration |
| Runtime | GET /v1/status |

The OpenAPI description is in docs/openapi.yaml; docs/api.md describes behaviour. The current contract test checks a narrow OpenAPI structural invariant; it is not a full generated client or complete schema-conformance suite.

## 5. Current state and persistence

The main bootstrap selects backends in this order:

1. LOCD_DATABASE_URL — PostgreSQL stores for decision telemetry, policies, coordination and target snapshots.
2. LOCD_STATE_DB_FILE — SQLite telemetry, policy and coordination stores; target persistence can separately use LOCD_TARGETS_FILE.
3. LOCD_STATE_SERVICE_URL — remote HTTP state stores for telemetry, policy and coordination.
4. Optional individual file/in-memory fallbacks — telemetry, policies and target snapshots may be configured independently; otherwise process-local stores are used.

LOCD_COORDINATION_URL can select a remote coordination-only service when the combined state service is not configured.

The PostgreSQL implementation creates tenant-qualified decision, policy and target tables plus a coordination key/value table. It uses parameterized queries, transactions, advisory locks for migrations and selected policy/counter operations, and a bounded client pool.

The SQLite implementation is durable on its host and shares state among processes that access the same database file. It is not a network database. The HTTP State Service centralizes state but its own documentation explicitly says it is a single authority, not a highly available distributed database.

## 6. Current authentication and isolation

- API keys are loaded from LOCD_API_KEY or LOCD_API_KEYS_JSON.
- Scoped credentials map to a fixed tenantId and scopes.
- Tenant identity is derived from the successfully matched credential, not the request body.
- Secret comparison uses a timing-safe comparison.
- Existing scopes include read, decide, telemetry, targets, execute and admin.
- Most state contracts and the Postgres/SQLite records are tenant-scoped.
- The legacy single key is treated as an admin credential.
- When no credentials are configured, the current authorizer allows admin-style access; deployment reporting identifies authentication as disabled. Production must not expose such a configuration.

This is an API-key service-tenant model, not a complete human identity or organisation membership system. There is no full account lifecycle, SSO/OIDC, member invitation, role management, API-key lifecycle UI, SCIM or billing identity model in this baseline.

## 7. Current provider and execution model

Provider configuration is loaded server-side from LOCD_PROVIDERS_FILE. Configurations refer to environment variable names for API keys; credentials are not placed in normal target snapshots or telemetry.

The current provider set includes:
- OpenAI-compatible HTTP endpoints.
- Native Anthropic.
- Native Ollama.

Providers can expose target snapshots, health probes and live execution methods. Remote HTTP is rejected by default by the provider URL validator; localhost/loopback HTTP is allowed for local use, with insecure remote HTTP requiring explicit configuration.

The hybrid planner validates a list of stages and requires at least two distinct targets. The executor processes the plan sequentially in the API request lifecycle. It supports timeouts, AbortSignal propagation, fail-fast or continue-on-failure behaviour and metadata receipts. This is not yet a durable asynchronous job queue with worker recovery, persisted attempt state or cross-request job tracking.

Live execution is gated. It requires the feature flag, an execute/admin scope, enabled rate limiting, a signed authorization and single-use token claim. The API re-evaluates the plan against current registered tenant targets and circuit-breaker state before dispatch. Request-scoped simulation targets cannot authorize live execution.

## 8. Current console and developer experience

The API process serves the public site and console assets from the same origin. The browser uses the same-origin API and keeps the entered API key in JavaScript memory rather than local storage.

Current console areas include:
- Workspace overview.
- Decision Studio.
- Infrastructure target registry.
- Policy workbench, history and simulation.
- Hybrid planner and dry-run execution.
- Reliability and decision activity.
- System and access diagnostics.
- API Lab with a limited reviewed endpoint catalogue.

The main web application is still largely a single large script and page. It should be split by feature and boundary without changing its plain-JavaScript direction.

## 9. Current deployment and CI

- package.json requires Node >=22.16.0 and <25.0.0.
- CI tests Node 22 and 24, installs dependencies, runs node:test, syntax lint, API smoke and decision benchmark checks with PostgreSQL 17 available for integration tests.
- Docker uses a pinned Node 24 Alpine image and runs as the unprivileged node user.
- Docker Compose provides a named data volume for the SQLite reference mode.
- render.yaml currently describes one Free web service, one instance, an ephemeral filesystem, free-preview profile, strict production safety disabled and live execution disabled. The checked-in blueprint does not provision a managed database.

A successful main CI run on the baseline is useful code evidence. It does not prove real provider credentials, network reachability, durability, backup recovery, concurrency under production load or tenant isolation under adversarial traffic.

## 10. Verified gaps to resolve

| Gap | Evidence / consequence | Target response |
| --- | --- | --- |
| Monolithic HTTP composition | Route logic, auth, orchestration and dependency setup are concentrated in server.js | Split transport, application services and composition root |
| Large frontend bundle | Main app.js/index.html/styles.css hold most console code | Feature-based ES modules and page-level boundaries |
| No human identity layer | API key maps directly to tenant | Add users, organisations, workspaces, membership and sessions |
| Basic service credential lifecycle | Env-backed keys; no complete issue/revoke/rotate experience | Persist key metadata and hash secrets; secrets shown once |
| Synchronous execution | executePlan runs in the request lifecycle | Add durable job model and worker process |
| Static provider configuration | Providers loaded from server-side config file | Add safe connector lifecycle and secret references |
| Limited integrations | Existing provider adapters cover three inference protocols | Add adapters based on confirmed product demand |
| No complete audit plane | Structured request logs and decision receipts exist; admin audit lifecycle is incomplete | Append-only audit events |
| No metered billing ledger | Estimated and reported cost signals exist; billing reconciliation does not | Separate estimates from actual usage and invoices |
| Limited distributed telemetry | Structured JSON logs and reliability views exist | Add metrics, traces, alerting and retention controls |
| Preview deployment | Render Free has no durable filesystem/database in blueprint | Production topology with managed durable services |
| Hybrid orchestration limits | Sequential stages, not a durable DAG/workflow engine | Versioned DAG and durable state machine after initial async jobs |

## 11. Audit conclusion

Preserve the core and existing contracts. The main transformation is around them: first-class identity and tenancy, connector lifecycle, durable execution orchestration, audit/usage systems, clear API/frontend modules and production operations.

The next design should not assume that every existing package must become a separate service. The default target is a modular monolith with independently runnable API and worker processes, backed by shared durable infrastructure.
