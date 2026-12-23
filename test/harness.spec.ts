import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeReport } from '../harness/report.js';
import { variantSpec } from '../harness/variants.js';

const files = vi.hoisted(() => ({
  readFileSync: vi.fn(),
  readdirSync: vi.fn(),
  writeFileSync: vi.fn(),
}));

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  ...files,
  existsSync: () => false,
  mkdirSync: vi.fn(),
}));

afterEach(() => vi.unstubAllEnvs());

it('sets the payment mode for both monolith benchmarks', () => {
  vi.stubEnv('PAYMENT_MODE', 'deferred');
  expect(variantSpec('monolith', (db) => db).services[0].env.PAYMENT_MODE).toBe('sync');
  vi.stubEnv('PAYMENT_MODE', 'sync');
  expect(variantSpec('monolith-deferred', (db) => db).services[0].env.PAYMENT_MODE).toBe(
    'deferred',
  );
});

const baseline = {
  variant: 'monolith',
  scenario: 'baseline-c1',
  quick: false,
  netMs: 0,
  machine: { cpu: 'CPU', cores: 8, memoryGb: 8, os: 'OS', node: 'v24' },
  concurrency: 1,
  durationMs: 20_000,
  completed: 200,
  rejected: 0,
  errors: 0,
  confirmedPerSecond: 10,
  e2eMs: { p50: 55, p95: 56, p99: 58 },
  requestMs: { p95: 56 },
  invariants: {},
  runs: [{ confirmedPerSecond: 10, e2eP95: 56, consistent: true }],
};

async function report(network: Partial<typeof baseline>, includeBaseline = true) {
  const resultFiles = {
    ...(includeBaseline && { 'baseline.json': baseline }),
    'network.json': { ...baseline, netMs: 1, ...network },
  };
  files.readdirSync.mockReturnValue(Object.keys(resultFiles));
  files.readFileSync.mockImplementation((path: string) =>
    JSON.stringify(resultFiles[path.replace('results/', '') as keyof typeof resultFiles]),
  );

  await writeReport();

  return files.writeFileSync.mock.lastCall?.[1];
}

describe('network comparisons', () => {
  it('compares runs with the same machine and load settings', async () => {
    expect(await report({})).toContain('| baseline-c1 | monolith | 1 ms | 10 | 10 | 56 | 56 |');
  });

  it.each([
    { machine: { ...baseline.machine, cores: 4 } },
    { concurrency: 2 },
    { durationMs: 4000 },
    { quick: true },
  ])('omits the row when metadata differs (%j)', async (network) => {
    const summary = await report(network);
    expect(summary).not.toContain('| baseline-c1 | monolith | 1 ms |');
    expect(summary).toContain('Machine or load settings differ from the baseline.');
    if (network.machine) expect(summary).toContain('Machine configurations vary across runs.');
  });

  it('omits the row when there is no baseline run', async () => {
    const summary = await report({}, false);
    expect(summary).not.toContain('| baseline-c1 | monolith | 1 ms |');
    expect(summary).toContain('No baseline run.');
  });
});
