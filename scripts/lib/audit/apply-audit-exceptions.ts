import type { AuditException } from './audit-exception.ts';
import type { AuditAdvisory, AuditPackage, AuditReport, AuditSeverity } from './audit-report.ts';

/** What `applyAuditExceptions` compares. */
export interface ApplyAuditExceptionsOptions {
  readonly report: AuditReport;
  readonly exceptions: readonly AuditException[];
  /** Today in UTC: an exception applies through its `expires` day and fails the day after. */
  readonly today: Temporal.PlainDate;
}

/** An advisory an exception that has not expired accepts. */
export interface ExceptedAdvisory {
  readonly advisory: AuditAdvisory;
  readonly exception: AuditException;
}

/** The audit's verdict (ADR 0164). It passes when `failing`, `unexplained` and `expired` are empty. */
export interface AuditOutcome {
  readonly passed: boolean;
  /** High or critical advisories no live exception accepts. */
  readonly failing: readonly AuditAdvisory[];
  /** High or critical packages whose severity no high or critical advisory below them explains. */
  readonly unexplained: readonly AuditPackage[];
  readonly excepted: readonly ExceptedAdvisory[];
  /** Exceptions past their `expires` day; they accept nothing. */
  readonly expired: readonly AuditException[];
  /** Live exceptions that match no reported advisory: they can be removed. */
  readonly stale: readonly AuditException[];
}

const blockingSeverities: ReadonlySet<AuditSeverity> = new Set(['high', 'critical']);

/**
 * Applies the exceptions to an audit report. An exception accepts one advisory id in one package,
 * never a whole package, so a new advisory fails even in a package that already has exceptions. A
 * package vulnerable only through others is covered when every advisory below it is.
 */
export function applyAuditExceptions(options: ApplyAuditExceptionsOptions): AuditOutcome {
  const { report, exceptions, today } = options;
  const expired = exceptions.filter((exception) => {
    return Temporal.PlainDate.compare(today, exception.expires) > 0;
  });
  const live = exceptions.filter((exception) => !expired.includes(exception));
  const failing: AuditAdvisory[] = [];
  const excepted: ExceptedAdvisory[] = [];
  const matched = new Set<AuditException>();
  const seen = new Set<string>();
  for (const advisory of report.advisories) {
    const key = `${advisory.packageName} ${advisory.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const exception = live.find((candidate) => {
      return candidate.id === advisory.id && candidate.packageName === advisory.packageName;
    });
    if (exception !== undefined) {
      matched.add(exception);
      excepted.push({ advisory, exception });
    } else if (blockingSeverities.has(advisory.severity)) {
      failing.push(advisory);
    }
  }
  const stale = live.filter((exception) => !matched.has(exception));
  const unexplained = unexplainedPackages(report);
  return {
    passed: failing.length === 0 && unexplained.length === 0 && expired.length === 0,
    failing,
    unexplained,
    excepted,
    expired,
    stale,
  };
}

function unexplainedPackages(report: AuditReport): AuditPackage[] {
  const packages = new Map(
    report.packages.map((entry) => {
      return [entry.name, entry];
    }),
  );
  const blockingAdvisoryPackages = new Set(
    report.advisories
      .filter((advisory) => blockingSeverities.has(advisory.severity))
      .map((advisory) => advisory.packageName),
  );
  const isExplained = (start: AuditPackage): boolean => {
    const visited = new Set<string>();
    const pending = [start.name];
    for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
      if (visited.has(name)) {
        continue;
      }
      visited.add(name);
      if (blockingAdvisoryPackages.has(name)) {
        return true;
      }
      pending.push(...(packages.get(name)?.via ?? []));
    }
    return false;
  };
  return report.packages.filter((entry) => {
    return blockingSeverities.has(entry.severity) && !isExplained(entry);
  });
}
