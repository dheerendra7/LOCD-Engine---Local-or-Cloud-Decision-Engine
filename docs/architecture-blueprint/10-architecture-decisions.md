# 10 — Architecture decisions and open questions

**Status:** Working decision register. Proposed defaults require review before the implementation they affect.

## 1. Proposed architecture decision records

| ID | Decision | Proposed default | Status |
| --- | --- | --- | --- |
| ADR-001 | Overall application shape | Modular monolith with API, worker and scheduler runtime roles | Proposed |
| ADR-002 | Language and frontend | Node.js and plain JavaScript; native browser modules; no React/Next.js migration | Proposed; aligns with existing project direction |
| ADR-003 | Decision core | Preserve pure deterministic in-process core and vendor-neutral target contract | Accepted direction; already implemented |
| ADR-004 | Primary production database | Managed PostgreSQL as system of record | Proposed; adapter already exists |
| ADR-005 | Tenancy hierarchy | Organisation as isolation boundary, workspace/environment as sub-scopes | Decision required |
| ADR-006 | Human identity | OIDC user identity and server-managed secure sessions | Decision required |
| ADR-007 | Machine identity | Hashed, scoped, expiring and revocable service credentials | Proposed |
| ADR-008 | Execution model | Durable asynchronous jobs for production execution; retain sync decision API | Proposed |
| ADR-009 | Queue strategy | Transactional outbox plus Postgres-backed claiming first; managed queue when justified | Proposed |
| ADR-010 | Connector contracts | Separate inventory, probe, pricing, execution, cancellation and usage capabilities | Proposed |
| ADR-011 | First workload scope | AI inference as first end-to-end supported family; keep core generic | Decision required |
| ADR-012 | Secret storage | Secret references with managed secret manager in SaaS and environment/vault option for self-hosted | Proposed |
| ADR-013 | Payload retention | No raw payload persistence by default; opt-in encrypted payload store with TTL | Proposed |
| ADR-014 | Observability | OpenTelemetry-compatible traces and metrics alongside structured JSON logs | Proposed |
| ADR-015 | Managed and self-hosted | Support both deployment models, but choose which one is release-critical first | Decision required |
| ADR-016 | Multi-region | Single home region first; add region-local worker pools when residency/proximity requires | Proposed |

## 2. Why these defaults are recommended

### Modular monolith instead of immediate microservices
Current packages already define useful domain boundaries and can be reused. The largest structural risks are concentrated in the HTTP composition and frontend files, not in the absence of network services. Splitting every package into a service now would add authentication, retries, deployment, tracing and consistency costs before the product has validated demand.

### PostgreSQL as the production record
A PostgreSQL adapter already persists decisions, policies, coordination state and target snapshots. It also provides transactions and concurrency primitives needed for job/outbox design. SQLite and the State Service remain valuable for local/reference deployment, but they should not be presented as equivalent multi-host production topologies.

### OIDC for people and API keys for machines
A browser user should not need a shared admin API key. Human identity, membership and roles are a different problem from service-to-service access. Keeping them separate makes revocation, audit and least privilege more practical.

### Asynchronous execution
Current provider execution is tied to an HTTP request. Durable jobs are required for long-running calls, multi-stage plans, worker restarts, progress, cancellation and bounded retries. Decision evaluation should remain synchronous and fast; execution dispatch should become asynchronous.

### Explicit connector capabilities
Inventory, health, pricing and execution evolve at different rates. One provider may report model availability but not useful live capacity; another may expose usage but not cancellation. Declared capabilities prevent LOCD from assuming that an adapter can do work it cannot safely perform.

## 3. Product decisions requiring owner input

These questions should be resolved before implementation begins for the related phase. The recommended default is shown to make the trade-off concrete, not to silently make the decision.

| Question | Recommended default | Why it matters |
| --- | --- | --- |
| Is initial product mainly AI inference or all workloads? | Deliver an excellent AI inference journey first; design a generic extension point | Current real provider adapters are inference-focused |
| Managed SaaS, self-hosted or both? | Keep self-hosted viable; make managed SaaS the first polished multi-user console only if that is the intended business model | Identity, billing and secrets differ significantly |
| What is the top-level tenant? | Organisation, then workspace and environment | Determines every ownership key and query |
| Which user identity provider? | OIDC with a replaceable provider adapter | Affects login, sessions and enterprise SSO path |
| What are first external providers? | Confirm two or three from actual use; retain Ollama/OpenAI-compatible/Anthropic baseline | Each connector needs security and sandbox testing |
| How should cloud accounts be connected? | Provider-side scoped IAM role/workload identity where possible; never paste broad administrator credentials | Controls blast radius and secret rotation |
| Should raw prompts/results be retained? | No by default | Privacy, compliance and storage risk |
| Should a hybrid plan be a DAG in v1? | Sequential durable workflow first; DAG after job model stabilizes | DAGs add state, retry and data-transfer complexity |
| How will cost be charged? | Begin with usage visibility and actual provider-cost reconciliation; choose billing only after product model | Estimate, provider invoice and LOCD fee are distinct |
| What is the first production deployment? | One managed PostgreSQL region plus API and worker roles | Simplifies consistency and operations |
| Is Kubernetes a first-class target? | Candidate after initial provider path, not a mandatory v1 dependency | Requires inventory, RBAC, network, scheduler and dispatch design |

## 4. Risk register

| Risk | Severity | Mitigation / evidence required |
| --- | --- | --- |
| Existing tenant string model mistaken for full organisation security | Critical | Identity/membership context, mandatory owner predicates and isolation tests |
| Execution remains synchronous and loses state on restart | Critical | Durable jobs, outbox, leases, restart and duplicate-delivery tests |
| Preview environment treated as production | Critical | Capability blockers, durable database, restore and deployment gate |
| Provider secret or endpoint becomes user-controlled network proxy | Critical | Reviewed connector types, secret references, SSRF and egress review |
| Hybrid stage moves restricted data across boundary | Critical | Per-step classification, explicit transfer edge and policy validation |
| Cost/latency estimates are treated as guarantees | High | Provenance, freshness, unknown semantics and actual outcome calibration |
| Scheduler duplicates paid probes across replicas | High | Fenced scheduler ownership and probe budget |
| Logs/traces capture sensitive payload | High | Structured allowlist, redaction tests and no body capture |
| Frontend cache leaks data across workspace switch | High | Context-keyed cache, abort old requests and browser regression tests |
| DB connection pools exhaust under workers and API replicas | High | Pool budget, load tests and connection metrics |
| Migration makes previous versions incompatible | High | Expand/contract migrations and rollback/forward-fix runbook |
| Feature scope expands before core journey works | Medium | Milestone gates and explicit non-goals |

## 5. Assumptions that must be validated

- The current repository's first useful market is developers and platform teams managing local/private/cloud inference placement.
- Existing provider adapters are a sufficient starting point for a narrow private beta, but not evidence of broad cloud infrastructure coverage.
- The current normalized target signal model is expressive enough for the first supported workloads. New compute families may need a versioned resource profile extension.
- PostgreSQL can serve as the first durable shared store at expected initial scale.
- A modular JavaScript monolith is operationally acceptable for the first product release.
- Customer deployment model and identity needs will be clarified before building the account UI.

## 6. Architecture review checklist

Before changing an ADR from Proposed to Accepted:
- Is the user problem and measurable value clear?
- Are current implementation constraints understood?
- Have at least two reasonable options and trade-offs been considered?
- Does the choice preserve hard policy and isolation guarantees?
- Is there a migration and rollback plan?
- Is the operational ownership clear?
- Are testable acceptance conditions documented?
- Does the decision require a product, legal, security or infrastructure owner to approve it?

## 7. Change log

- 2026-12-03: First source-backed blueprint created from main commit 14bf5ae4f00b291d98027f2a95d8717e90ea70a6. No runtime files changed.
