# 08 — Infrastructure, reliability and operations

**Status:** Proposed production operating model. The checked-in Render Free Preview remains a preview and is not changed here.

## 1. Deployment profiles

Support distinct, explicitly named profiles.

| Profile | Purpose | Expected state guarantees |
| --- | --- | --- |
| Local development | Developer laptop and fake providers | Disposable state; never production data |
| CI/test | Reproducible automated tests | Isolated test database and deterministic fake adapters |
| Preview | Public/demo/evaluation environment | No customer-critical data; live execution disabled |
| Staging | Production-like validation | Durable database, test secrets, realistic network and job tests |
| Production self-hosted | Customer-operated deployment | Customer-managed database, secrets, backups and upgrades |
| Managed production | LOCD-operated service | Managed identity, database, workers, monitoring, support and restore |

A profile is a configuration contract, not a visual badge. Its actual storage, identity, execution and security capabilities must be detected at startup and reported through safe status endpoints.

## 2. Proposed production topology

~~~mermaid
flowchart TB
  Internet[Users and SDK clients] --> Edge[DNS / TLS / WAF / rate protection]
  Edge --> Web[Console and API load balancer]
  Web --> API1[Stateless API replicas]
  API1 --> PG[(Managed PostgreSQL)]
  API1 --> Secrets[Secret manager]
  API1 --> Outbox[Transactional outbox]
  Outbox --> Dispatch[Outbox dispatcher]
  Dispatch --> Queue[Durable queue or DB-backed claim]
  Queue --> W1[Worker pool: region A]
  Queue --> W2[Worker pool: region B]
  W1 --> Secrets
  W2 --> Secrets
  W1 --> Targets[Approved local/private/cloud targets]
  W2 --> Targets
  Scheduler[Leased probe and maintenance scheduler] --> PG
  Scheduler --> Targets
  API1 --> Telemetry[Logs / metrics / traces]
  W1 --> Telemetry
  W2 --> Telemetry
~~~

One logical PostgreSQL database is the system of record for organisation state, policies, targets, decisions, jobs, attempts, audit, usage, outbox and durable idempotency. Workers and API instances share it through least-privilege connections. A queue transports work but does not replace the database record.

## 3. Database choice and operational boundary

PostgreSQL is the proposed primary production store because the current repository already has a Postgres adapter for telemetry, versioned policies, coordination and target snapshots.

Production requirements:
- Managed PostgreSQL with automated backups and point-in-time recovery.
- TLS and private networking where supported.
- Least-privilege application roles and separate migration role.
- Bounded connection pools across all API, worker and scheduler instances.
- Migration lock and expand/contract schema changes.
- Connection, replication, storage and lock monitoring.
- Restore procedure tested at the intended recovery objectives.

SQLite remains appropriate for local development, a single-host self-hosted install or a carefully validated small deployment on durable storage. It must not be described as a multi-host network database.

The HTTP State Service is a useful reference for shared state and coordination. Its own architecture is a single authority, so it is not a substitute for a highly available managed data tier.

Redis or another cache may be introduced for a measured cache/rate-limit need. It should not become a required source of truth for jobs, policies or audit unless its durability and failure semantics are deliberately designed.

## 4. API, worker and scheduler operations

### API service
- Stateless application replicas.
- Same-origin console/API where appropriate.
- Authentication and rate limits before tenant data access.
- Bounded body size, request/header/keep-alive timeouts and per-route budgets.
- Readiness checks against the dependencies required to serve traffic.
- Graceful shutdown stops accepting new requests and drains in-flight work.

### Worker service
- Separate process role; no public browser surface.
- Concurrency limits per organisation, connector, region and provider.
- Fenced leases and worker heartbeat.
- Per-job and per-step deadline.
- Graceful drain: stop claiming jobs, finish or checkpoint safe work, release/expire leases.
- Shutdown/restart tests proving a job is not silently lost.
- Provider secrets are resolved only for the active job.

### Scheduler
- One active owner or fenced leases for each scheduling partition.
- Jittered probe schedule and bounded parallelism.
- Skip probes for disabled connectors or open circuits where appropriate.
- Separate probe budgets from execution budgets.
- Persist probe observations and freshness, not fabricated defaults.

## 5. Health and readiness

Keep distinct signals:

- Liveness: process is alive and its event loop can respond.
- Readiness: required stores and critical internal dependencies are usable.
- Capabilities: safe description of configured storage, execution and deployment controls.
- Production-readiness report: blockers, warnings and actions based on actual detected configuration.

A 200 from readiness must not mean production-certified. The current readiness implementation exercises default-tenant stores; future readiness should validate the actual shared dependency path and the capabilities required by the configured deployment profile without enumerating customer secrets or tenant data.

## 6. Observability design

The repository currently has structured JSON request logs, request IDs, decision IDs, secret redaction and reliability views. Extend it with standard metrics and traces.

### Metrics
- API request count, status and latency by bounded route labels.
- Decision latency and no-route rate.
- Eligible/rejected candidate counts and rejection categories.
- Target freshness and probe success/failure.
- Provider request latency, timeout and error class.
- Job queue depth/age, active workers, attempt count, retry rate and terminal outcome.
- Database connection pool, query latency, locks and storage.
- Tenant/provider quota consumption and budget rejection.

Never use raw tenant IDs, user IDs, prompts or unbounded target IDs as metric labels. They can create high cardinality and leak metadata.

### Traces
Use OpenTelemetry-compatible spans for:
- inbound HTTP request;
- authentication and tenant context resolution;
- policy resolution;
- target snapshot retrieval;
- core decision evaluation;
- job creation and queue dispatch;
- worker lease and execution attempt;
- provider probe/dispatch;
- persistence and outcome feedback.

Propagate trace context across API, dispatcher and worker. Record safe IDs, duration and error class, not request payloads or credentials.

### Logs
Continue structured JSON logs. Keep log fields bounded, redact secrets recursively and avoid raw workload bodies. Use stable error classes and include request/decision/job/attempt IDs where safe.

## 7. Reliability objectives and error budgets

The current code has a configurable reliability SLO evaluator with a default 0.999 availability target. This is an evaluator setting, not evidence of a contractual 99.9% service guarantee.

Before publishing an SLO:
1. Define the user-visible good event and bad event.
2. Define the measurement window and exclusions.
3. Include API and execution paths separately where appropriate.
4. Instrument the metric and prove its completeness.
5. Load test the relevant path.
6. Set an objective that the deployment can actually meet.
7. Document the customer tier and support response.

Suggested indicators:
- Decision API success and p95/p99 latency.
- Job acceptance success and queue delay.
- Execution completion/failure/uncertain rate.
- Provider probe freshness.
- Database availability and connection saturation.
- Recovery time after deploy or dependency loss.

RTO and RPO must be selected from the service tier and backup design, not invented in code comments.

## 8. Backup and restore

- Automated database backups and point-in-time recovery.
- Periodic logical exports for portability.
- Restore exercises in an isolated environment.
- Verify migrations, foreign keys, ownership boundaries and pending jobs after restore.
- Preserve signing-key rotation and secret references so restored records remain usable.
- Keep backups outside the database's failure domain and apply encryption and access control.
- Document who may restore, who approves destructive rollback and how tenant data is validated.

A backup that has never been restored is not a verified recovery plan.

## 9. CI/CD and release management

Recommended pipeline:
1. Formatting/static checks and dependency audit.
2. Unit tests for pure domain packages.
3. Repository and service integration tests against PostgreSQL.
4. Tenant isolation and authorisation tests.
5. API/OpenAPI schema validation and contract tests.
6. Provider adapter tests with fakes and safe sandbox tests.
7. Browser E2E and accessibility checks.
8. Load/benchmark checks with stable non-flaky thresholds based on a controlled runner.
9. Build immutable artifact and generate SBOM/provenance where supported.
10. Deploy to staging, run smoke and migration checks, then promote to production.
11. Canary/blue-green or rolling rollout with automatic rollback criteria.

Database migrations must use expand/contract: add compatible schema, deploy code that supports both shapes, backfill, switch writes/reads, then remove old fields only after all old application versions are gone.

## 10. Security and operational controls

- TLS for public and service-to-service traffic.
- Private DB and secret-manager access.
- WAF or edge protections appropriate to the public deployment.
- Per-tenant request and execution budgets.
- Per-provider concurrency and spend limits.
- Dependency and container image scanning.
- Secret rotation and incident revocation process.
- Incident response, provider outage, data restore and key compromise runbooks.
- Deploy rollback and schema forward-fix guidance.
- Audit access to production and customer support tooling.

## 11. Current Render boundary

The current render.yaml selects a single Free instance in Singapore, free-preview deployment profile, strict production safety disabled and live execution disabled. It provisions no managed PostgreSQL database or persistent disk. This is appropriate only as a public evaluation preview.

Do not enable live execution or customer-critical persistence on that profile. A production deployment must attach a durable database and backup strategy, move to an appropriate compute tier, enable strict production safeguards, validate a custom domain/TLS, configure monitoring and prove restore and worker recovery. This blueprint does not make those changes.

## 12. Runbooks required before production

- API or database unavailable.
- Provider outage and circuit-breaker open.
- Queue backlog and stuck job lease.
- Uncertain provider outcome after timeout.
- Connector credential expiry/rotation.
- Tenant credential compromised.
- Excess usage or spend budget breach.
- Migration failure and rollback.
- Database backup restore.
- Worker crash/deploy while running a job.
- Data export/deletion request.
