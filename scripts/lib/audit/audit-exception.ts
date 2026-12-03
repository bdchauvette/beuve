/** An advisory the audit accepts until `expires` (ADR 0164). */
export interface AuditException {
  /** The GitHub advisory id, `GHSA-xxxx-xxxx-xxxx`. */
  readonly id: string;
  readonly packageName: string;
  readonly reason: string;
  /** The ADR that records the risk assessment, as four digits. */
  readonly adr: string;
  /** The last day (UTC) the exception applies. */
  readonly expires: Temporal.PlainDate;
}
