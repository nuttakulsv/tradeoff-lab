import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { configureProvider, providerUrl, startInfra, startVariant } from './session.js';
import { runScenario, save, type Run } from './run.js';
import { scenarios } from './scenarios.js';
import { writeReport } from './report.js';
import { writeStatic } from './stats.js';
import { VARIANTS, type VariantName } from './variants.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    quick: { type: 'boolean', default: false },
    runs: { type: 'string', default: '1' },
    net: { type: 'string', default: '0' },
  },
});
const [command = 'help', ...args] = positionals;

function pickVariants(arg?: string): VariantName[] {
  if (!arg || arg === 'all') return VARIANTS;
  if (!VARIANTS.includes(arg as VariantName))
    throw new Error(`unknown variant ${arg}, use ${VARIANTS.join(' | ')}`);
  return [arg as VariantName];
}

function ensureBuilt() {
  if (!existsSync('dist/monolith/main.js')) {
    const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
    if (build.status !== 0) process.exit(build.status ?? 1);
  }
}

async function contract(variants: VariantName[]) {
  let failed = false;
  for (const name of variants) {
    const infra = await startInfra(name === 'microservices');
    try {
      await configureProvider({ latencyMs: 0 }, true);
      const running = await startVariant(infra, name);
      console.log(`\n${name}: up in ${Math.round(running.coldStartMs)} ms, running contract tests`);
      const result = spawnSync('npx', ['vitest', 'run', '-c', 'vitest.contract.config.ts'], {
        stdio: 'inherit',
        env: { ...process.env, API_URL: running.spec.baseUrl, PAYMENT_PROVIDER_URL: providerUrl },
      });
      failed ||= result.status !== 0;
      await running.stop();
    } finally {
      await infra.stop();
    }
  }
  if (failed) process.exit(1);
}

async function up(name: VariantName) {
  const infra = await startInfra(name === 'microservices');
  await configureProvider({}, true);
  const running = await startVariant(infra, name);
  console.log(
    `${name} is up at ${running.spec.baseUrl} (provider admin at ${providerUrl}). Ctrl+C to stop.`,
  );
  const stop = async () => {
    await running.stop();
    await infra.stop();
    process.exit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

async function run(variantArg?: string, scenarioArg?: string) {
  const chosen =
    !scenarioArg || scenarioArg === 'all'
      ? scenarios
      : scenarios.filter((s) => scenarioArg.split(',').includes(s.name));
  if (!chosen.length)
    throw new Error(
      `unknown scenario ${scenarioArg}, use: ${scenarios.map((s) => s.name).join(', ')}`,
    );
  const [repeats, netMs] = [Number(values.runs), Number(values.net)];
  if (!Number.isSafeInteger(repeats) || repeats < 1)
    throw new Error('--runs must be a positive safe integer');
  const done = new Map<string, Run[]>();
  // Every variant once, then again: a machine that slows down over time hits all of them.
  for (let round = 1; round <= repeats; round++) {
    if (repeats > 1) console.log(`\n=== round ${round} of ${repeats}`);
    for (const name of pickVariants(variantArg)) {
      const infra = await startInfra(name === 'microservices');
      try {
        for (const scenario of chosen) {
          const key = `${name}.${scenario.name}`;
          const result = await runScenario(infra, name, scenario, { quick: values.quick, netMs });
          done.set(key, [...(done.get(key) ?? []), result]);
          save(done.get(key)!);
        }
      } finally {
        await infra.stop();
      }
    }
  }
}

const help = `usage: npm run lab -- <command>

  contract [variant|all]                    run the shared contract tests against a variant
  up <variant>                              start a variant and keep it running
  run <variant|all> <scenario,...|all>      run load and failure scenarios, write results/
      --runs 3                              repeat and report the median and the range
      --net 1                               add 1 ms each way between processes
      --quick                               20% of the duration, for a smoke test
  report                                    rebuild results/summary.md and the charts
  stats                                     count code, files and deployable units

variants: ${VARIANTS.join(', ')}
scenarios: ${scenarios.map((s) => s.name).join(', ')}`;

ensureBuilt();
switch (command) {
  case 'contract':
    await contract(pickVariants(args[0]));
    break;
  case 'up':
    await up(pickVariants(args[0])[0]);
    break;
  case 'run':
    await run(args[0], args[1]);
    break;
  case 'report':
    await writeReport();
    break;
  case 'stats':
    await writeStatic();
    break;
  default:
    console.log(help);
}
