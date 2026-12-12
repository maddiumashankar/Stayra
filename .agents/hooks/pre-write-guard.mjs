#!/usr/bin/env node
/**
 * PreToolUse guard for write_file and edit_file.
 * 1. Blocks writing outside the Stayra workspace (and agent artifact dir).
 * 2. Blocks unmistakable secret/credential/private-registry leaks before disk write.
 */

import fs from 'node:fs';
import path from 'node:path';

const BLOCKED_PATTERNS = [
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'Private key material cannot be written into source files.'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS Access Key ID literal cannot be committed into source files.'],
  [/\b(?:rzp_live_|sk_live_|rk_live_)[A-Za-z0-9]{10,}\b/, 'Live payment gateway secret key cannot be written into source files.'],
  [/\bAIzaSy[0-9A-Za-z_-]{33}\b/, 'Google/Gemini API key literal cannot be written into source files.'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/, 'GitHub token literal cannot be written into source files.'],
  [/npm\.shipsy\.in/, "Private registry URL 'npm.shipsy.in' is prohibited in this repository."],
  [/\$(?:queryRawUnsafe|executeRawUnsafe)\b/, 'Unsafe raw SQL method ($queryRawUnsafe/$executeRawUnsafe) is prohibited.'],
];

function emit(decision, reason = '') {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(payload));
  process.exit(0);
}

function safeRealpath(p) {
  try {
    return fs.realpathSync(path.resolve(p));
  } catch {
    return path.resolve(p);
  }
}

function main() {
  let data = {};
  try {
    const raw = fs.readFileSync(0, 'utf8');
    if (raw.trim()) data = JSON.parse(raw);
  } catch {
    emit('allow');
  }

  const args = data?.toolCall?.args || {};
  const targetPath = args.Path;
  if (!targetPath) {
    emit('allow');
  }

  const resolved = safeRealpath(targetPath);
  const allowedRoots = (data.workspacePaths || []).map(safeRealpath);
  if (data.artifactDirectoryPath) {
    allowedRoots.push(safeRealpath(data.artifactDirectoryPath));
  }

  if (
    allowedRoots.length > 0 &&
    !allowedRoots.some((root) => resolved === root || resolved.startsWith(root + path.sep))
  ) {
    emit('deny', `Blocked write outside Stayra project workspace: ${targetPath}`);
  }

  if (
    resolved.includes(`${path.sep}.agents${path.sep}`) ||
    resolved.includes(`${path.sep}.github${path.sep}`) ||
    resolved.endsWith(`${path.sep}security-guardrail.md`)
  ) {
    emit('allow');
  }

  const textChunks = [];
  if (typeof args.Content === 'string') textChunks.push(args.Content);
  if (typeof args.Replacement === 'string') textChunks.push(args.Replacement);
  if (Array.isArray(args.Edits)) {
    for (const edit of args.Edits) {
      if (edit && typeof edit.Replacement === 'string') {
        textChunks.push(edit.Replacement);
      }
    }
  }

  const combined = textChunks.join('\n');
  for (const [pattern, msg] of BLOCKED_PATTERNS) {
    if (pattern.test(combined)) {
      emit('deny', `Stayra Security Guard blocked write to ${path.basename(targetPath)}: ${msg}`);
    }
  }

  emit('allow');
}

main();
