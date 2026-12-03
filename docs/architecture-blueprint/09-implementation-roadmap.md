# 09 — Implementation roadmap and release gates

**Status:** Proposed sequence. No implementation is started by adding this plan.

## 1. Delivery strategy

Build one complete, testable user journey at a time. Do not add integrations, pages or database tables without a concrete user outcome and acceptance criteria.

Recommended order:
1. Approve the product boundary and architecture decisions.
2. Harden the existing foundation and make its boundaries explicit.
3. Add real user, organisation and workspace identity.
4. Add safe provider connection lifecycle.
5. Add durable asynchronous execution.
6. Add enterprise operations, metering and scale capabilities.

Keep the decision core and existing API compatibility intact wherever possible. Use small migration pull requests, not one large rewrite.

## 2. Phase 0 — Architecture and contract approval

### Deliverables
- Review this blueprint and resolve the decision-required items in 10-architecture-decisions.md.
- Finalize the supported initial workload types and first supported adapters.
- Approve organisation/workspace/environment ownership semantics.
- Approve human identity provider and machine credential lifecycle.
- Agree on payload retention, data residency and deployment model.
- Define the first complete user journey and acceptance fixtures.
- Produce OpenAPI schemas and logical data model for the approved first release.
- Complete threat model and provider network trust design.

### Exit gate
No unresolved architecture decision may undermine tenant isolation, payload privacy, live execution safety or persistence. Each API and database change must have an owner, migration plan and tests.

## 3. Phase 1 — Foundation hardening and modular boundaries

### Workstreams
- Split the HTTP server into route registration, middleware, application services and a composition root.
- Keep pure core, policy and planner packages independent from HTTP and persistence.
- Split the browser application into feature-based native JavaScript modules.
- Expand OpenAPI validation and route/schema contract coverage.
- Add PostgreSQL integration tests for all tenant-scoped repositories and concurrency-sensitive operations.
- Add explicit fail-closed production configuration checks and configuration diagnostics.
- Add structured error taxonomy, cancellation propagation and test fixtures.
- Define connector capability/schema version contracts without exposing arbitrary plugin code.
- Standardize migrations and operational readiness.

### Exit gate
All existing API behaviour has regression coverage; tests pass on supported Node versions; API/console workflows remain functional; static and integration tests catch cross-tenant access; main can still deploy the preview safely.

## 4. Phase 2 — Real identity, organisations and workspaces

### Workstreams
- Integrate OIDC for human users and secure browser sessions.
- Implement organisation creation/acceptance and membership lifecycle.
- Add workspaces and environments.
- Add server-enforced roles and permission checks.
- Evolve API credentials into hashed, scoped, revocable service credentials.
- Provide one-time secret display, rotation, expiry and last-used metadata.
- Map current tenantId to a compatibility organisation record and migrate existing target/policy/telemetry ownership.
- Add audit events for identity and access changes.
- Remove the requirement for a browser user to paste a shared organisation admin key in managed deployments.

### Exit gate
A user can sign in, create an organisation, invite a teammate, create a workspace, create a scoped service key and verify that two organisations cannot read or mutate each other's records. Revoked credentials fail immediately.

## 5. Phase 3 — Provider connections and infrastructure inventory

### Workstreams
- Define the versioned connector manifest and supported capability model.
- Add provider connection CRUD, validation and safe connection tests.
- Add secret-manager references and secret resolution for workers.
- Bind connectors and targets to workspace/environment.
- Add target snapshot freshness and provenance.
- Add region, capacity, quota and pricing metadata contracts.
- Add a single-owner/fenced probe scheduler with jitter and budgets.
- Migrate current LOCD_PROVIDERS_FILE configurations into the new connection representation for self-hosted compatibility.
- Build the first connector lifecycle UI.

### Exit gate
An administrator can connect one supported provider without putting its secret in the browser or database, test it, discover/register a target, view freshness/health, disable it and prove that disabled targets cannot be newly selected or executed.

## 6. Phase 4 — Durable execution jobs

### Workstreams
- Define job, step, attempt, receipt and state-transition contracts.
- Implement transactional job submission and outbox creation.
- Add dispatcher and worker process roles.
- Add fenced leases, heartbeats, bounded retries and terminal/uncertain states.
- Add per-tenant/provider concurrency and budget controls.
- Add cancellation and shutdown/drain behaviour.
- Revalidate current policy, target, connector and signed authorisation before each execution stage.
- Persist metadata receipts and actual provider usage where available.
- Add job status, event history and execution troubleshooting UI.
- Keep dry-run separate from live execution and preserve current guarded synchronous compatibility endpoint until migration is approved.

### Exit gate
A real test job survives API restart, dispatcher restart and worker crash without disappearing or being incorrectly completed. Duplicate delivery does not create an unsafe duplicate side effect. Cancellation, timeout-after-acceptance and uncertain outcomes are tested with provider fakes and at least one sandbox provider.

## 7. Phase 5 — Production operations and governance

### Workstreams
- Production managed PostgreSQL topology with tested backup/restore.
- Full logs, metrics and distributed traces.
- Alerting and operational dashboards.
- Audit event exports and configured retention.
- Usage ledger separating estimates, provider actuals and billing imports.
- Per-tenant quotas, budgets and provider spend guardrails.
- Production deployment profiles and staging parity.
- Release promotion, rollback and database migration runbooks.
- Security review and remediation.
- Customer data export/deletion workflow.
- Define support and incident response process.

### Exit gate
Restore test meets approved RTO/RPO; incident runbooks have been exercised; observability covers decision and execution journeys; security tests pass; no production blocker remains in capabilities; measured load tests meet the agreed service objectives.

## 8. Phase 6 — Enterprise and broader infrastructure integrations

Only after the first product path is reliable:
- SAML/enterprise identity and lifecycle automation where required.
- Advanced role delegation and policy approval.
- Kubernetes and cloud infrastructure inventory/dispatch connectors.
- Regional worker pools and data-plane locality.
- Webhooks and external event delivery.
- Advanced hybrid DAG features.
- Additional provider adapters selected from real demand.
- Cost reconciliation and budget forecasting from trustworthy data.
- Optional multi-region control-plane patterns.

### Exit gate
Each feature has a customer use case, architecture review, failure and security analysis, migration path, documentation and production evidence.

## 9. Suggested pull-request sequence

Keep changes reviewable and independently revertible.

| PR group | Scope | Must not include |
| --- | --- | --- |
| A | API composition refactor with no behaviour change | New auth/product features |
| B | Frontend module split with visual/behaviour parity | UI redesign mixed with logic migration |
| C | OpenAPI/contract test coverage | Endpoint renaming |
| D | Tenant context and repository hardening | New account system |
| E | Identity/organisation schema and sessions | Provider execution changes |
| F | Service credential lifecycle and RBAC | Raw secrets in records |
| G | Connector management and secret references | Arbitrary URL proxy |
| H | Job schema/outbox/worker contracts | Unbounded retry system |
| I | Worker execution and recovery | Exactly-once claims |
| J | Production operations and release controls | Production-readiness claims without evidence |

The exact PR count may change. The separation of concerns should remain.

## 10. Branch and release discipline

- main remains the stable release/integration branch.
- This planning branch holds the architecture blueprint and design revisions.
- Implementation should branch from the latest main after each approved milestone, then merge by small pull requests.
- Do not delete old branches as part of this architecture task. Audit merged/stale/unmerged branches separately and protect any branch containing unmerged work.
- Keep the requested long-term branch simplification as a separately reviewed repository-maintenance task.
- Every merge reports commit, tests, CI run and deployment evidence.
- Never treat code present in a branch as deployed or working until tests and runtime evidence prove it.

## 11. Definition of done for each feature

A feature is complete only when it has:
- User story and acceptance criteria.
- API/schema and data ownership contract.
- Security and failure-mode analysis.
- Tests at the correct layer.
- Observability and operational behaviour.
- Documentation and example.
- Migration and rollback plan where data changes.
- Verified deployment evidence when deployable.

## 12. Product release labels

- **Engineering Preview:** Core and selected integrations work, but no customer-critical guarantees.
- **Private Beta:** Real users and organisations can complete the key journey, with explicit limits and operational support.
- **Production v1:** Identity, isolation, durable state, safe execution, observability, restore and support gates pass.
- **Enterprise:** Additional identity, governance, residency, audit and support requirements are contractually defined and verified.

These labels describe maturity, not marketing language. The service must expose actual capabilities and known limits.
