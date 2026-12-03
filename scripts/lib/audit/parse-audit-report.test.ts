import { describe } from 'vitest';

import { test } from '#testing/test.ts';

import { parseAuditReport } from './parse-audit-report.ts';

interface MalformedCase {
  readonly name: string;
  readonly json: unknown;
  readonly error: string;
}

describe('parseAuditReport', () => {
  test('reads advisories from via objects and package names from via strings', ({ expect }) => {
    expect(parseAuditReport(tarReport())).toStrictEqual({
      ok: true,
      value: {
        advisories: [
          {
            id: 'GHSA-25mm-r35j-6hgm',
            packageName: 'tar',
            severity: 'high',
            title: 'node-tar UnpackSync never completes',
            url: 'https://github.com/advisories/GHSA-25mm-r35j-6hgm',
          },
          {
            id: 'npm:1251999',
            packageName: 'tar',
            severity: 'low',
            title: 'an advisory with no GHSA id',
            url: 'https://example.com/advisory',
          },
        ],
        packages: [
          { name: 'tar', severity: 'high', via: [] },
          { name: 'node-gyp', severity: 'high', via: ['tar'] },
        ],
      },
    });
  });

  test.for(malformedCases())('rejects $name', (row, { expect }) => {
    expect(parseAuditReport(row.json)).toStrictEqual({ ok: false, error: row.error });
  });
});

function malformedCases(): MalformedCase[] {
  return [
    { name: 'a non-object', json: 'x', error: 'the audit output is not a JSON object' },
    {
      name: 'an npm error',
      json: { error: { code: 'ENOLOCK', summary: 'no lockfile' } },
      error: 'npm audit failed: no lockfile',
    },
    {
      name: 'another report version',
      json: { auditReportVersion: 1, vulnerabilities: {} },
      error: 'unsupported auditReportVersion: 1',
    },
    {
      name: 'an unknown severity',
      json: { auditReportVersion: 2, vulnerabilities: { tar: { severity: 'severe', via: [] } } },
      error: 'tar: unknown severity severe',
    },
    {
      name: 'an advisory without a url',
      json: {
        auditReportVersion: 2,
        vulnerabilities: {
          tar: {
            severity: 'high',
            via: [{ source: 1, name: 'tar', title: 't', severity: 'high' }],
          },
        },
      },
      error: 'tar: an advisory lacks its source, title or url',
    },
  ];
}

function tarReport(): unknown {
  return {
    auditReportVersion: 2,
    vulnerabilities: {
      tar: {
        name: 'tar',
        severity: 'high',
        isDirect: false,
        via: [
          {
            source: 1_251_052,
            name: 'tar',
            dependency: 'tar',
            title: 'node-tar UnpackSync never completes',
            url: 'https://github.com/advisories/GHSA-25mm-r35j-6hgm',
            severity: 'high',
            cwe: ['CWE-667'],
            range: '>=7.5.22 <8.0.0',
          },
          {
            source: 1_251_999,
            name: 'tar',
            dependency: 'tar',
            title: 'an advisory with no GHSA id',
            url: 'https://example.com/advisory',
            severity: 'low',
            range: '<8.0.0',
          },
        ],
        effects: ['node-gyp'],
        range: '<=8.0.1',
        nodes: ['node_modules/tar'],
        fixAvailable: true,
      },
      'node-gyp': {
        name: 'node-gyp',
        severity: 'high',
        isDirect: false,
        via: ['tar'],
        effects: [],
        range: '*',
        nodes: ['node_modules/node-gyp'],
        fixAvailable: true,
      },
    },
    metadata: { vulnerabilities: { high: 2, total: 2 } },
  };
}
