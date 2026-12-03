# LOCD Production Architecture Blueprint

**Status:** Working architecture proposal  
**Branch:** planning/production-architecture-blueprint  
**Baseline:** main at 14bf5ae4f00b291d98027f2a95d8717e90ea70a6 (28 November 2026)  
**Scope:** Future product architecture and implementation plan only. This blueprint does not change runtime behaviour.

## Why this blueprint exists

LOCD already contains a substantial decision-engine foundation: deterministic placement, workload-aware policies, target registries, provider adapters, hybrid-plan validation, guarded execution, tenant-scoped state contracts, PostgreSQL/SQLite implementations, a developer console, SDK/CLI surfaces and CI tests.

The next goal is not to add features independently. It is to turn those capabilities into one coherent, secure and operable application that developers and companies can actually integrate and run.

This folder records the architecture we intend to review before implementation. It separates facts about the current repository from proposed target design and decisions that still need product-owner approval.

## Read in this order

1. [Product scope and requirements](01-product-scope.md)
2. [Current-state architecture audit](02-current-state-audit.md)
3. [Target system architecture](03-target-system-architecture.md)
4. [Domain and data architecture](04-domain-and-data-architecture.md)
5. [Identity, security and tenancy](05-identity-security-architecture.md)
6. [Integrations and execution architecture](06-integrations-execution-architecture.md)
7. [API, frontend and developer experience](07-api-frontend-developer-experience.md)
8. [Infrastructure, reliability and operations](08-infrastructure-reliability-operations.md)
9. [Implementation roadmap and release gates](09-implementation-roadmap.md)
10. [Architecture decisions and open questions](10-architecture-decisions.md)

## Architecture status vocabulary

- **Implemented:** Present in the inspected baseline source.
- **Partial:** A working foundation exists, but the complete product capability is not present.
- **Proposed:** The intended future architecture; not implemented by this document.
- **Decision required:** A product or infrastructure choice that should be resolved before the related implementation phase.

## Non-negotiable working rules

- The main branch is the stable baseline. This planning branch is the place for architecture and design artefacts.
- No runtime code, feature behaviour, dependencies, deployment configuration or secrets are changed by this blueprint.
- Preserve the deterministic, explainable decision core and its vendor-neutral target contract.
- Keep policy eligibility separate from ranking. A high score must never override a hard privacy, residency, capability or SLO constraint.
- Keep provider credentials and customer workload payloads out of browser code, source control, normal logs and metadata telemetry.
- Tenant identity must come from authenticated server-side context, never from an untrusted request body.
- Treat estimated cost, latency, health and capacity as measured/configured signals with freshness and confidence—not guarantees.
- Do not call the product production-ready until storage durability, isolation, execution safety, backup/restore, monitoring and operational tests have passed.
- Prefer a modular JavaScript application and explicit service boundaries before considering microservices. Keep the existing plain-JavaScript frontend direction; no React or Next.js migration is assumed.

## Important boundary

The current repository is an early engineering foundation, not an externally audited or production-certified system. The checked-in Render Blueprint is a Free Preview profile with an ephemeral filesystem and live execution disabled. A successful CI run confirms the tested code paths, not the correctness of every real provider integration or production deployment.

All future implementation work must be planned as explicit, reviewable milestones with API/data contracts, migration strategy, tests, operational evidence and rollback steps.
