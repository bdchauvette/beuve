import { describe } from 'vitest';

import { okValueFrom } from '#testing/ok-value-from.ts';
import { test } from '#testing/test.ts';

import { parseAuditExceptions } from './parse-audit-exceptions.ts';

interface MalformedCase {
  readonly name: string;
  readonly json: unknown;
  readonly error: string;
}

describe('parseAuditExceptions', () => {
  test('reads a well-formed file', ({ expect }) => {
    const exceptions = okValueFrom(
      parseAuditExceptions({ $comment: 'ADR 0164', exceptions: [entry()] }),
    );

    expect(exceptions).toStrictEqual([
      {
        id: 'GHSA-25mm-r35j-6hgm',
        packageName: 'tar',
        reason: 'Build tools only',
        adr: '0164',
        expires: Temporal.PlainDate.from('2027-01-02'),
      },
    ]);
  });

  test.for(malformedCases())('rejects $name', (row, { expect }) => {
    expect(parseAuditExceptions(row.json)).toStrictEqual({ ok: false, error: row.error });
  });
});

function malformedCases(): MalformedCase[] {
  return [
    { name: 'an array', json: [], error: 'the exceptions file is not a JSON object' },
    { name: 'a missing list', json: {}, error: 'exceptions is not an array' },
    {
      name: 'an unknown top-level key',
      json: { exceptions: [], extra: 1 },
      error: 'unknown key "extra"',
    },
    {
      name: 'an unknown entry key',
      json: { exceptions: [{ ...entry(), severity: 'high' }] },
      error: 'exceptions[0]: unknown key "severity"',
    },
    {
      name: 'a package name in place of an advisory id',
      json: { exceptions: [{ ...entry(), id: 'tar' }] },
      error: 'exceptions[0]: id "tar" is not a GHSA id',
    },
    {
      name: 'a missing package',
      json: { exceptions: [{ ...entry(), package: undefined }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: package undefined is not a package name',
    },
    {
      name: 'an empty reason',
      json: { exceptions: [{ ...entry(), reason: ' ' }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: reason must be one non-empty line',
    },
    {
      name: 'a multi-line reason',
      json: { exceptions: [{ ...entry(), reason: 'one\ntwo' }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: reason must be one non-empty line',
    },
    {
      name: 'an ADR number that is not four digits',
      json: { exceptions: [{ ...entry(), adr: 164 }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: adr 164 is not four digits',
    },
    {
      name: 'a missing expiry',
      json: { exceptions: [{ ...entry(), expires: undefined }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: expires undefined is not YYYY-MM-DD',
    },
    {
      name: 'an expiry with a time',
      json: { exceptions: [{ ...entry(), expires: '2027-01-02T00:00' }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: expires "2027-01-02T00:00" is not YYYY-MM-DD',
    },
    {
      name: 'an expiry that is not a calendar date',
      json: { exceptions: [{ ...entry(), expires: '2027-02-30' }] },
      error: 'exceptions[0]: GHSA-25mm-r35j-6hgm: expires 2027-02-30 is not a calendar date',
    },
    {
      name: 'an advisory listed twice',
      json: { exceptions: [entry(), entry()] },
      error: 'exceptions[1]: GHSA-25mm-r35j-6hgm is listed twice',
    },
  ];
}

function entry(): Record<string, unknown> {
  return {
    id: 'GHSA-25mm-r35j-6hgm',
    package: 'tar',
    reason: 'Build tools only',
    adr: '0164',
    expires: '2027-01-02',
  };
}
