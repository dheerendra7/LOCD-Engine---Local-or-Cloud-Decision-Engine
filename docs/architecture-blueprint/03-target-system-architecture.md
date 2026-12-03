# 03 — Target system architecture

**Status:** Proposed reference architecture. It is not implemented by this document.

## 1. Recommended architecture shape

Build LOCD first as a **modular monolith with distinct runtime roles**:

- API/control-plane process for authenticated configuration, decisions, status and job submission.
- Worker process for durable execution and provider calls.
- Scheduler process or leased scheduler role for probes, refresh and maintenance.
- One shared managed PostgreSQL system of record.
- A durable dispatch mechanism based on a transactional outbox. PostgreSQL-backed claiming is acceptable for the first production release; a managed queue can replace the transport behind the same contract when measured scale requires it.
- Separate secret-management and telemetry integrations.

The API and worker can initially use the same repository, language, packages and release version. They must have different responsibilities and deployment scaling controls. This avoids premature microservices while keeping long-running provider work out of the HTTP request lifecycle.

Do not split the deterministic decision core into a network microservice. It is a library with a stable contract and should remain callable in-process for low latency and deterministic tests.

## 2. Logical system context

~~~mermaid
flowchart LR
  Dev[Developer application] --> API[LOCD API]
  Console[LOCD Console] --> API
  CLI[LOCD CLI and SDK] --> API
  Admin[Workspace administrator] --> Console
  API --> Decision[Placement decision service]
  API --> Control[Control-plane services]
  API --> Jobs[Execution job service]
  Control --> Connectors[Connector and target management]
  Control --> Policy[Policy management]
  Decision --> Core[Deterministic placement core]
  Decision --> Telemetry[Decision and outcome records]
  Jobs --> Queue[Durable job and outbox]
  Queue --> Worker[Execution workers]
  Worker --> Adapter[Execution adapter contracts]
  Adapter --> Local[Local / private runtime]
  Adapter --> Cloud[Cloud provider APIs]
  Connectors --> Probe[Probe and inventory scheduler]
  Probe --> Local
  Probe --> Cloud
  API --> Data[(PostgreSQL)]
  Worker --> Data
  Control --> Secrets[Secret manager]
  Worker --> Secrets
  API --> Obs[Logs / metrics / traces]
  Worker --> Obs
~~~

## 3. Plane separation

### 3.1 Experience plane

Owns the public site, authenticated workspace console, SDK and CLI. It presents state returned by the API; it does not decide routes, infer tenant identity or hold long-lived provider credentials.

### 3.2 Control plane

Owns organisation and workspace configuration, identity, membership, service credentials, environments, provider connections, target registration, policy versions, approvals, usage controls and audit history.

The control plane answers:
- Who is making this request?
- Which organisation and workspace does the caller belong to?
- Which destinations may this workspace use?
- Which policies apply?
- Which connectors and secrets are configured?
- Who changed the policy or infrastructure configuration?

### 3.3 Decision plane

Owns request normalization, policy resolution, target eligibility, scoring, explanation and decision persistence.

The decision plane must be stateless from the perspective of an API instance. It reads current tenant-scoped snapshots and policies from repositories, calls the pure core, and writes decision metadata. It must not make provider execution calls as a side effect of deciding.

### 3.4 Execution data plane

Owns accepted execution jobs, worker leases, step attempts, provider calls, cancellation, retries, receipts and usage observations.

Workers should run as close as practical to the infrastructure they dispatch to. A workload that must remain in a private region should not be copied to a central worker in another geography simply because that worker is easier to operate. Worker placement and payload transit are part of the policy decision.

## 4. Component responsibilities

| Component | Owns | Must not own |
| --- | --- | --- |
| HTTP/API layer | Transport, request validation, status codes, auth middleware, rate limiting | Routing rules or SQL details |
| Identity and access | Sessions, principals, roles, scopes, credential lifecycle | Provider execution |
| Tenant context | Immutable organisation/workspace/environment context | Trusting tenant IDs supplied in payload |
| Connector manager | Connection config, secret references, connection tests | Decision scoring |
| Target inventory | Normalized target snapshots and freshness metadata | Secret values |
| Policy service | Policy validation, versions, rollout and simulation | Provider transport |
| Decision service | Orchestration of inputs, repositories, core and decision event | Direct provider calls |
| Core engine | Pure eligibility, scoring, tie-breaking and explanation | HTTP, SQL, secrets, network |
| Job service | Job state machine, idempotency, dispatch and cancellation | Vendor-specific protocol |
| Worker runtime | Leases, deadlines, attempt lifecycle and adapter invocation | Policy authoring |
| Provider adapter | Vendor protocol, health probe, normalized capabilities and dispatch | Tenant authorization or routing policy |
| Repositories | Tenant-scoped persistence and transactions | Business policy |
| Observability | Correlation, traces, metrics and operational events | Sensitive payload capture |

## 5. Request-to-decision flow

~~~mermaid
sequenceDiagram
  participant Client
  participant API
  participant Auth
  participant Context
  participant DecisionService
  participant Policy
  participant Inventory
  participant Core
  participant DB
  Client->>API: POST /v1/decide
  API->>Auth: Authenticate credential
  Auth-->>API: Principal and allowed scopes
  API->>Context: Resolve workspace and environment
  Context-->>API: Immutable tenant context
  API->>DecisionService: Normalized request + context
  DecisionService->>Policy: Resolve effective policy
  Policy-->>DecisionService: Validated policy snapshot
  DecisionService->>Inventory: Read eligible target snapshots
  Inventory-->>DecisionService: Freshness-aware candidates
  DecisionService->>Core: Evaluate normalized request
  Core-->>DecisionService: Decision and explanation
  DecisionService->>DB: Persist metadata event
  DB-->>DecisionService: Decision identifier
  DecisionService-->>API: Decision response
  API-->>Client: 200 + request and decision IDs
~~~

Important properties:
- The authenticated context is resolved before any tenant-scoped read.
- The request body cannot widen the target registry or override the tenant's policy.
- Simulation may accept explicitly supplied candidate targets, but the response must be marked as simulation-only and can never authorize live execution.
- Data freshness and estimate provenance are explicit input signals.
- Policy evaluation and the core remain deterministic for the same normalized snapshots.

## 6. Decision output contract

The external decision response should preserve the current useful concepts:
- decision ID and decision-model version;
- selected mode and target, or an explicit no-route result;
- confidence and score with documented meaning;
- estimated latency and cost, including null when unknown;
- estimate source, observation timestamp and confidence/freshness;
- applied policy identifiers;
- eligible alternatives;
- rejected candidates with machine-readable reason codes;
- policy and target snapshot versions used for this decision.

A numeric score must not be presented as a probability unless it is calibrated and validated as one. A cost estimate must not be presented as an invoice or guaranteed saving.

## 7. Durable execution flow

~~~mermaid
sequenceDiagram
  participant Client
  participant API
  participant JobService
  participant DB
  participant Dispatcher
  participant Worker
  participant Adapter
  participant Provider
  Client->>API: POST /v1/jobs + idempotency key
  API->>JobService: Validate signed plan and current policy
  JobService->>DB: Transaction: job + steps + outbox
  DB-->>JobService: Commit
  JobService-->>API: Job accepted
  API-->>Client: 202 Accepted + job ID
  Dispatcher->>DB: Claim undispatched outbox record
  Dispatcher->>Worker: Deliver job identifier
  Worker->>DB: Claim job with lease
  Worker->>Adapter: Execute authorized step
  Adapter->>Provider: Provider-specific request
  Provider-->>Adapter: Result or error
  Adapter-->>Worker: Normalized result
  Worker->>DB: Persist attempt, receipt and next state
  Client->>API: GET /v1/jobs/{id}
  API->>DB: Read tenant-scoped job status
  DB-->>API: Status and safe metadata
  API-->>Client: Job representation
~~~

The API response should be accepted only after the job and outbox records commit. The outbox prevents a database commit from being separated from queue publication by a process crash. A dispatcher can safely retry publishing the same outbox record.

Provider side effects cannot generally be guaranteed exactly once. The design should use at-least-once job delivery plus idempotency keys, attempt leases, provider-specific idempotency where available and reconciliation for uncertain outcomes. Never advertise exactly-once execution.

## 8. Target and connector refresh flow

1. An organisation administrator creates a connection using an approved connector type.
2. Secret material is stored in a supported secret manager or local deployment secret store. The database stores only a secret reference.
3. The connector validates the endpoint and performs a controlled connection test.
4. Inventory discovery and provider probes produce a normalized target snapshot.
5. The target service persists a versioned snapshot with observedAt, source and freshness.
6. Decision requests consume the last acceptable snapshot; stale data is rejected when policy requires fresh evidence.
7. The scheduler uses a lease or single-owner coordination to avoid uncontrolled duplicate probes.

Probe failures should not silently overwrite the last known good snapshot with invented values. A failed probe should update health/failure metadata while preserving the previous measured values and their timestamps.

## 9. Deployment units

Initial production units:

- Console/API web service — stateless HTTP application and static assets.
- Worker service — one or more worker processes with target-specific network access.
- Scheduler role — provider probes, target refresh and retention jobs; use one active owner or fenced leases.
- PostgreSQL — durable system of record and initial outbox/job-claim store.
- Secret manager — external provider and signing secrets.
- Observability collector — logs, metrics and traces.

The API, worker and scheduler may share a deployable code artifact but run different commands/roles. A separate state service should not be mandatory when PostgreSQL is the authoritative store. Retain it as a reference/self-hosted topology only if it has a clearly supported operational use case.

## 10. Failure and degradation principles

- If the policy store is unavailable, do not silently route using an old or default policy when the request requires tenant policy.
- If a required target snapshot is stale or the target health is unknown, fail closed according to policy.
- If the dispatcher is unavailable, persist accepted jobs and show queue delay; do not report a job as running.
- If a worker lease expires, a replacement worker may reclaim the job only after fencing the old owner.
- If a provider times out after accepting the request, classify the result as uncertain where the protocol cannot prove whether a side effect occurred.
- If telemetry writing fails, distinguish the business result from the missing observability record and alert operators. For security/audit events, use durable transactional or outbox-backed writes.
- If one tenant exhausts its quota, isolate its usage and queue pressure from other tenants.

## 11. Scale strategy

Scale only after workload measurements:
1. Single region, stateless API replicas and managed PostgreSQL.
2. Independently scale workers by provider, workload type and region.
3. Introduce a managed queue if the Postgres-backed queue is a measured bottleneck.
4. Add read replicas or telemetry partitioning for proven read/volume pressure.
5. Add regional data-plane workers only when data residency or network proximity requires them.

Do not introduce service-to-service calls for every domain package. Keep intra-process interfaces while the system is a modular monolith.
