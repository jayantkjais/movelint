import { compile, compare } from './coverage.mjs';

export const original = 'services/payments/refund.ts';
export const proposed = 'packages/refunds/refund.ts';
export const examples = [
  { name: 'New package', to: proposed },
  { name: 'Same service', to: 'services/payments/lib/refund.ts' },
  { name: 'Tests folder', to: 'services/payments/tests/refund.ts' },
];

export function sampleRules(repaired = false, edits = {}) {
  const owners = [
    '* @platform',
    '/services/payments/ @payments',
    '/services/payments/tests/ @payments @qa',
  ];
  const paymentPaths = ['services/payments/**', '!services/payments/tests/**'];
  // These are proposed rules. The original snapshot always uses the fixture.
  if (edits.owners !== undefined) owners.splice(0, owners.length, ...edits.owners.split(/\r?\n/));
  if (edits.paths !== undefined) {
    const paths = edits.paths
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    paymentPaths.splice(0, paymentPaths.length, ...paths);
  }
  const guides = ['AGENTS.md', 'services/payments/AGENTS.md'];
  if (repaired) {
    owners.push('/packages/refunds/ @payments');
    paymentPaths.push('packages/refunds/**');
    guides.push('packages/refunds/AGENTS.md');
  }
  return {
    codeowners: { file: '.github/CODEOWNERS', text: owners.join('\n') },
    workflows: [
      { file: '.github/workflows/payments.yml', event: 'pull_request', include: paymentPaths },
      { file: '.github/workflows/types.yml', event: 'push', include: ['**/*.ts'] },
    ],
    guides: guides.map((file) => ({
      file,
      nonempty: true,
      id: file === 'AGENTS.md' ? 'root' : 'payments',
    })),
  };
}

export function demo(destination = proposed, repaired = false, edits = {}) {
  const before = compile(sampleRules());
  return compare(before, compile(sampleRules(repaired, edits)), [
    { from: original, to: destination },
  ]);
}
