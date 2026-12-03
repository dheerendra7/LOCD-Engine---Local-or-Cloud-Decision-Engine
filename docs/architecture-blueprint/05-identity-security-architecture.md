# 05 — Identity, security and tenancy architecture

**Status:** Proposed target security model. Existing API-key controls are retained as a foundation, not treated as complete enterprise identity.

## 1. Security objectives

1. A user or service can access only the organisations, workspaces, environments and operations explicitly granted to it.
2. Tenant context is derived from trusted authentication and server-side membership/credential records.
3. Provider secrets are never exposed to browsers or written into target snapshots, normal telemetry or source control.
4. Live execution can only use an approved, current, policy-valid plan.
5. Workload payloads move only through explicitly approved processing boundaries.
6. Privileged configuration changes are attributable and auditable.
7. Production deployment fails closed when mandatory security dependencies are absent.

## 2. Trust boundaries

~~~mermaid
flowchart TB
  subgraph Browser["Untrusted browser boundary"]
    UI[Console UI]
  end
  subgraph Edge["Public edge"]
    WAF[HTTPS ingress / WAF]
    API[API and session boundary]
  end
  subgraph Control["Trusted control plane"]
    IAM[Identity and access]
    Tenant[Tenant context]
    Policy[Policy and target services]
    Vault[Secret manager]
    DB[(Tenant-scoped database)]
  end
  subgraph Data["Restricted execution plane"]
    Jobs[Job service]
    Workers[Workers]
    Connectors[Provider adapters]
  end
  subgraph External["External and customer infrastructure"]
    Local[Customer local/private systems]
    Provider[Cloud provider APIs]
  end
  UI --> WAF --> API
  API --> IAM --> Tenant
  Tenant --> Policy
  Policy --> DB
  Policy --> Jobs
  Jobs --> DB
  Workers --> DB
  Workers --> Vault
  Workers --> Connectors
  Connectors --> Local
  Connectors --> Provider
~~~

The browser is untrusted. The API is the public application boundary. The worker has privileged outbound access and should be isolated from ordinary user sessions. The database and secret manager are private services. Provider and customer infrastructure are external trust boundaries even when they are reached over a private network.

## 3. Authentication model

### Human users — proposed

Use a standards-based OIDC identity provider for console users. Support secure session lifecycle, account linking, invitation acceptance, sign-out/revocation and MFA through the chosen identity provider. Add SAML only when an enterprise requirement justifies it.

The console should use a same-origin Backend-for-Frontend session with Secure, HttpOnly and SameSite cookies, CSRF protection and short session lifetime. Do not put long-lived service API keys in localStorage or expose provider keys to JavaScript.

The identity provider proves who the user is. LOCD still has to verify organisation membership and product permissions on each protected operation.

### Machine clients — proposed evolution

Keep API keys for SDK, CLI and service-to-service integration. Improve the lifecycle:
- Generate a high-entropy secret once and display it only at creation.
- Persist a one-way hash, non-secret prefix, owner scope, scopes, creator, creation time, expiry and revocation time.
- Support rotation with overlap window and immediate revocation.
- Support environment-specific and workspace-specific keys.
- Show last-used time and safe usage metadata.
- Never store the raw secret in the database or return it again after creation.

The current environment-backed LOCD_API_KEY and LOCD_API_KEYS_JSON remain valid for self-hosted/bootstrap use. A managed product should not require an operator to manually paste one shared admin key into every user's browser.

## 4. Authorisation model

Use role-based access control for human administration and explicit scopes for machine credentials.

Proposed organisation roles:
- Owner — organisation lifecycle, identity, billing and global security settings.
- Admin — members, workspaces, integrations, policies and audit.
- Operator — infrastructure, targets, probes and execution operations.
- Developer — decisions, jobs and permitted workspace resources.
- Viewer — read-only access to allowed workspace data.

Roles are starting bundles, not hard-coded special cases. Authorisation should evaluate principal, organisation, workspace, environment, action and resource ownership. A custom permission model can be added only after actual customer use cases require it.

Machine scopes should remain narrow, for example: decisions:read/write, targets:read/write, policies:read/write, jobs:read/submit/cancel, audit:read and usage:read. The existing read/decide/telemetry/targets/execute/admin scopes need an explicit compatibility mapping; do not silently widen a credential during migration.

## 5. Tenant context and isolation

The current code binds a credential to one tenantId. The future context should be a server-created immutable object, for example:

~~~json
{
  "organisationId": "org_opaque_id",
  "workspaceId": "wsp_opaque_id",
  "environmentId": "env_opaque_id",
  "principalId": "principal_opaque_id",
  "principalType": "user_or_service",
  "credentialId": "credential_opaque_id",
  "scopes": ["decisions:write"],
  "requestId": "request_opaque_id"
}
~~~

These are illustrative names, not an implemented API schema.

Rules:
- Never accept organisationId or workspaceId from the body as proof of ownership.
- A caller may request a workspace identifier, but the server must validate membership and allowed scope before building context.
- Load all target, policy, decision, job, usage and connector records through repositories that require context.
- Namespace idempotency, caches, circuit breakers, locks and rate limits by organisation and the appropriate sub-scope.
- Background workers must reconstruct context from a persisted job record and verify it is still valid before dispatch.
- Admin/support cross-tenant access, if ever required, must be a separate break-glass capability with justification, limited duration and immutable audit trail.

## 6. Credential and secret handling

Separate credentials into three classes:

1. Human identity/session material.
2. LOCD machine credentials used by customer applications.
3. External provider credentials used by LOCD connectors/workers.

They must have separate creation, scope, rotation and revocation paths.

For provider connections:
- Persist connector metadata and a secret reference, not the raw value.
- Support deployment environment variables for self-hosted use.
- Add a secret-manager abstraction for managed deployments.
- Scope secrets by organisation, connection and environment.
- Workers resolve secrets just in time and only for the connector they execute.
- Redact values from errors, logs, traces and diagnostic output.
- Never send a secret to the browser, SDK response or target snapshot.

## 7. Network and connector security

A provider URL is a network capability. Arbitrary user-entered URLs can enable server-side request forgery.

The future connector workflow must:
- Restrict connector types to reviewed adapters.
- Validate schemes, DNS results, redirects and resolved IP ranges.
- Block cloud metadata endpoints, loopback and link-local addresses by default for remote connectors.
- Allow customer private/local networks only through an explicit administrator-controlled network policy or self-hosted deployment configuration.
- Use outbound egress controls where available.
- Set connect, response and total deadlines.
- Limit response size and concurrency.
- Prevent redirects from bypassing destination validation.
- Keep probe requests low privilege and side-effect free.
- Store the validated destination and connection owner, and revalidate DNS at connection time.

Current provider URL validation already rejects remote HTTP by default and permits local loopback HTTP. The future connection manager must build on this; it must not make arbitrary network access easier.

## 8. Execution authorisation and safety

Preserve the existing signed-plan approach:
- Plan is generated from the authenticated tenant's registered targets.
- Signature covers canonical plan data, tenant and expiry.
- Live execution revalidates current targets, policy and circuit state.
- Authorization is single-use through atomic shared claims.
- Execution requires a dedicated execute capability.
- Request-scoped simulation targets never authorize a real call.

Extend it for jobs:
- Bind the authorization to organisation, workspace, environment, job request, plan version, allowed provider connections, expiry and a unique token ID.
- Persist the authorization consumption/claim with the job transaction.
- Re-check policy revocation, connector disablement, budget and target health before each stage.
- Use fenced worker leases. A stale worker cannot complete or mutate a newer attempt.
- Record the actor and policy versions that approved the execution.
- Treat provider timeout-after-acceptance as an uncertain outcome, not an automatic safe-to-retry result.

## 9. Data classification and residency

Introduce a documented classification model. The current low/medium/high sensitivity levels can remain the starting field, but organisation policy should map them to allowed processing locations and retention.

The policy engine must evaluate every stage of a hybrid plan. Data transfer between stages must be represented explicitly. For example, redaction before a cloud inference step can be allowed only if the redaction stage is complete and the resulting data classification meets the next stage's policy.

Do not assume that a provider's geographic region alone satisfies every residency requirement. Document the metadata and evidence source used for each region assertion.

## 10. Audit requirements

Create append-only audit events for:
- Login/session security events.
- Member, role and invitation changes.
- Service credential create, rotate and revoke.
- Provider connection create, test, update, disable and delete.
- Target registration and removal.
- Policy create, update, activation, approval and rollback.
- Execution submit, cancel, retry and administrative intervention.
- Usage export, data export and deletion requests.
- Break-glass support access.

An audit record should include actor, organisation/workspace, action, resource type/id, timestamp, requestId, source IP where appropriate, result and a safe before/after summary. Never include raw provider secrets or workload payload.

## 11. Minimum threat model

| Threat | Required control |
| --- | --- |
| Cross-tenant IDOR | Context-required repositories; ownership predicates; adversarial isolation tests |
| Stolen API key | Hash at rest, scopes, expiry, rotation, revocation, usage visibility |
| Browser XSS steals key | No persistent long-lived machine key in console; CSP, output encoding, safe DOM |
| SSRF through provider URL | Reviewed connector types, DNS/IP validation, egress controls |
| Replay of execution plan | Signed, tenant-bound, expiring single-use token plus atomic claim |
| Stale worker repeats side effect | Lease fencing, idempotency, uncertain-outcome reconciliation |
| Prompt/secret leakage | Data minimisation, redaction, payload isolation and retention limits |
| Privileged admin misuse | Least privilege, approval for sensitive changes, append-only audit |
| Database compromise | TLS, encryption at rest, least-privilege DB role, backups and key isolation |
| Resource exhaustion | Body/request limits, concurrency budgets, tenant quotas, per-provider timeouts |

## 12. Security release gate

Before live customer workloads are enabled:
- Cross-tenant tests cover all resource types, caches, coordination and background jobs.
- Key revocation and rotation tests prove old keys stop working.
- SSRF tests cover redirects, DNS rebinding, loopback, private and metadata ranges.
- Execution replay, expiry, cancellation and stale-worker tests pass.
- Secrets are absent from logs, API responses and telemetry fixtures.
- Database restore and secret rotation are exercised in staging.
- An independent security review is completed before making enterprise security or compliance claims.
