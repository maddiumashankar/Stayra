# Stayra Workspace Rules — Security & Code Standardization

You are working inside the **Stayra** monorepo (`/Users/umashankar/Desktop/Projects/Stayra`). Every file created or edited must comply with these mandatory standards.

---

## 1. Workspace & Environment Boundaries
- **Strict Project Boundary:** Never create, modify, or delete any file outside `/Users/umashankar/Desktop/Projects/Stayra` (except agent scratch/artifact files when required).
- **Package Registry Safety:** Never introduce private registry URLs (e.g., `npm.shipsy.in`) into `package.json`, `package-lock.json`, or `.npmrc`.
- **Environment Isolation:** Never commit `.env` files, `.db` files, or secrets. Keep `.env.example` free of real credentials.

---

## 2. Security & Zero-Leakage Standards
- **Zero Hardcoded Secrets:** Never hardcode JWT secrets, API keys, passwords, HMAC secrets, or OAuth tokens. Read them strictly via NestJS `ConfigService` (`configService.getOrThrow(...)` in production paths) or `process.env`.
- **PII & Sensitive Field Protection:**
  - Never expose sensitive DB columns (`bankAccountNumber`, `bankIfscCode`, `kycDocumentS3Key`, password hashes, OTP codes, raw refresh tokens) in API responses or logs.
  - Explicitly select or map DTO fields using `@stayra/shared-types` interfaces instead of returning raw Prisma objects blindly.
  - Never log OTPs, JWT tokens, authorization headers, or PII in production (`NODE_ENV === 'production'`).
- **SQL & Code Injection Prevention:**
  - Never use `prisma.$queryRawUnsafe` or `prisma.$executeRawUnsafe`. Use Prisma Client methods or parameterized `$queryRaw\`...\`` tagged templates only.
  - Never use `eval()`, `new Function()`, `child_process.exec()` with unsanitized input, `dangerouslySetInnerHTML`, or `rejectUnauthorized: false`.
- **Webhook & Payment Security:** All payment/external webhooks must verify HMAC signatures using constant-time comparison and enforce `idempotencyKey` uniqueness.

---

## 3. Auth, RBAC & Ownership Isolation
- **Default-Deny Authentication:** Every NestJS controller or route must enforce `@UseGuards(JwtAuthGuard)` unless explicitly marked `@Public()` (and justified, e.g., health check or OTP auth endpoints).
- **Role Enforcement:** Privileged endpoints must declare `@Roles(...)` and enforce `RolesGuard` (`RESIDENT`, `OWNER`, `STAFF`, `ADMIN`). Never trust client-supplied `userId` or `role` in request bodies for privilege decisions.
- **Resource Ownership Isolation:** Always verify that an `OWNER` owns the target `propertyId`/`roomId`/`billId`, and a `RESIDENT` owns the target `tenancyId`/`complaintId`/`billId`, throwing `ForbiddenException` (`403`) on mismatch.

---

## 4. Input Validation & API Structure
- **Zod Validation Everywhere:** Validate all `POST`, `PUT`, and `PATCH` request bodies (and non-trivial query params) using schemas from `@stayra/validation-schemas` and `ZodValidationPipe`.
- **Unified Response & Error Envelope:** Let `TransformInterceptor` wrap success responses and `AllExceptionsFilter` format errors. Never leak stack traces or internal DB details in client error messages.
- **Financial & AI Invariants:**
  - Double-entry ledger postings and tenancy/bed state transitions must run inside `prisma.$transaction(...)` with `idempotencyKey` and zero-sum (`debits === credits`) verification.
  - AI agents must never mutate the database directly; validate every tool call with Zod and write an entry to `ai_audit_logs`.

---

## 5. Monorepo Code Organization & Quality
- **Shared Packages:** Put cross-app DTOs/enums in `packages/shared-types` and Zod schemas in `packages/validation-schemas`. Import via `@stayra/shared-types` and `@stayra/validation-schemas`—never via relative paths across workspace boundaries.
- **NestJS Module Pattern:** Organize each backend domain under `apps/backend/src/modules/<domain>/` with `<domain>.module.ts`, `<domain>.controller.ts`, `<domain>.service.ts`, and `<domain>.service.spec.ts`. Use NestJS `Logger` instead of `console.log` in backend `src/`.
- **Mobile Client Standards:** Keep all HTTP calls inside `apps/mobile/src/services/`, state in `apps/mobile/src/stores/`, and tokens in `storage.ts` (`expo-secure-store` on native). Avoid raw `fetch` inside UI screen components.
- **Verification Gate:** After writing or editing code, activate the `stayra-security-standards` skill (or run `npm run security:scan`), `npm run type-check`, and `npm test` to confirm zero security leaks and full type compliance.
