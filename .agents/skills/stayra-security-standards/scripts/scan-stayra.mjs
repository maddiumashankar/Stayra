#!/usr/bin/env node
/**
 * Stayra Security & Standardization Scanner
 * Scans apps/backend, apps/mobile, packages/*, and dependency manifests for
 * security leakage, missing validation/RBAC guards, and unstructured patterns.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');

const SCAN_DIRS = [
  path.join(ROOT, 'apps', 'backend', 'src'),
  path.join(ROOT, 'apps', 'mobile', 'app'),
  path.join(ROOT, 'apps', 'mobile', 'src'),
  path.join(ROOT, 'packages'),
];

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.expo', 'coverage']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.json']);

const SECRET_PATTERNS = [
  ['SEC-001', 'HIGH', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'Private key material detected in source.'],
  ['SEC-002', 'HIGH', /\bAKIA[0-9A-Z]{16}\b/, 'AWS Access Key ID literal detected.'],
  ['SEC-003', 'HIGH', /\b(?:rzp_live_|sk_live_|rk_live_)[A-Za-z0-9]{10,}\b/, 'Live payment gateway secret key detected.'],
  ['SEC-004', 'HIGH', /\bAIzaSy[0-9A-Za-z_-]{33}\b/, 'Google/Gemini API key literal detected.'],
  ['SEC-005', 'HIGH', /\bgh[pousr]_[A-Za-z0-9]{20,}\b/, 'GitHub personal/OAuth token literal detected.'],
];

const UNSAFE_CODE_PATTERNS = [
  ['INJ-001', 'HIGH', /\$(?:queryRawUnsafe|executeRawUnsafe)\b/, 'Unsafe raw SQL method prohibited; use Prisma methods or tagged $queryRaw.'],
  ['INJ-002', 'HIGH', /\beval\s*\(/, 'Dynamic eval() is prohibited.'],
  ['INJ-003', 'HIGH', /\bnew\s+Function\s*\(/, 'Dynamic Function() constructor is prohibited.'],
  ['XSS-001', 'HIGH', /\bdangerouslySetInnerHTML\b/, 'dangerouslySetInnerHTML is prohibited without explicit sanitization.'],
  ['TLS-001', 'HIGH', /rejectUnauthorized\s*:\s*false/, 'Disabling TLS certificate verification is prohibited.'],
];

const MOBILE_SECRET_LEAK_RE = /\b(?:JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|S3_SECRET_KEY)\b/;
const CROSS_WORKSPACE_IMPORT_RE = /from\s+['"](?:\.\.\/)+packages\//;
const SENSITIVE_PII_FIELDS_RE = /\b(?:bankAccountNumber|bankIfscCode|kycDocumentS3Key)\b/;
const FALLBACK_SECRET_RE = /JWT_(?:ACCESS|REFRESH)_SECRET['"]?\s*\)\s*\|\|\s*['"][^'"]+['"]/m;

function rel(filePath) {
  return path.relative(ROOT, filePath).replace(/\\/g, '/');
}

function* walkFiles(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walkFiles(fullPath);
    } else if (CODE_EXTS.has(path.extname(entry.name))) {
      yield fullPath;
    }
  }
}

function checkManifests(findings) {
  const manifestPaths = [
    path.join(ROOT, 'package.json'),
    path.join(ROOT, 'package-lock.json'),
    path.join(ROOT, 'apps', 'backend', 'package.json'),
    path.join(ROOT, 'apps', 'mobile', 'package.json'),
  ];

  for (const filePath of manifestPaths) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('npm.shipsy.in')) {
        findings.push({
          severity: 'HIGH',
          rule: 'REG-001',
          file: rel(filePath),
          line: i + 1,
          message: "Private registry URL 'npm.shipsy.in' found in dependency manifest.",
        });
        break;
      }
    }
  }
}

function checkNestController(filePath, text, lines, findings) {
  const relPath = rel(filePath);
  const fileName = path.basename(filePath);
  const isHealth = fileName === 'health.controller.ts';
  const isAuth = fileName === 'auth.controller.ts';

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('@Body(') && !lines[i].includes('ZodValidationPipe')) {
      findings.push({
        severity: 'MEDIUM',
        rule: 'VAL-001',
        file: relPath,
        line: i + 1,
        message: '@Body() used without ZodValidationPipe; validate inputs with @stayra/validation-schemas.',
      });
    }
  }

  if (!isHealth && !isAuth) {
    const hasGuard = text.includes('JwtAuthGuard') || text.includes('@Public(');
    if (!hasGuard) {
      findings.push({
        severity: 'MEDIUM',
        rule: 'AUTH-001',
        file: relPath,
        line: 1,
        message: 'Controller has neither JwtAuthGuard nor explicit @Public() opt-in.',
      });
    }
  }
}

function scanFile(filePath, findings) {
  const relPath = rel(filePath);
  const fileName = path.basename(filePath);
  const isTest = fileName.endsWith('.spec.ts') || fileName.endsWith('.test.ts') || fileName.endsWith('.test.tsx');
  const isBackendSrc = relPath.startsWith('apps/backend/src/');
  const isMobile = relPath.startsWith('apps/mobile/');
  const isMobileScreen = relPath.startsWith('apps/mobile/app/');

  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    for (const [rule, severity, pattern, message] of SECRET_PATTERNS) {
      if (pattern.test(line)) {
        findings.push({ severity, rule, file: relPath, line: lineNum, message });
      }
    }

    for (const [rule, severity, pattern, message] of UNSAFE_CODE_PATTERNS) {
      if (pattern.test(line)) {
        findings.push({ severity, rule, file: relPath, line: lineNum, message });
      }
    }

    if (isMobile && MOBILE_SECRET_LEAK_RE.test(line)) {
      findings.push({
        severity: 'HIGH',
        rule: 'SEC-006',
        file: relPath,
        line: lineNum,
        message: 'Backend secret identifier referenced inside mobile client code.',
      });
    }

    if (CROSS_WORKSPACE_IMPORT_RE.test(line)) {
      findings.push({
        severity: 'MEDIUM',
        rule: 'STD-001',
        file: relPath,
        line: lineNum,
        message: "Relative cross-workspace import to packages/*; import via '@stayra/*' package name instead.",
      });
    }

    if (isBackendSrc && !isTest) {
      if (SENSITIVE_PII_FIELDS_RE.test(line)) {
        findings.push({
          severity: 'MEDIUM',
          rule: 'PII-001',
          file: relPath,
          line: lineNum,
          message: 'Sensitive PII/bank field referenced in backend source; verify it is masked and never exposed in DTOs.',
        });
      }

      if (line.includes('console.log(')) {
        findings.push({
          severity: 'LOW',
          rule: 'STD-002',
          file: relPath,
          line: lineNum,
          message: 'console.log() used in backend src; use NestJS Logger instead.',
        });
      }
    }

    if (isMobileScreen && /\bfetch\s*\(/.test(line)) {
      findings.push({
        severity: 'LOW',
        rule: 'STD-003',
        file: relPath,
        line: lineNum,
        message: 'Direct fetch() call in UI screen; move HTTP logic to apps/mobile/src/services/.',
      });
    }
  }

  if (isBackendSrc && !isTest) {
    const match = FALLBACK_SECRET_RE.exec(text);
    if (match && !text.includes('NODE_ENV')) {
      const lineNum = text.slice(0, match.index).split('\n').length;
      findings.push({
        severity: 'MEDIUM',
        rule: 'SEC-007',
        file: relPath,
        line: lineNum,
        message: "Hardcoded fallback JWT secret without production guard (fail closed when NODE_ENV === 'production').",
      });
    }
  }

  if (isBackendSrc && fileName.endsWith('.controller.ts') && !isTest) {
    checkNestController(filePath, text, lines, findings);
  }
}

function main() {
  const findings = [];
  checkManifests(findings);

  for (const dir of SCAN_DIRS) {
    for (const filePath of walkFiles(dir)) {
      scanFile(filePath, findings);
    }
  }

  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.file.localeCompare(b.file) || a.line - b.line);

  const high = findings.filter((f) => f.severity === 'HIGH').length;
  const med = findings.filter((f) => f.severity === 'MEDIUM').length;
  const low = findings.filter((f) => f.severity === 'LOW').length;

  console.log('Stayra Security & Standardization Scan');
  console.log('==========================================');

  if (findings.length === 0) {
    console.log('PASS: 0 issues detected across backend, mobile, packages, and manifests.');
    process.exit(0);
  }

  for (const f of findings) {
    console.log(`[${f.severity}] ${f.rule} ${f.file}:${f.line} - ${f.message}`);
  }

  console.log('------------------------------------------');
  console.log(`Summary: ${high} HIGH, ${med} MEDIUM, ${low} LOW`);

  process.exit(high > 0 ? 1 : 0);
}

main();
