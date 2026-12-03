# 01 — Product scope and requirements

## 1. Product definition

LOCD (Local-or-Cloud Decision Engine) is a workload-placement control plane. It evaluates a workload against infrastructure that an organisation has registered and chooses an eligible execution destination across local, private, cloud or hybrid environments.

The core product question is:

> Given this workload, this organisation's policy, the available infrastructure and the required service objectives, where should the workload run—and why?

LOCD is not intended to be another model-selection router. Model selection, prompt transformation and provider-specific APIs may be delegated to a downstream router or provider adapter. LOCD owns placement policy, destination eligibility, explainability and the operational control loop around those decisions.

## 2. Product promise

A user should be able to:

1. Connect or register infrastructure they control.
2. Describe the workload and its requirements.
3. Define non-negotiable privacy, residency, capability, cost and latency policies.
4. Ask LOCD for a placement decision.
5. Understand selected, alternative and rejected destinations, including reasons.
6. Execute only a plan that LOCD has validated against the current tenant's registered infrastructure.
7. Observe actual outcomes and compare them with estimates.
8. Improve estimates from trustworthy telemetry without weakening policy constraints.

LOCD must be useful through the HTTP API and SDK even when the dashboard is unavailable. The console is an operator and developer experience layer, not the source of routing truth.

## 3. Initial product scope

### 3.1 Initial workload focus

**Proposed default:** launch the first dependable end-to-end product around AI inference workloads because the current repository already has working OpenAI-compatible, Anthropic and Ollama provider adapters.

The domain model should remain workload-neutral. The first production contract should make its supported workload and adapter capabilities explicit rather than claiming support for every kind of compute task.

The initial supported path should include:

- Text generation and chat inference through supported provider adapters.
- Local Ollama execution.
- OpenAI-compatible remote inference endpoints.
- Native Anthropic inference.
- Registered local, private and cloud destinations with normalized metadata.
- Deterministic single-destination decisions.
- Explicitly validated multi-stage plans.
- Dry-run by default; live execution only after the release gates in this blueprint pass.

### 3.2 Generic workload extensibility

The architecture should allow later adapter families for embeddings, batch jobs, container tasks, GPU workloads and Kubernetes workloads. These are future capability families, not claims that the current code already dispatches arbitrary containers or cloud compute jobs.

A new workload family must define its resource model, policy semantics, measurable outcomes, cost units, cancellation behaviour and execution contract before it is exposed as supported.

## 4. Primary users and responsibilities

| Persona | Primary job | Main capabilities |
| --- | --- | --- |
| Application developer | Integrate placement into an application | SDK, API keys, decisions, job status, API Lab |
| Platform / infrastructure engineer | Connect and operate destinations | Provider connections, targets, health, capacity, region and quota |
| Security / policy administrator | Define allowed processing boundaries | Policy authoring, simulation, approvals, audit |
| Workspace administrator | Manage access and environments | Members, roles, service keys, environments |
| Organisation owner | Manage organisation-level controls | Workspaces, identity, usage, retention, governance |
| Operator / SRE | Keep the service reliable | Status, metrics, traces, alerts, deploy and restore |

A person may hold multiple roles. Access should be modelled as permissions assigned to a principal within an organisation/workspace, not as separate user types.

## 5. Product surfaces

### Public / discovery surface
- Product explanation and architecture documentation.
- Quick start and integration guides.
- API and SDK references.
- Clear disclosure of supported integrations and preview limitations.

### Authenticated console
- Organisation and workspace switcher.
- Overview and runtime status.
- Decision Studio.
- Infrastructure and provider connections.
- Policy workbench and simulation.
- Hybrid planning and execution jobs.
- Decision activity and reliability.
- API keys, members, roles and audit.
- API Lab and integration diagnostics.

### Programmatic surface
- Versioned HTTP API.
- JavaScript SDK.
- CLI for health, decisions, targets, probes, execution and operational tasks.
- Webhooks or event delivery in a later phase.

## 6. Functional requirements

### Placement
- Normalize a workload request and validate it before evaluation.
- Build candidates only from the authenticated tenant's registered infrastructure for a live operation.
- Apply hard constraints first.
- Rank only eligible candidates using explicit weights and known signals.
- Return selected target, alternatives, rejected targets, reasons, confidence and estimate provenance.
- Preserve unknown values as unknown; never coerce missing estimates into zero.

### Policy
- Support built-in profiles and tenant-owned policies.
- Support version history and rollback.
- Simulate policy changes without writing state or invoking providers.
- Evaluate policies at every hybrid stage using that stage's data classification.
- Keep policy evaluation deterministic and testable.

### Infrastructure
- Represent targets through a normalized target contract.
- Keep connector-specific configuration out of the decision core.
- Track health, capacity, supported capabilities, region, pricing and last observation time.
- Reject stale or insufficient telemetry whenever a policy requires fresh evidence.
- Provide safe connection tests and probes.

### Execution
- Dry-run must never call a real provider.
- Live execution must require a validated, signed, tenant-bound, time-limited and single-use authorization.
- Revalidate current target and policy state immediately before dispatch.
- Enforce per-tenant and per-provider budgets, timeouts, cancellation and circuit-breaker admission.
- Record metadata-only receipts by default.
- Evolve long-running and multi-stage execution into durable jobs before calling it a production workflow.

### Governance and operations
- Enforce least privilege at every API operation.
- Store append-only security-relevant audit events.
- Expose current runtime capabilities and readiness without claiming that estimates are guarantees.
- Support retention, export and deletion policies.
- Provide tested backup and restore for all durable customer state.

## 7. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Correctness | Deterministic decisions; hard constraints fail closed |
| Isolation | No cross-tenant reads, writes, cache hits, jobs or secret access |
| Security | Default deny for production; scoped credentials; secret separation |
| Reliability | Durable jobs, bounded retries, idempotent side effects and recovery |
| Performance | Measured latency under representative load; no arbitrary SLO claims |
| Explainability | Every decision has machine-readable reasons and provenance |
| Extensibility | Versioned connector and execution contracts |
| Portability | Provider-neutral core; self-hosted and managed deployment options |
| Operability | Structured logs, metrics, traces, alerts, backups and runbooks |
| UX | Responsive, accessible, fast plain-JavaScript console with useful empty/error states |

## 8. Product boundaries and non-goals

LOCD should not initially:

- Rebuild a complete model gateway or attempt to duplicate every model-router feature.
- Claim automatic savings without comparing estimates to actual provider billing.
- Claim arbitrary Kubernetes/container orchestration before those adapters and their operational semantics exist.
- Automatically replay a failed workload to another provider without validating side effects, data classification, policy and idempotency.
- Store raw prompts, provider outputs or customer payloads in ordinary decision telemetry.
- Promise high availability, exactly-once provider execution or compliance certification without evidence.

## 9. Definition of a real, usable application

The product is not complete merely because a dashboard renders or an API returns 200.

A user must be able to create or join a workspace, connect a permitted destination, verify that connection, define a policy, run a real decision, understand the outcome, execute a safely authorized workload when enabled, see its status and actual measured result, and manage access without exposing credentials or data to another tenant.

That end-to-end scenario is the north-star acceptance journey for the implementation roadmap.
