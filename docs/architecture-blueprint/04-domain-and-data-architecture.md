# 04 — Domain and data architecture

**Status:** Proposed target model. Existing data stores remain the compatibility baseline until a reviewed migration is planned.

## 1. Design goals

- Every customer-owned record has an explicit immutable organisation boundary.
- Workspace and environment scopes are explicit where configuration or execution must be isolated.
- Tenant identifiers are server-derived and propagated in a typed context.
- Metadata telemetry is separate from workload payload storage.
- Actual usage is separate from estimates.
- Jobs, retries, audit events and outbox messages survive process restarts.
- Every database access is tenant-scoped and has a test proving that boundary.
- Schema changes use backward-compatible migrations and can be rolled out without losing in-flight work.

## 2. Proposed hierarchy

~~~mermaid
flowchart TD
  Org[Organisation] --> WS[Workspace]
  WS --> Env[Environment]
  Env --> Conn[Provider connection]
  Env --> Target[Registered target]
  WS --> Policy[Policy set and versions]
  WS --> Decisions[Decision records]
  WS --> Jobs[Execution jobs]
  WS --> Usage[Usage ledger]
  Org --> Members[User memberships and roles]
  Org --> Audit[Organisation audit stream]
  WS --> Keys[Workspace service credentials]
~~~

The current tenantId string is a useful compatibility namespace, but it is not an identity model. The future canonical ownership key should be an opaque organisation ID, with workspace and environment IDs for narrower scopes.

**Proposed rule:** use one immutable organisation ID as the mandatory data-isolation key. Workspace and environment IDs refine access, routing and configuration; they never replace the organisation key.

## 3. Core domain entities

| Entity | Purpose | Important fields / relationships |
| --- | --- | --- |
| User | Human identity | id, external identity issuer/subject, display name, status |
| Organisation | Customer security and ownership boundary | id, slug, plan, region, lifecycle state |
| Membership | User access to organisation | userId, organisationId, role, status |
| Workspace | Team/project boundary | id, organisationId, name, settings |
| Environment | Deployment boundary such as dev/staging/prod | id, workspaceId, environment name, approval rules |
| Service credential | Machine access to LOCD | id, prefix, secret hash, scopes, environment, expiry, revokedAt |
| Provider connection | Configured external integration | connector type/version, endpoint reference, secret references, status |
| Target | Normalized execution destination | id, organisationId, workspaceId, environmentId, mode, capabilities |
| Target snapshot | Observed target state | targetId, status, observedAt, source, freshness, normalized signals |
| Policy | Versioned routing and governance rules | owner scope, profile, rules, version, status |
| Decision | Immutable placement evaluation | request metadata, policy and target versions, result and reasons |
| Execution job | Durable accepted workload execution | decisionId, owner scope, plan, state, deadline, idempotency scope |
| Job step | Stage in a plan | dependency, target, classification, state |
| Job attempt | One adapter invocation attempt | attempt number, lease, start/end, status, error class |
| Execution receipt | Safe result metadata | step/target/adapter IDs, status and timestamps |
| Usage record | Actual metered consumption | provider usage, tokens/seconds/units, actual cost and source |
| Audit event | Security/configuration history | actor, action, resource, timestamp, request ID, safe diff |
| Outbox event | Transactionally published domain event | event ID, type, aggregate, payload metadata, publishedAt |

IDs should be opaque UUID/ULID values and must never encode a secret or an authorisation decision. Human-readable slugs are display identifiers, not access-control tokens.

## 4. Target data model

A target should separate relatively stable configuration from changing observations.

### Target configuration
- Target ID and owner scope.
- Connector ID and connector API/version.
- Mode: local, private, cloud or hybrid where relevant.
- Region/residency labels.
- Declared capabilities and resource class.
- Capacity and quota source.
- Pricing model reference and currency/unit.
- Enabled/disabled state.
- Administrative owner and creation/update timestamps.

### Target snapshot
- Target ID and snapshot version.
- Availability and health.
- Measured latency and observation window.
- Capacity/headroom and timestamp.
- Available memory/context or other resource metrics.
- Provider-reported quota/availability.
- Cost estimate inputs and source.
- Probe status, observedAt, freshness deadline and error class.

A configured estimate, a live measurement and an unknown value must be distinguishable. Zero is valid only when it is actually measured or explicitly configured. A stale snapshot should not appear green simply because its last measured health value was good.

## 5. Proposed logical PostgreSQL schema

The present PostgreSQL implementation contains schema migration metadata and four primary storage concerns: decision events, policy records, coordination key/value records and target snapshots. The next schema is additive and should be introduced through migrations, not by replacing existing tables in one operation.

| Table family | Proposed tables | Key rules |
| --- | --- | --- |
| Identity | users, external_identities, organisations, memberships, invitations | Unique external issuer/subject; membership unique per user/org |
| Workspace | workspaces, environments, workspace_memberships | organisation_id mandatory on every row |
| Credentials | service_credentials, credential_scopes | Store one-way secret hash and non-secret prefix; never raw token |
| Integrations | connector_definitions, provider_connections, connection_secret_refs | Versioned connector type; secret manager reference only |
| Infrastructure | targets, target_snapshots, target_capabilities, target_regions | Unique organisation/workspace/environment/target key |
| Governance | policies, policy_versions, policy_bindings, approvals | Immutable version history; active version pointer |
| Decisions | decisions, decision_candidates, decision_outcomes | Immutable evaluation and explicit outcome association |
| Execution | execution_jobs, execution_steps, execution_attempts, execution_receipts | Tenant-qualified IDs, state transitions, leases and deadlines |
| Usage | usage_records, budget_counters, billing_periods | Actuals separate from estimates; source and currency recorded |
| Audit | audit_events | Append-only; actor and safe resource metadata |
| Reliability | coordination_keys, outbox_events, scheduler_leases | TTL/lease semantics; claim fencing |

These are logical table families, not a final SQL migration. Column types, indexes, partitioning and foreign-key policy must be established from the approved API and data contracts.

## 6. Data access invariants

Every repository method that reads or writes customer state should require a typed context containing at least:

- organisationId;
- workspaceId when the operation is workspace-scoped;
- environmentId when the operation is environment-scoped;
- actor/principal ID and permitted scopes for audit-sensitive operations.

The repository must not accept an optional tenant filter that can accidentally mean “all tenants” for ordinary application reads. Administrative cross-organisation reporting should use a separate explicit privileged interface, require a system-level permission and generate an audit event.

At the SQL boundary:
- Include organisation_id in ownership predicates.
- Add tenant-qualified unique constraints.
- Use foreign keys that preserve ownership consistency where appropriate.
- Consider PostgreSQL Row-Level Security as defence in depth, but do not rely on RLS alone to fix application-level authorisation.
- Ensure background workers obtain the job's owner context from the persisted job, not an untrusted queue payload.
- Never expose a raw database connection to route handlers.

## 7. Consistency and transaction boundaries

Use a transaction for operations that must become visible together.

Examples:
- Creating a workspace and its default environment.
- Creating a provider connection and its initial target binding.
- Publishing a policy version and updating its active pointer.
- Accepting a job and writing its outbox event.
- Completing an attempt and appending its audit/usage/outcome events.
- Revoking a service credential and recording the audit event.

Use compare-and-set or row locks for leases and state transitions. Do not implement atomic claims as a separate SELECT followed by UPDATE. Every state transition should verify both the expected prior state and the lease/owner token.

## 8. Job and event data retention

Default data minimisation:
- Decision records contain workload type, sensitivity category, requirement summary, policy version, target IDs, estimate provenance and outcome metadata.
- They do not contain raw prompts, files, tokens, secrets or full provider payloads.
- Execution receipts contain status, identifiers, timestamps, provider request ID when safe, and normalized error class.
- Raw input/output is not persisted by default.

If a product feature needs payload retention:
1. Make it opt-in and visible to the tenant.
2. Store payloads separately from operational metadata.
3. Encrypt with envelope encryption and tenant-scoped keys.
4. Restrict reads to the job owner and approved roles.
5. Apply an explicit TTL, deletion and export policy.
6. Keep payloads out of logs, traces and analytics events.

Audit records have a different retention purpose from decision telemetry. They should be append-only and protected from normal workspace users. Retention and export policies require product/legal review.

## 9. Estimate versus actual usage

Keep these concepts separate:

- **Estimated cost:** calculated before execution from configured pricing and workload estimates.
- **Provider-reported usage:** tokens, request units, execution seconds or other measured consumption returned by the adapter.
- **Actual cost:** derived from provider usage and a versioned rate card or imported billing data.
- **Invoice amount:** authoritative value from the provider billing system.

A decision may be made with unknown cost. Do not turn an unknown value into a free execution or silently substitute zero. Record the rate-card version and calculation source for every derived actual-cost record.

## 10. Idempotency and event delivery

A client idempotency key is scoped by organisation, workspace, operation and key. A repeated key with a different normalized payload must return a conflict. Completed responses can be replayed only within the same owner scope.

For events:
- Write outbox records in the same transaction as the state change.
- Dispatch asynchronously with at-least-once delivery.
- Require consumer deduplication by immutable event ID.
- Record publish attempts and dead-letter state.
- Never use an event as the sole authoritative source for a configuration change unless the event-sourcing model is explicitly adopted.

## 11. Retention, partitioning and recovery

Initial production can use PostgreSQL tables with tenant-qualified indexes and bounded retention. Add time partitioning for decisions, attempts, usage and audit only after expected volume and retention requirements are known.

Backups must cover more than the database:
- Database backup and point-in-time recovery.
- Secret-manager recovery/rotation procedure.
- Connector and deployment configuration.
- Encryption key management and key recovery.
- Documented restore order and dependency verification.

A restore test must prove that tenant ownership, policy history, target registry, pending jobs and idempotency state remain consistent. Backups are not considered valid until a restore has been exercised.
