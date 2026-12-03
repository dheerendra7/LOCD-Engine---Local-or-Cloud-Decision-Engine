# 07 — API, frontend and developer experience architecture

**Status:** Proposed evolution of the existing HTTP API, SDK, CLI and plain-JavaScript console.

## 1. API principles

- API-first: all important console actions must map to documented, permission-checked API operations.
- Backward compatibility: do not break existing /v1 consumers while introducing identity, jobs or connector management.
- Explicit versioning: schema and behaviour changes are reviewed as API changes.
- Consistent errors, pagination, request IDs, idempotency and rate-limit headers.
- Every customer-owned resource is scoped using authenticated server-side context.
- Read APIs should expose safe metadata, never secret values or raw workload payload by default.
- Simulation and live operations must be distinguishable in both route semantics and response fields.

## 2. Existing API surface to preserve

| Area | Current surface | Evolution |
| --- | --- | --- |
| Health | /health, /ready, /capabilities | Preserve; separate liveness, readiness and production blockers |
| Decisions | POST /v1/decide | Preserve request compatibility; add model version and provenance fields additively |
| Hybrid planning | POST /v1/hybrid-plan | Preserve validation; add workflow/plan version as future schema |
| Execution | POST /v1/execute | Keep dry-run and compatibility path; add durable jobs API |
| Targets | /v1/targets and target actions | Add connector-backed targets and stronger ownership fields |
| Policies | /v1/policies and history/rollback/simulate | Add approval and environment promotion where required |
| Activity | /v1/decisions, /v1/metrics, /v1/outcomes | Separate decision activity from actual usage ledger |
| Reliability | /v1/reliability, /v1/calibration, /v1/status | Add freshness, connector health and operational evidence |

## 3. Proposed future API groupings

Illustrative endpoints; final names and schemas require OpenAPI review.

### Identity and organisation
- GET /v1/me
- GET /v1/organisations
- POST /v1/organisations
- GET /v1/organisations/{organisationId}/members
- POST /v1/organisations/{organisationId}/invitations
- PATCH /v1/organisations/{organisationId}/members/{memberId}

### Workspaces and environments
- GET/POST /v1/workspaces
- GET/PATCH /v1/workspaces/{workspaceId}
- GET/POST /v1/workspaces/{workspaceId}/environments

### Credentials and integrations
- GET/POST /v1/service-credentials
- POST /v1/service-credentials/{id}/rotate
- DELETE /v1/service-credentials/{id}
- GET/POST /v1/connections
- POST /v1/connections/{id}/test
- POST /v1/connections/{id}/refresh
- PATCH /v1/connections/{id}/disable

### Placement and execution
- POST /v1/decisions or preserve POST /v1/decide
- GET /v1/decisions/{decisionId}
- POST /v1/jobs
- GET /v1/jobs/{jobId}
- POST /v1/jobs/{jobId}/cancel
- POST /v1/jobs/{jobId}/retry
- GET /v1/jobs/{jobId}/events

### Governance and operations
- GET/POST /v1/policies
- POST /v1/policies/{id}/simulate
- POST /v1/policies/{id}/approve
- GET /v1/audit-events
- GET /v1/usage
- GET /v1/usage/export

The API may retain the compact existing route names for backward compatibility. A clean grouping is a design aid, not a mandate to rename stable endpoints.

## 4. Request and response conventions

Every API response should include a request identifier. Mutating operations that can create side effects should accept an Idempotency-Key and return a stable operation or resource identifier.

Standard error shape:

~~~json
{
  "error": {
    "code": "target_not_available",
    "message": "The selected destination is not currently available.",
    "requestId": "req_opaque_id",
    "retryable": false,
    "details": []
  }
}
~~~

This is a proposed schema example. The API should expose safe, actionable details but not internal stack traces, raw upstream response bodies or secret material.

List operations should use stable cursor-based pagination for large decision, job, audit and usage streams. Avoid unbounded list endpoints. Response schemas need explicit maximum lengths and body limits.

## 5. OpenAPI and contract governance

- Make OpenAPI the reviewed source of truth for public request/response contracts.
- Validate the document in CI with a real OpenAPI parser.
- Check route/schema coverage so every public route is represented.
- Add request and response contract tests for both success and error paths.
- Generate SDK types or schemas from the OpenAPI contract only after the contract stabilizes.
- Mark deprecated fields/routes and publish a migration window.
- Keep example payloads safe and clearly labelled as illustrative.
- Test that examples match the actual runtime validators.

The current OpenAPI contract test only enforces one narrow YAML structure rule. Expanding contract coverage is a planned quality milestone.

## 6. Frontend architecture

Preserve the existing plain JavaScript and same-origin delivery direction. Do not introduce React or Next.js as a prerequisite for the product.

Split the current large browser application into native JavaScript modules by responsibility. Proposed structure:

~~~text
apps/web/
  index.html
  assets/
  styles/
  src/
    app.js
    api/
      client.js
      errors.js
    auth/
      session.js
      access.js
    router/
      routes.js
      navigation.js
    state/
      workspace-context.js
      query-cache.js
    components/
      data-table.js
      status-indicator.js
      empty-state.js
      modal.js
    pages/
      overview/
      decision-studio/
      infrastructure/
      policies/
      hybrid-planner/
      jobs/
      observability/
      access/
      api-lab/
~~~

This is an intended structure, not a file move instruction for this planning phase.

Frontend rules:
- One authenticated session/workspace context drives all data loading.
- Clear tenant/workspace state when the selected context changes.
- Abort obsolete fetch requests and prevent stale responses from repainting another workspace.
- Keep tokens and secrets out of persistent browser storage.
- Use a shared API client for request IDs, CSRF, errors, retries and status handling.
- Use textContent and safe DOM construction for untrusted content; avoid building raw HTML from provider/user values.
- Provide loading, empty, stale, unauthorized, forbidden, retry and dependency-degraded states.
- Make forms keyboard accessible, labels explicit and status changes announced.
- Keep navigation and page code separate from domain formatting and network access.
- Lazy-load heavy inspection panels only when useful, without breaking core navigation.

## 7. Console information architecture

Proposed navigation:

- Overview — workspace health, recent decisions, connected targets, job queue and setup tasks.
- Decision Studio — workload request builder, policy selection, decision explanation and comparison.
- Infrastructure — provider connections, targets, capabilities, regions, health and quota.
- Policies — profiles, custom policies, versions, simulations and approvals.
- Workflows — hybrid plan builder, jobs, steps, attempts and cancellation.
- Observability — decision activity, provider health, reliability, latency, outcomes and usage.
- Access — members, roles, API keys, identity settings and audit.
- Developer tools — API Lab, SDK quick start, CLI and webhook delivery.

The dashboard must render live values from tenant-scoped API state. Illustrative marketing/demo values must be labelled as examples and never mixed with customer telemetry.

## 8. Authentication UX

For the managed console, use OIDC and server-managed sessions. Do not ask end users to paste an organisation-wide admin API key into the browser.

For self-hosted API-key mode, keep the existing system-access flow as an explicit operator fallback. Show which tenant/environment the current credential represents and which scopes are active. Never display a secret again after key creation.

Changing workspaces or accounts should:
1. Invalidate outstanding requests.
2. Clear all tenant-scoped client caches and UI state.
3. Request the new workspace context from the server.
4. Load only resources allowed for the new context.
5. Display an explicit access-context indicator.

## 9. SDK and CLI

The SDK should remain thin and use the same API contract as the console. Add typed request/response models or generated declarations when schemas stabilize. It should support:
- session or API-key authentication appropriate to the client type;
- timeout and AbortSignal propagation;
- idempotency keys for mutating operations;
- consistent typed API errors;
- job polling or event subscription helpers;
- safe pagination;
- no implicit logging of payloads or credentials.

The CLI should use environment variables or OS credential storage for secrets, redact them in debug output and make destructive operations require an explicit confirmation/flag. Operational commands must expose whether data is local, shared or durable.

## 10. API Lab safety

Retain a reviewed endpoint catalogue. It must not become an arbitrary URL proxy.

For each exposed operation, the UI should show method, path, required scope, side-effect classification, sample body, response and request ID. Hide or disable actions the current credential cannot perform. Never allow provider secret material to be read or copied from the browser.

## 11. Testing the user experience

- Unit tests for formatters, permission visibility and state transitions.
- API client tests for timeout, retry, authentication and context switching.
- Browser E2E tests for the north-star journey from workspace creation to decision and job status.
- Accessibility checks for keyboard navigation, focus handling, colour contrast and announced errors.
- Contract tests that compare browser requests to OpenAPI.
- Regression tests ensuring no cached data from one tenant appears after switching accounts/workspaces.

The UX acceptance test must use a real seeded test tenant and actual API calls, not a hardcoded sample dashboard.
