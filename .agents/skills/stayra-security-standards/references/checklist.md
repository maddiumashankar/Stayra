# Stayra Security & Standardization Checklist

## 1. Backend (NestJS + Prisma)
- **Module Layout:** Place every feature in `apps/backend/src/modules/<feature>/` with:
  - `<feature>.module.ts`
  - `<feature>.controller.ts`
  - `<feature>.service.ts`
  - `<feature>.service.spec.ts`
- **Authentication & RBAC:**
  - Protect routes with `@UseGuards(JwtAuthGuard)` (or `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(...)`).
  - Explicitly mark intentionally open endpoints (e.g., `/health`, `/auth/otp/send`, `/auth/otp/verify`) with `@Public()`.
  - Enforce ownership checks in services/guards so an `OWNER` cannot access another owner's property and a `RESIDENT` cannot access another resident's tenancy, bill, or complaint.
- **Validation & Type Safety:**
  - Define Zod schemas in `packages/validation-schemas/src/<domain>.schema.ts` and validate request bodies via `new ZodValidationPipe(<schema>)`.
  - Define DTO/response interfaces in `packages/shared-types/src/<domain>.types.ts`.
  - Explicitly whitelist returned fields; never return `bankAccountNumber`, `bankIfscCode`, `kycDocumentS3Key`, or password hashes in public or resident payloads.
- **Database & Financial Integrity:**
  - Never call `$queryRawUnsafe` or `$executeRawUnsafe`.
  - Wrap multi-step state changes (bed reservation + tenancy status, double-entry ledger debit/credit, SLA credit offset) in `this.prisma.$transaction(async (tx) => { ... })`.
  - Use NestJS `new Logger(ClassName.name)` for logging; never log OTPs, tokens, or secrets.

## 2. Mobile (Expo Router + React Native)
- **Layer Separation:**
  - `apps/mobile/app/**`: Screens and navigation routes only; zero direct `fetch()` calls.
  - `apps/mobile/src/services/**`: Typed API clients (`ApiClient`) and secure storage (`storage.ts` using `expo-secure-store` on native).
  - `apps/mobile/src/stores/**`: Zustand global state (`useStayraStore`).
  - `apps/mobile/src/components/common/**`: Reusable atomic UI components.
- **Client Security:**
  - Store JWT access/refresh tokens via `storage.ts`, never in plain AsyncStorage or hardcoded constants.
  - Never include server secrets (`JWT_*`, `RAZORPAY_KEY_SECRET`, `OPENAI_API_KEY`) in `apps/mobile` or `EXPO_PUBLIC_*` env vars.

## 3. Monorepo & Tooling
- Import workspace packages exclusively via `@stayra/shared-types` and `@stayra/validation-schemas`.
- Keep `package-lock.json` pointed strictly to `https://registry.npmjs.org/`.
- Never commit `.env` or `*.db` SQLite files.
