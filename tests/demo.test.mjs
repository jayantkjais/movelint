import assert from 'node:assert/strict';
import test from 'node:test';
import { demo, proposed, sampleRules } from '../src/demo.mjs';
import { format } from '../src/report.mjs';

test('the editor changes only the proposed rules and cannot change the shipped fixture', () => {
  const before = demo();
  const owners = '* @payments';
  const changed = demo(proposed, false, { owners }).moves[0];
  assert.deepEqual(changed.before, before.moves[0].before);
  assert.deepEqual(changed.lost.owners, []);
  assert.deepEqual(changed.after.owners, ['@payments']);
  assert.deepEqual(changed.lost.workflows, before.moves[0].lost.workflows);
  assert.deepEqual(demo(), before);
});

test('the optional repair is appended to the custom rules after existing exclusions', () => {
  const settings = { owners: '* @warehouse', paths: '**\n!packages/**\n' };
  const prior = demo(proposed, false, settings).moves[0];
  assert.deepEqual(prior.after.owners, ['@warehouse']);
  assert.equal(prior.lost.workflows.length, 1);
  const fixed = demo(proposed, true, settings);
  assert.equal(fixed.status, 'ok');
  assert.deepEqual(fixed.moves[0].after.owners, ['@payments']);
  assert.equal(fixed.moves[0].relocated.length, 1);
  assert.deepEqual(sampleRules(true, settings).workflows[0].include, [
    '**',
    '!packages/**',
    'packages/refunds/**',
  ]);
});

test('invalid policy lines raise warnings even without other coverage loss', () => {
  const invalid = demo('services/payments/util.ts', false, { paths: '!packages/**' });
  assert.equal(invalid.status, 'loss');
  assert.equal(invalid.moves[0].lost.workflows.length, 1);
  const partial = demo('services/payments/util.ts', false, {
    owners: sampleRules().codeowners.text + '\n* invalid',
  });
  assert.equal(partial.status, 'review');
  assert.match(partial.warnings.join(' '), /Unrecognized owner/);
  assert.match(invalid.warnings.join(' '), /positive rule/);
  assert.ok(demo(proposed, false, { owners: '* missing-at-sign' }).warnings.length);
});

test('an offline report prints rule evidence as text and avoids loading external content', () => {
  const report = demo('packages/refunds/<img src=x>.ts', true);
  const html = format(report, 'html');
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<script|<img|<link|<iframe/i);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /Identical guide found at/);
});
