import { err } from '../../../src/x/result/err.ts';
import { ok } from '../../../src/x/result/ok.ts';
import type { Result } from '../../../src/x/result/result.ts';

import type { AuditAdvisory, AuditPackage, AuditReport, AuditSeverity } from './audit-report.ts';

type JsonObject = Readonly<Record<string, unknown>>;

interface ParsedVia {
  readonly advisories: readonly AuditAdvisory[];
  readonly via: readonly string[];
}

interface ParsedPackage extends ParsedVia {
  readonly severity: AuditSeverity;
}

const severities: ReadonlySet<string> = new Set(['info', 'low', 'moderate', 'high', 'critical']);
const ghsaInUrl = /\/(?<id>GHSA-[2-9cfghjmpqrvwx]{4}-[2-9cfghjmpqrvwx]{4}-[2-9cfghjmpqrvwx]{4})$/u;

/**
 * Reads the output of `npm audit --json` (report version 2). Each vulnerable package lists in
 * `via` either advisory objects (which carry the advisory's URL, severity and title) or the names
 * of other vulnerable packages it is vulnerable through.
 */
export function parseAuditReport(json: unknown): Result<AuditReport, string> {
  if (!isObject(json)) {
    return err('the audit output is not a JSON object');
  }
  if (isObject(json['error'])) {
    return err(`npm audit failed: ${summaryFrom(json['error'])}`);
  }
  if (json['auditReportVersion'] !== 2) {
    return err(`unsupported auditReportVersion: ${String(json['auditReportVersion'])}`);
  }
  const vulnerabilities = json['vulnerabilities'];
  if (!isObject(vulnerabilities)) {
    return err('the audit output has no vulnerabilities object');
  }
  const advisories: AuditAdvisory[] = [];
  const packages: AuditPackage[] = [];
  for (const [name, entry] of Object.entries(vulnerabilities)) {
    const parsed = parsePackage(name, entry);
    if (!parsed.ok) {
      return parsed;
    }
    advisories.push(...parsed.value.advisories);
    packages.push({ name, severity: parsed.value.severity, via: parsed.value.via });
  }
  return ok({ advisories, packages });
}

function parsePackage(name: string, entry: unknown): Result<ParsedPackage, string> {
  if (!isObject(entry)) {
    return err(`${name}: not an object`);
  }
  const severity = entry['severity'];
  if (!isSeverity(severity)) {
    return err(`${name}: unknown severity ${String(severity)}`);
  }
  const via = entry['via'];
  if (!Array.isArray(via)) {
    return err(`${name}: via is not an array`);
  }
  const parsed = parseVia(name, via);
  if (!parsed.ok) {
    return parsed;
  }
  return ok({ ...parsed.value, severity });
}

function parseVia(name: string, entries: readonly unknown[]): Result<ParsedVia, string> {
  const advisories: AuditAdvisory[] = [];
  const via: string[] = [];
  for (const entry of entries) {
    if (typeof entry === 'string') {
      via.push(entry);
      continue;
    }
    const advisory = parseAdvisory(name, entry);
    if (!advisory.ok) {
      return advisory;
    }
    advisories.push(advisory.value);
  }
  return ok({ advisories, via });
}

function parseAdvisory(name: string, entry: unknown): Result<AuditAdvisory, string> {
  if (!isObject(entry)) {
    return err(`${name}: a via entry is neither a package name nor an advisory`);
  }
  const { source, title, url } = entry;
  if (typeof source !== 'number' || typeof title !== 'string' || typeof url !== 'string') {
    return err(`${name}: an advisory lacks its source, title or url`);
  }
  const packageName = entry['name'];
  if (packageName !== name) {
    return err(`${name}: advisory ${url} names package ${String(packageName)}`);
  }
  const { severity } = entry;
  if (!isSeverity(severity)) {
    return err(`${name}: advisory ${url} has unknown severity ${String(severity)}`);
  }
  return ok({ id: advisoryIdFrom(url, source), packageName: name, severity, title, url });
}

function summaryFrom(error: JsonObject): string {
  const { summary } = error;
  if (typeof summary === 'string') {
    return summary;
  }
  return 'no summary';
}

function advisoryIdFrom(url: string, source: number): string {
  const id = ghsaInUrl.exec(url)?.groups?.['id'];
  if (id === undefined) {
    return `npm:${String(source)}`;
  }
  return id;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSeverity(value: unknown): value is AuditSeverity {
  return typeof value === 'string' && severities.has(value);
}
