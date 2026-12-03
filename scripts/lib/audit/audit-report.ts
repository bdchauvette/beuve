/** npm's severity levels, lowest first. */
export type AuditSeverity = 'info' | 'low' | 'moderate' | 'high' | 'critical';

/** One advisory against one package, as `npm audit --json` reports it in a `via` entry. */
export interface AuditAdvisory {
  /** The GitHub advisory id (`GHSA-xxxx-xxxx-xxxx`), or `npm:<source>` when the URL names none. */
  readonly id: string;
  readonly packageName: string;
  readonly severity: AuditSeverity;
  readonly title: string;
  readonly url: string;
}

/** A vulnerable package and the vulnerable packages it is vulnerable through. */
export interface AuditPackage {
  readonly name: string;
  readonly severity: AuditSeverity;
  readonly via: readonly string[];
}

/** What `npm audit --json` (report version 2) found. */
export interface AuditReport {
  readonly advisories: readonly AuditAdvisory[];
  readonly packages: readonly AuditPackage[];
}
