import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { errorFrom } from '../src/x/error/error-from.ts';
import { err } from '../src/x/result/err.ts';
import type { Result } from '../src/x/result/result.ts';

import { applyAuditExceptions } from './lib/audit/apply-audit-exceptions.ts';
import type { AuditOutcome } from './lib/audit/apply-audit-exceptions.ts';
import type { AuditException } from './lib/audit/audit-exception.ts';
import type { AuditReport } from './lib/audit/audit-report.ts';
import { parseAuditExceptions } from './lib/audit/parse-audit-exceptions.ts';
import { parseAuditReport } from './lib/audit/parse-audit-report.ts';

const exceptionsFile = path.join(import.meta.dirname, 'audit-exceptions.json');

await auditCi();

/**
 * `npm run audit:ci` (ADR 0103, 0164): runs `npm audit` on the lockfile and exits 1 on any high or
 * critical advisory that `scripts/audit-exceptions.json` does not accept by id, on an expired
 * exception, or on a malformed exceptions file. Exceptions that match nothing are warnings.
 * Needs no install: Node built-ins and `src/x` only.
 */
async function auditCi(): Promise<void> {
  const exceptions = await readExceptions();
  if (!exceptions.ok) {
    console.error(`audit-ci: FAIL ${exceptionsFile}: ${exceptions.error}`);
    process.exitCode = 1;
    return;
  }
  const report = runAudit();
  if (!report.ok) {
    console.error(`audit-ci: FAIL ${report.error}`);
    process.exitCode = 1;
    return;
  }
  const today = Temporal.Now.plainDateISO('UTC');
  const outcome = applyAuditExceptions({
    report: report.value,
    exceptions: exceptions.value,
    today,
  });
  console.log(`audit-ci: ${today.toString()} (UTC)`);
  const belowHigh = report.value.advisories.filter((advisory) => {
    return advisory.severity !== 'high' && advisory.severity !== 'critical';
  });
  console.log(
    `audit-ci: ${String(belowHigh.length)} moderate or lower advisories, not blocking (run npm audit to list them)`,
  );
  printOutcome(outcome);
  if (outcome.passed) {
    process.exitCode = 0;
  } else {
    process.exitCode = 1;
  }
}

async function readExceptions(): Promise<Result<AuditException[], string>> {
  try {
    const json: unknown = JSON.parse(await readFile(exceptionsFile, 'utf8'));
    return parseAuditExceptions(json);
  } catch (error: unknown) {
    return err(errorFrom(error).message);
  }
}

/** `--package-lock-only` audits the lockfile as CI does, whatever is installed locally. */
function runAudit(): Result<AuditReport, string> {
  const result = spawnSync('npm', ['audit', '--json', '--package-lock-only'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error !== undefined) {
    return err(`npm audit did not run: ${result.error.message}`);
  }
  try {
    const json: unknown = JSON.parse(result.stdout);
    return parseAuditReport(json);
  } catch (error: unknown) {
    return err(`npm audit printed no JSON: ${errorFrom(error).message}\n${result.stderr}`);
  }
}

function printOutcome(outcome: AuditOutcome): void {
  for (const { advisory, exception } of outcome.excepted) {
    console.log(
      `audit-ci: excepted ${advisory.packageName} ${advisory.severity} ${advisory.id} until ${exception.expires.toString()} (ADR ${exception.adr})`,
    );
  }
  for (const exception of outcome.stale) {
    console.warn(
      `audit-ci: WARNING ${exception.packageName} ${exception.id} matches no reported advisory: the exception is no longer needed, remove it`,
    );
  }
  for (const exception of outcome.expired) {
    console.error(
      `audit-ci: FAIL the exception for ${exception.packageName} ${exception.id} expired on ${exception.expires.toString()}: assess it afresh (ADR ${exception.adr}) and renew or remove it`,
    );
  }
  for (const advisory of outcome.failing) {
    console.error(
      `audit-ci: FAIL ${advisory.packageName} ${advisory.severity} ${advisory.id} ${advisory.title} ${advisory.url}`,
    );
  }
  for (const entry of outcome.unexplained) {
    console.error(
      `audit-ci: FAIL ${entry.name} is ${entry.severity} through ${entry.via.join(', ')}, and no high or critical advisory below it explains that`,
    );
  }
  console.log(
    `audit-ci: ${String(outcome.failing.length)} failing, ${String(outcome.excepted.length)} excepted, ${String(outcome.expired.length)} expired, ${String(outcome.stale.length)} stale`,
  );
}
