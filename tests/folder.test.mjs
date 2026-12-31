import test from 'node:test';
import assert from 'node:assert/strict';
import { indexFolder, planMove } from '../src/folder.mjs';
import { inspectPlan } from '../src/local.mjs';
import { format } from '../src/report.mjs';

const source = 'src/team/refund.ts';
const target = 'lib/refund.ts';
const primary = '.github/CODEOWNERS';
const filter = '.github/workflows/payments.yaml';
const guide = 'src/team/AGENTS.md';

function entry(path, content = '', prefix = 'repo') {
  const file = new File([content], path.split('/').at(-1));
  Object.defineProperty(file, 'webkitRelativePath', {value: prefix + '/' + path});
  return file;
}

const rules = {
  [source]: 'source body',
  [primary]: '* @default\n/src/team/ @payments',
  [filter]: "on:\n  pull_request:\n    paths: ['src/team/**','!src/team/ignore/**']\n",
  [guide]: 'Confidential instruction',
};
function tree(files = {}) {
  return indexFolder(Object.entries({...rules, ...files}).map(([name, text]) => entry(name, text)));
}
const review = (index, from = source, to = target) => inspectPlan(planMove(index, from, to));

test('the index excludes metadata, installed packages and policies from source file choices', () => {
  const index = tree({
    '.git/logs/HEAD': '', 'vendor/node_modules/inner/index.js': '', '._photo.jpg': '', '.DS_Store': '',
    'module/.github/file.ts': '', 'src/team/tests/payment (1).ts': '', 'docs/CODEOWNERS': '',
  });
  assert.equal(index.skipped, 4);
  assert.equal(index.owners, primary);
  assert.deepEqual(index.guides, [guide]);
  assert.deepEqual(index.workflows, [filter]);
  assert(index.sourcePaths.includes('src/team/'));
  assert(index.sourcePaths.includes('module/.github/file.ts'));
  assert(!index.sourcePaths.includes('docs/CODEOWNERS'));
});

test('only selected policy bodies are read, once, never ordinary source or other instructions', async () => {
  const index = tree({'private/AGENTS.md':'internal', CODEOWNERS: '* @fallback'});
  const reads = [];
  for (const [name, file] of index.entries) {
    const read = file.arrayBuffer.bind(file);
    file.arrayBuffer = () => {reads.push(name); return read();};
  }
  const result = await review(index);
  assert.deepEqual(reads.sort(), [primary, filter, guide].sort());
  assert.equal(result.status, 'loss');
  assert.deepEqual(result.moves[0].lost, {owners:['@payments'], workflows:[filter + ' @ pull_request'], instructions:[guide]});
  assert.deepEqual(result.moves[0].gained.owners, ['@default']);
  for (const mode of ['json','html','markdown','text']) {
    assert.doesNotMatch(format(result, mode, true), /Confidential instruction|source body|private\/AGENTS|@fallback/);
  }
  assert.match(format(result, 'html'), /Working folder preview/);
});

test('a moved subtree carries override and regular guides and compares future edits separately', async () => {
  const index = tree({
    'src/team/ignore/test.ts':'', 'src/team/AGENTS.override.md':'Different local guide',
    'src/AGENTS.md':'parent', 'AGENTS.md':'root',
  });
  const report = await review(index, 'src/team/', 'lib/');
  assert.deepEqual(report.counts, {moves:2, loss:2, review:0, ok:0});
  assert.equal(report.movedGuides.length, 2);
  const [ignored, file] = report.moves;
  assert.equal(ignored.to, 'lib/ignore/test.ts');
  assert.deepEqual(ignored.lost.workflows, []);
  assert.deepEqual(file.lost.instructions, ['src/AGENTS.md']);
  assert.deepEqual(file.relocated, [{from:'src/team/AGENTS.override.md', to:'lib/AGENTS.override.md'}]);
  assert.deepEqual(file.after.instructions, ['AGENTS.md','lib/AGENTS.override.md']);
  assert(!index.entries.has(target));
});

test('a physically separate but byte-identical guide also preserves coverage', async () => {
  const result = await review(tree({'lib/AGENTS.md':rules[guide]}));
  assert.deepEqual(result.moves[0].relocated, [{from:guide,to:'lib/AGENTS.md'}]);
  assert.deepEqual(result.moves[0].lost.instructions, []);
});

test('no policy files yields review, while broken workflows leave valid ownership evidence intact', async () => {
  const empty = await review(indexFolder([entry(source)]));
  assert.equal(empty.status, 'review');
  assert.match(empty.warnings[0], /No applicable policy/);
  const broken = await review(tree({[filter]:'on: [ private accidental secret'}));
  assert.equal(broken.status, 'loss');
  assert.deepEqual(broken.moves[0].lost.owners, ['@payments']);
  assert.doesNotMatch(JSON.stringify(broken), /accidental secret/);
  assert.equal(broken.warnings.length, 1);
});

test('no move may overwrite a file, create invalid parents or reinterpret a policy file', () => {
  const index = tree({'docs/CHANGELOG.md':'', 'readme':'', 'policies/CODEOWNERS':'', 'tests/task.yml':''});
  for (const path of ['../x', 'readme', 'readme/file', 'docs', source, source + '/src', target + '/',
    '.github/workflows/build.yml', 'lib/AGENTS.md', 'CODEOWNERS', '.git/config', 'node_modules/x', 'a\u202e.ts']) {
    assert.throws(() => planMove(index, source, path), undefined, path);
  }
  assert.throws(() => planMove(index, 'src/', 'src/child'));
  assert.throws(() => planMove(index, '.github/', 'metadata'));
  assert.throws(() => planMove(index, 'policies/', 'docs2/.github/../docs'));
  assert.throws(() => planMove(index, 'missing', target));
  assert.throws(() => planMove(index, 'tests/', '.github/workflows/'));
  assert.throws(() => planMove(index, guide, target));
  assert.throws(() => planMove(index, 'src/', 'docs/'));
});

test('ambiguous root, invalid paths, overflow and unsupported pickers fail before reading contents', () => {
  assert.throws(() => indexFolder([]));
  assert.throws(() => indexFolder([entry('a'),entry('a')]));
  assert.throws(() => indexFolder([entry('a'),entry('b','','other')]));
  assert.throws(() => indexFolder([entry('a'),entry('a/b')]));
  assert.throws(() => indexFolder([entry('a/b'),entry('a')]));
  assert.throws(() => indexFolder([entry('/x')]));
  assert.throws(() => indexFolder([entry('../x')]));
  assert.throws(() => indexFolder([new File([], 'x')]));
  assert.throws(() => indexFolder({length:100001}));
  const many = tree(Object.fromEntries(Array.from({length:501}, (_,i) => ['src/'+i, ''])));
  assert.throws(() => planMove(many, 'src', 'moved'), /500/);
  const large = tree();
  large.entries.set(primary, {size:8*1024*1024+1});
  assert.throws(() => planMove(large, source, target), /8 MiB/);
});

test('missing permission or a file that changes during the check invalidates the report', async () => {
  const index = tree();
  index.entries.get(primary).arrayBuffer = () => {throw new Error('private read failure');};
  await assert.rejects(review(index), /Could not read a policy/);
  index.entries.get(primary).arrayBuffer = async () => new ArrayBuffer(0);
  await assert.rejects(review(index), /changed while reading/);
});

test('invalid UTF-8 and NUL input leave warnings without disclosing file contents', async () => {
  const result = await review(tree({[primary]:new Uint8Array([255,254,0]), [guide]:'hidden\u0000text'}));
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings.join(' '), /UTF-8/);
  assert.doesNotMatch(JSON.stringify(result), /hidden/);
});
