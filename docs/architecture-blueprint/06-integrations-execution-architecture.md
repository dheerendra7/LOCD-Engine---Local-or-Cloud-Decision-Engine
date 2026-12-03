# 06 — Integrations and execution architecture

**Status:** Proposed target contracts. Existing provider adapters remain the starting point.

## 1. Integration model

LOCD should integrate through explicit, versioned connector contracts. A connector translates a particular infrastructure or provider protocol into LOCD's normalized target, health, pricing and execution contracts.

Do not place routing policy inside a provider adapter. The core decides whether a target is eligible and how eligible targets are ranked. The adapter reports facts and performs an explicitly authorized operation.

## 2. Separate connector responsibilities

A production connector may implement one or more of these capabilities:

| Capability | Responsibility | Example output |
| --- | --- | --- |
| Inventory | Discover or refresh available resources | Models, regions, instance class, capabilities |
| Probe | Measure reachability and response health | Availability, latency, normalized failure |
| Capacity | Report current quota and headroom | GPU memory, queue depth, rate limit |
| Pricing | Supply rate-card metadata | Unit, currency, version, source |
| Execution | Dispatch an approved payload/step | Provider request and normalized result |
| Cancellation | Cancel or stop work where provider supports it | Confirmed, unsupported or unknown |
| Usage | Normalize actual provider consumption | Tokens, seconds, bytes, units and provider IDs |

A connector does not have to support every capability. Capabilities must be declared, validated and surfaced. A missing capability must not be represented as a successful empty result.

## 3. Proposed connector contract

The final public plugin API requires a separate compatibility review. The following is a conceptual shape:

~~~javascript
{
  id,
  connectorType,
  apiVersion,
  capabilities: ["inventory", "probe", "pricing", "execute"],
  validateConnection(context),
  discoverTargets(context),
  probeTarget(target, context),
  getPricing(target, context),
  execute(step, context),
  cancel(externalExecutionId, context),
  readUsage(externalExecutionId, context)
}
~~~

All operations receive a trusted tenant and environment context. They receive secret values only through a privileged secret resolver, not through browser-submitted fields.

Adapter requirements:
- Explicit timeouts and AbortSignal support.
- Bounded response sizes and concurrency.
- Stable normalized error classes.
- No credential or payload logging.
- Documented retryability and idempotency behaviour.
- A declared list of endpoints and network destinations.
- Versioned input/output schemas.
- Health and capability tests using fakes before provider integration tests.

## 4. Existing and candidate integrations

| Area | Current repository | Candidate future work | Notes |
| --- | --- | --- | --- |
| Local inference | Native Ollama adapter | vLLM, llama.cpp, TGI | Confirm demand and supported capability mapping |
| Cloud inference | OpenAI-compatible; native Anthropic | AWS Bedrock, Google Vertex AI, Azure OpenAI | Select based on actual customer usage; do not implement all at once |
| Routing/gateway | SDK and target adapter contracts | LiteLLM or customer gateway adapter | Integrate rather than duplicate model-level routing |
| Database | PostgreSQL, SQLite, HTTP State Service | Managed Postgres variants | Keep a portable repository contract |
| Secrets | Environment-variable references | Vault and cloud secret managers | Secret references only in persisted connection config |
| Infrastructure inventory | Normalized static/provider target snapshots | Kubernetes and cloud account inventory | Inventory integration is distinct from execution dispatch |
| Telemetry | Structured JSON logs and decision records | OpenTelemetry, Prometheus-compatible metrics | No raw payloads in spans |
| Identity | API key and scoped API key | OIDC; SAML if required | User login separate from machine credentials |

All items under candidate future work are proposals, not existing integrations. A provider adapter should be built only after a user story, target schema, capability matrix, security review and test fixture exist.

## 5. Connector lifecycle

~~~mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Validating: Save configuration
  Validating --> Active: Connection test succeeds
  Validating --> Failed: Validation fails
  Failed --> Validating: Correct configuration
  Active --> Degraded: Probe or quota failure
  Degraded --> Active: Healthy probe
  Active --> Disabled: Administrator disables
  Degraded --> Disabled: Administrator disables
  Disabled --> Validating: Re-enable and test
~~~

Lifecycle rules:
- A connector cannot become active until type/schema, secret reference, network destination and tenant owner are validated.
- Connection testing must be explicitly requested and bounded.
- A disabled connector cannot be selected for new decisions or live execution.
- Existing jobs must follow a documented policy when a connector is disabled: cancel before dispatch, or finish only if the job has an approved exception.
- Credential rotation should not silently change the identity or tenant of a connector.

## 6. Target inventory and health model

A normalized target is the unit consumed by the decision engine. It should include:
- Stable target identity and owner scope.
- Mode and region.
- Capability set with version.
- Resource profile and current capacity.
- Availability and health, each with an observation timestamp.
- Pricing model reference/version and estimate freshness.
- Connector identity and connector version.
- State: enabled, disabled, degraded, stale or unknown.

Probes should have per-connector limits, bounded concurrency and jitter. A single scheduler owner or fenced leases prevent every API instance from probing the same provider at startup. Probe traffic must be distinguishable from customer workload traffic and must not incur unexpected billable inference calls unless explicitly configured.

## 7. Durable job lifecycle

The current executor runs plan steps sequentially inside one HTTP request and produces metadata receipts. That is useful for deterministic dry-run and bounded early execution, but it is insufficient for durable, long-running workloads.

**Proposed job state machine:**

~~~mermaid
stateDiagram-v2
  [*] --> Accepted
  Accepted --> Queued: Transaction committed
  Queued --> Running: Worker lease acquired
  Running --> Succeeded: All required steps complete
  Running --> RetryWait: Retryable failure
  RetryWait --> Queued: Retry due
  Running --> Failed: Terminal failure
  Running --> CancelRequested: Cancellation accepted
  CancelRequested --> Cancelled: Confirmed stopped
  CancelRequested --> Running: Cancellation unsupported or pending
  Queued --> Cancelled: Cancel before dispatch
  Accepted --> Expired: Authorization expired
  Running --> NeedsAttention: External outcome uncertain
~~~

State transition requirements:
- State changes use an expected-state predicate and a worker lease token.
- Every attempt has a unique ID and bounded deadline.
- A job has an overall deadline and per-step deadline.
- A worker heartbeat renews its lease while active.
- A stale worker cannot write the final result after another worker has reclaimed the attempt.
- Cancellation is best effort and its state must reflect what the provider confirmed.
- A provider timeout after sending a request may produce an uncertain state, not a safe retry.
- Terminal states cannot transition back to running without an explicit retry/new job action.

## 8. Retry and idempotency policy

Classify failures before retry:
- Validation, permission, policy and budget errors: never retry automatically.
- Provider 4xx caused by invalid request: generally terminal.
- Provider 429: retry only within an explicit budget and provider retry-after policy.
- Network reset before provider acceptance: potentially retryable.
- Timeout after possible acceptance: uncertain; reconcile or require operator/client decision unless provider idempotency proves safe.
- Provider 5xx: retry only when adapter semantics and idempotency contract allow it.
- Cancellation: do not auto-retry.

Use exponential backoff with jitter, maximum attempts, maximum total retry time and per-tenant/provider concurrency limits. Keep retry policy in a versioned configuration and expose why a retry was scheduled.

## 9. Hybrid workflow evolution

Current hybrid planning validates a linear list of stages with a per-stage dataSensitivity and requires more than one distinct target. Future workflow architecture should evolve deliberately:

- First: durable sequential jobs using today's plan semantics.
- Next: explicit dependency graph with a directed acyclic graph (DAG), typed input/output contracts, bounded parallelism and per-step retries.
- Later: conditional branches and fan-out/fan-in only if supported by a clear product requirement.

A workflow definition must declare:
- Step ID, operation type, target and adapter.
- Input/output schema and data classification.
- Dependencies and ordering.
- Retry, timeout and cancellation semantics.
- Expected resource and cost budgets.
- Whether outputs are retained, and where.
- Policy evaluation point for each stage and data transfer.

Data may move between two targets only when the plan explicitly models the transfer and the source/destination classification and residency policies both permit it. A visual multi-stage diagram alone is not proof that its data flow is safe.

## 10. Provider adapter reliability and economics

Every execution should capture the best available provider-side usage metadata:
- Provider request or operation ID.
- Model/instance/resource identifier.
- Input/output token counts or resource units.
- Provider-reported duration and completion status.
- Provider-reported cost when trustworthy.
- Rate-card version for calculated cost.
- Retry/attempt count and normalized error.

Do not silently compare incomparable units. A per-token inference estimate cannot be compared with a GPU-second or container-hour estimate unless a documented conversion or objective is defined.

## 11. Integration acceptance checklist

A connector is eligible for release only when:
- Its schemas and version compatibility are documented.
- Secret handling and network destinations have passed security review.
- Probe, timeout, rate limit, disabled credential and malformed response cases are tested.
- Unknown cost/capacity remains unknown.
- No provider-specific policy is embedded in the deterministic core.
- Live execution is disabled by default.
- Cancellation and retry semantics are explicit.
- Tenant isolation and secret-reference ownership are tested.
- The integration has a safe dry-run/test mode and an operational runbook.
