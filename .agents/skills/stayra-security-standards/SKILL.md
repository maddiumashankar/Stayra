---
name: stayra-security-standards
description: >-
  Security and code standardization scanner for the Stayra monorepo.
  Use when writing, reviewing, or refactoring backend (NestJS/Prisma), mobile (Expo/React Native),
  or shared package code to prevent secret/PII leakage, injection flaws, missing RBAC guards,
  unvalidated inputs, and unstructured code.
---

# Stayra Security & Standardization Audit Skill

Use this skill during and after code changes across `apps/backend`, `apps/mobile`, and `packages/*` to guarantee zero security leakage and consistent monorepo architecture as defined in [security-guardrail.md](../../../security-guardrail.md).

## Audit Workflow

1. **Run the Automated Static Scanner** (same check enforced by [security-standards.yml](../../../.github/workflows/security-standards.yml)):
   ```bash
   npm run security:scan
   ```

2. **Inspect Findings by Severity**:
   - **HIGH (Blocks CI & Must Fix Immediately):** Hardcoded credentials/private keys/live tokens, raw unsafe SQL (`$queryRawUnsafe`/`$executeRawUnsafe`), code injection (`eval`, `new Function`), disabled TLS verification, private registry URLs (`npm.shipsy.in`), or backend secrets referenced in `apps/mobile`.
   - **MEDIUM (Fix Before Completing Task):** NestJS mutation endpoints missing `ZodValidationPipe`, NestJS routes missing `@UseGuards(JwtAuthGuard)` / `@Public()`, unguarded fallback JWT secrets, or cross-workspace relative imports (`../../packages/...`).
   - **LOW / STYLE (Keep Code Structured):** `console.log` in backend `src/` (use NestJS `Logger`) or raw `fetch()` inside mobile UI screens (`apps/mobile/app/**`) instead of `apps/mobile/src/services/`.

3. **Manual Architecture Review**:
   Cross-check new modules against [checklist.md](./references/checklist.md) for ownership isolation (`PropertyOwnershipGuard` / tenant scoping), transactional integrity (`prisma.$transaction`), and DTO mapping.

4. **Final Verification Gate**:
   Run build, type-checking, and unit tests after fixing any findings:
   ```bash
   npm run security:scan && npm run build && npm run type-check && npm test
   ```
