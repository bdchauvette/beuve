import { err } from '../../../src/x/result/err.ts';
import { ok } from '../../../src/x/result/ok.ts';
import type { Result } from '../../../src/x/result/result.ts';

import type { AuditException } from './audit-exception.ts';

type JsonObject = Readonly<Record<string, unknown>>;

const ghsaId = /^GHSA-[2-9cfghjmpqrvwx]{4}-[2-9cfghjmpqrvwx]{4}-[2-9cfghjmpqrvwx]{4}$/u;
const adrNumber = /^\d{4}$/u;
const isoDate = /^\d{4}-\d{2}-\d{2}$/u;
const packageName = /^@?[\w.~/-]+$/u;
const lineBreak = /[\n\r]/u;
const fileKeys: ReadonlySet<string> = new Set(['$comment', 'exceptions']);
const exceptionKeys: ReadonlySet<string> = new Set(['id', 'package', 'reason', 'adr', 'expires']);

/**
 * Validates `scripts/audit-exceptions.json` strictly (ADR 0164): `{ "exceptions": [...] }`, each
 * entry exactly `id` (a GHSA id, listed once), `package`, `reason` (one line), `adr` (four digits)
 * and `expires` (`YYYY-MM-DD`). An optional top-level `$comment` is allowed.
 */
export function parseAuditExceptions(json: unknown): Result<AuditException[], string> {
  if (!isObject(json)) {
    return err('the exceptions file is not a JSON object');
  }
  const unknownKey = Object.keys(json).find((key) => !fileKeys.has(key));
  if (unknownKey !== undefined) {
    return err(`unknown key ${JSON.stringify(unknownKey)}`);
  }
  if ('$comment' in json && typeof json['$comment'] !== 'string') {
    return err('$comment is not a string');
  }
  const entries = json['exceptions'];
  if (!Array.isArray(entries)) {
    return err('exceptions is not an array');
  }
  const exceptions: AuditException[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    const parsed = parseException(entry);
    if (!parsed.ok) {
      return err(`exceptions[${String(index)}]: ${parsed.error}`);
    }
    if (seen.has(parsed.value.id)) {
      return err(`exceptions[${String(index)}]: ${parsed.value.id} is listed twice`);
    }
    seen.add(parsed.value.id);
    exceptions.push(parsed.value);
  }
  return ok(exceptions);
}

function parseException(entry: unknown): Result<AuditException, string> {
  if (!isObject(entry)) {
    return err('not an object');
  }
  const keys = Object.keys(entry);
  const unknownKey = keys.find((key) => !exceptionKeys.has(key));
  if (unknownKey !== undefined) {
    return err(`unknown key ${JSON.stringify(unknownKey)}`);
  }
  const { id } = entry;
  if (typeof id !== 'string' || !ghsaId.test(id)) {
    return err(`id ${JSON.stringify(id)} is not a GHSA id`);
  }
  const name = entry['package'];
  if (typeof name !== 'string' || !packageName.test(name)) {
    return err(`${id}: package ${JSON.stringify(name)} is not a package name`);
  }
  const { reason } = entry;
  if (typeof reason !== 'string' || reason.trim() === '' || lineBreak.test(reason)) {
    return err(`${id}: reason must be one non-empty line`);
  }
  const { adr } = entry;
  if (typeof adr !== 'string' || !adrNumber.test(adr)) {
    return err(`${id}: adr ${JSON.stringify(adr)} is not four digits`);
  }
  const date = parseDate(entry['expires']);
  if (!date.ok) {
    return err(`${id}: ${date.error}`);
  }
  return ok({ id, packageName: name, reason, adr, expires: date.value });
}

function parseDate(value: unknown): Result<Temporal.PlainDate, string> {
  if (typeof value !== 'string' || !isoDate.test(value)) {
    return err(`expires ${JSON.stringify(value)} is not YYYY-MM-DD`);
  }
  try {
    return ok(Temporal.PlainDate.from(value, { overflow: 'reject' }));
  } catch {
    return err(`expires ${value} is not a calendar date`);
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
