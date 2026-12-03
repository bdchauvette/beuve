import { describe } from 'vitest';

import { okValueFrom } from '#testing/ok-value-from.ts';
import { test } from '#testing/test.ts';

import { applyAuditExceptions } from './apply-audit-exceptions.ts';
import type { AuditException } from './audit-exception.ts';
import type { AuditSeverity } from './audit-report.ts';
import { parseAuditReport } from './parse-audit-report.ts';

interface Advisory {
  readonly id: string;
  readonly severity: AuditSeverity;
}

interface VulnerablePackage {
  readonly name: string;
  readonly severity: AuditSeverity;
  readonly advisories?: readonly Advisory[];
  readonly via?: readonly string[];
}

interface Case {
  readonly name: string;
  readonly packages: readonly VulnerablePackage[];
  readonly exceptions: readonly AuditException[];
  readonly passed: boolean;
  readonly failing: readonly string[];
  readonly unexplained: readonly string[];
  readonly excepted: readonly string[];
  readonly expired: readonly string[];
  readonly stale: readonly string[];
}

describe('applyAuditExceptions', () => {
  test.for(cases())('$name', (row, { expect }) => {
    const report = okValueFrom(parseAuditReport(auditJson(row.packages)));
    const outcome = applyAuditExceptions({
      report,
      exceptions: row.exceptions,
      today: Temporal.PlainDate.from('2026-12-03'),
    });

    expect({
      passed: outcome.passed,
      failing: outcome.failing.map((advisory) => `${advisory.packageName} ${advisory.id}`),
      unexplained: outcome.unexplained.map((entry) => entry.name),
      excepted: outcome.excepted.map(({ advisory }) => `${advisory.packageName} ${advisory.id}`),
      expired: outcome.expired.map((exception) => exception.id),
      stale: outcome.stale.map((exception) => exception.id),
    }).toStrictEqual({
      passed: row.passed,
      failing: row.failing,
      unexplained: row.unexplained,
      excepted: row.excepted,
      expired: row.expired,
      stale: row.stale,
    });
  });
});

function cases(): Case[] {
  const tarA = 'GHSA-25mm-r35j-6hgm';
  const tarB = 'GHSA-mhqm-9wj8-w7r4';
  const tarModerate = 'GHSA-p96f-8xj2-g85p';
  const other = 'GHSA-g3hv-75wg-m249';
  const tar = (advisories: readonly Advisory[]): VulnerablePackage => {
    return { name: 'tar', severity: 'high', advisories };
  };
  const gyp: VulnerablePackage = { name: 'node-gyp', severity: 'high', via: ['tar'] };
  const none = { failing: [], unexplained: [], excepted: [], expired: [], stale: [] };
  return [
    { name: 'passes with no advisories', packages: [], exceptions: [], passed: true, ...none },
    {
      name: 'passes when every high advisory is excepted, through dependents too',
      packages: [tar([high(tarA), high(tarB), moderate(tarModerate)]), gyp],
      exceptions: [exception(tarA), exception(tarB)],
      passed: true,
      ...none,
      excepted: [`tar ${tarA}`, `tar ${tarB}`],
    },
    {
      name: 'fails on a new advisory in a package that has exceptions',
      packages: [tar([high(tarA), high(tarB)]), gyp],
      exceptions: [exception(tarA)],
      passed: false,
      ...none,
      failing: [`tar ${tarB}`],
      excepted: [`tar ${tarA}`],
    },
    {
      name: 'fails on a high advisory in another package',
      packages: [
        tar([high(tarA)]),
        { name: 'minimatch', severity: 'high', advisories: [high(other)] },
      ],
      exceptions: [exception(tarA)],
      passed: false,
      ...none,
      failing: [`minimatch ${other}`],
      excepted: [`tar ${tarA}`],
    },
    {
      name: 'fails on a critical advisory',
      packages: [{ name: 'minimatch', severity: 'critical', advisories: [critical(other)] }],
      exceptions: [],
      passed: false,
      ...none,
      failing: [`minimatch ${other}`],
    },
    {
      name: 'does not let an exception for one package accept the same id in another',
      packages: [{ name: 'minimatch', severity: 'high', advisories: [high(tarA)] }],
      exceptions: [exception(tarA)],
      passed: false,
      ...none,
      failing: [`minimatch ${tarA}`],
      stale: [tarA],
    },
    {
      name: 'passes on moderate advisories with no exceptions',
      packages: [{ name: 'tar', severity: 'moderate', advisories: [moderate(tarModerate)] }],
      exceptions: [],
      passed: true,
      ...none,
    },
    {
      name: 'fails on an expired exception, which then accepts nothing',
      packages: [tar([high(tarA)])],
      exceptions: [exception(tarA, Temporal.PlainDate.from('2026-12-02'))],
      passed: false,
      ...none,
      failing: [`tar ${tarA}`],
      expired: [tarA],
    },
    {
      name: 'still accepts on the expires day',
      packages: [tar([high(tarA)])],
      exceptions: [exception(tarA, Temporal.PlainDate.from('2026-12-03'))],
      passed: true,
      ...none,
      excepted: [`tar ${tarA}`],
    },
    {
      name: 'warns about a stale exception without failing',
      packages: [tar([high(tarA)])],
      exceptions: [exception(tarA), exception(tarB)],
      passed: true,
      ...none,
      excepted: [`tar ${tarA}`],
      stale: [tarB],
    },
    {
      name: 'fails on an expired exception even when it is stale',
      packages: [],
      exceptions: [exception(tarA, Temporal.PlainDate.from('2026-11-30'))],
      passed: false,
      ...none,
      expired: [tarA],
    },
    {
      name: 'fails on a high package that no high advisory below it explains',
      packages: [{ name: 'app-builder-lib', severity: 'high', via: ['minimatch'] }],
      exceptions: [],
      passed: false,
      ...none,
      unexplained: ['app-builder-lib'],
    },
  ];
}

function high(id: string): Advisory {
  return { id, severity: 'high' };
}

function moderate(id: string): Advisory {
  return { id, severity: 'moderate' };
}

function critical(id: string): Advisory {
  return { id, severity: 'critical' };
}

function exception(
  id: string,
  expires: Temporal.PlainDate = Temporal.PlainDate.from('2027-01-02'),
): AuditException {
  return {
    id,
    packageName: 'tar',
    reason: 'build tools only',
    adr: '0164',
    expires,
  };
}

function auditJson(packages: readonly VulnerablePackage[]): unknown {
  return {
    auditReportVersion: 2,
    vulnerabilities: Object.fromEntries(
      packages.map((entry) => {
        const advisories = (entry.advisories ?? []).map((advisory, index) => {
          return {
            source: index + 1,
            name: entry.name,
            dependency: entry.name,
            title: `${entry.name} advisory ${advisory.id}`,
            url: `https://github.com/advisories/${advisory.id}`,
            severity: advisory.severity,
            range: '<8.0.0',
          };
        });
        return [
          entry.name,
          {
            name: entry.name,
            severity: entry.severity,
            via: [...advisories, ...(entry.via ?? [])],
          },
        ];
      }),
    ),
    metadata: {},
  };
}
