import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { inspectRepository, parseChanges } from '../src/git.mjs';
import { main } from '../src/cli.mjs';
import { format } from '../src/report.mjs';

const original = 'services/payments/refund.ts';
const target = 'packages/refunds/refund.ts';
const cli = fileURLToPath(new URL('../bin/movelint.mjs',import.meta.url));
const owners = '.github/CODEOWNERS';
const workflow = '.github/workflows/refunds.yaml';
const guide = 'services/payments/AGENTS.md';
const instructions = 'Do not print this guide in reports';
const patterns = '* @platform\n/services/payments/ @money\n';
const trigger = 'on:\n  pull_request:\n    paths:\n      - services/payments/**\n';
const env = {...process.env, GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:process.platform === 'win32'?'NUL':'/dev/null'};
for (const key of ['GIT_DIR','GIT_COMMON_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY']) delete env[key];

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'movelint-'));
  t.after(()=>rmSync(dir,{recursive:true, force:true, maxRetries:2}));
  const git = (...args) => execFileSync('git',args,{encoding:'utf8',cwd:dir,env});
  git('init','--quiet','-b','main');
  git('config','user.name','Fixture');
  git('config','user.email','fixture@example.invalid');
  git('config','core.filemode','false');
  git('config','core.autocrlf','false');
  git('config','core.hooksPath','.git/no-hooks');
  writeFileSync(join(dir,'.git/info/exclude'),'._*\n.DS_Store\n');
  function file(path,text,stage = true) {
    mkdirSync(dirname(join(dir,path)),{recursive:true});
    writeFileSync(join(dir,path),text);
    if (stage) git('add','--',path);
  }
  function move(src=original,dest=target) {
    mkdirSync(dirname(join(dir,dest)),{recursive:true});
    git('mv','--',src,dest);
  }
  function run(...args) {
    return spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',env});
  }
  const inspect = (mode,opts={})=>inspectRepository(dir,{mode,...opts});
  const preview = (to=target,from=original)=>inspect('preview',{from,to});
  file(original,'export const refund = 42;\n');
  file('AGENTS.md','Shared guide');
  file(guide,instructions);
  file(workflow,trigger);
  file(owners,patterns);
  file('CODEOWNERS','* @other');
  file('docs/CODEOWNERS','* @docs');
  git('commit','-qm','base');
  return {dir,git,file,move,run,inspect,preview};
}

test('preview reads a commit, even from a subdirectory, without changing the checkout',t=>{
  const {git,dir,preview} = fixture(t);
  const state = () => [git('status','--porcelain=v1'),git('rev-parse','HEAD'),readFileSync(join(dir,'.git/index'))];
  const before = state();
  const result = preview('文書/a b.md');
  const entry = result.moves[0];
  assert.deepEqual(entry.lost.owners,['@money']);
  assert.deepEqual(entry.gained.owners,['@platform']);
  assert.deepEqual(entry.lost.workflows,[workflow+' @ pull_request']);
  assert.deepEqual(entry.lost.instructions,[guide]);
  assert.equal(entry.before.ownerRule.line,2);
  const nested = inspectRepository(join(dir,'services'),{mode:'preview',from:original,to:'文書/a b.md'});
  assert.deepEqual(nested,result);
  for (const type of ['text','json','markdown']) assert.ok(!format(result,type,true).includes(instructions));
  assert.deepEqual(state(),before);
});

test('staged sees just the index and a matching commit gives the same evidence',t=>{
  const {git,file,move,inspect} = fixture(t);
  move();
  file(owners,patterns+'/packages/refunds/ @money\n',false);
  assert.equal(inspect('staged').status,'loss');
  git('add','--',owners);
  file(workflow,trigger+'      - packages/refunds/**\n');
  file('packages/refunds/AGENTS.md',instructions);
  file(owners,'* @unstaged\n',false);
  const staged = inspect('staged');
  assert.equal(staged.status,'ok');
  assert.deepEqual(staged.moves[0].relocated,[{from:guide,to:'packages/refunds/AGENTS.md'}]);
  git('commit','-qm','move file and cover package');
  const history=inspect('diff',{ref:'HEAD^',head:'HEAD'});
  assert.deepEqual(history.moves,staged.moves);
  assert.equal(history.moves[0].similarity,100);
  assert.equal(inspect('staged').counts.moves,0);
});

test('names with spaces, leading dashes and Unicode survive NUL parsing',t=>{
  const {run,move} = fixture(t);
  move(original,'-daily reports/明細 #1.ts');
  const out=run('staged','--format','json');
  assert.equal(out.status,1,out.stderr);
  assert.equal(JSON.parse(out.stdout).moves[0].to,'-daily reports/明細 #1.ts');
});

test('both priority fallbacks work when CODEOWNERS is removed',t=>{
  const {git,preview} = fixture(t);
  git('rm','--',owners);
  git('commit','-qm','prefer root');
  assert.equal(preview().moves[0].before.ownerRule.file,'CODEOWNERS');
  git('rm','--','CODEOWNERS');
  git('commit','-qm','use docs');
  assert.equal(preview().moves[0].before.ownerRule.file,'docs/CODEOWNERS');
});

test('a changed guide needs a human even if its filename is the same',t=>{
  const {file,move,run} = fixture(t);
  move(original,'services/payments/renamed.ts');
  file(guide,'New guidance');
  const out=run('staged','--explain');
  assert.equal(out.status,3);
  assert.match(out.stdout,/changed guide/);
  assert.doesNotMatch(out.stdout,/New guidance/);
});

test('a conflicting preview, a missing source and a policy move are invalid',t=>{
  const {preview,run} = fixture(t);
  for (const dest of ['docs',guide,original,guide+'/child','../escape','AGENTS.override.md']) {
    assert.throws(()=>preview(dest));
  }
  assert.throws(()=>preview(target,'does-not-exist'));
  assert.throws(()=>preview(target,owners));
  assert.equal(run('diff','--','--bad','HEAD').status,2);
  assert.equal(run('diff','HEAD','absent').status,2);
});

test('unpaired adds and deletes raise review, a single add does not',t=>{
  const {file,git,inspect} = fixture(t);
  file('new.txt','unrelated text\n');
  assert.equal(inspect('staged').status,'ok');
  git('rm','--',original);
  const report=inspect('staged',{threshold:100});
  assert.equal(report.status,'review');
  assert.deepEqual(report.unpaired,{added:1,deleted:1});
  assert.equal(report.counts.moves,0);
});

test('bad YAML is reported without including the invalid line',t=>{
  const {file,move,inspect} = fixture(t);
  move();
  file(workflow,'on: [ malformed private value');
  const result=inspect('staged');
  assert.match(result.warnings.join(' '),/YAML/);
  assert.doesNotMatch(JSON.stringify(result),/private value/);
  assert.deepEqual(result.moves[0].lost.owners,['@money']);
});

test('Git parser fails closed when the input is incomplete',()=>{
  for (const str of ['M\0path\0','R123\0a\0b\0','R098\0a\0','D\0path','A\0\0']) {
    assert.throws(()=>parseChanges(str));
  }
  assert.deepEqual(parseChanges('R075\0a\0b\0').files,[{from:'a',to:'b',similarity:75}]);
});

test('argument errors cannot silently change the comparison',()=>{
  for(const argv of [['staged','--ref','main'],['diff','a','b','--similarity','0'],['demo','--repo','repo'],
    ['demo','--format','xml'],['preview','one'],['diff','a','b','--repaired'],['staged','--unknown']]) {
    assert.throws(()=>main(argv,()=>{}));
  }
  const lines=[];
  assert.equal(main(['--version'],line=>lines.push(line)),0);
  assert.equal(lines[0],JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version);
  assert.equal(main([],line=>lines.push(line)),0);
  assert.match(lines[1],/preview/);
});

test('a changed Git similarity threshold affects pairing',t=>{
  const {git,file,move,run} = fixture(t);
  const source = Array.from({length:60},(_,i)=>'Unique line '+i+'\n').join('');
  file(original,source);
  git('commit','-qm','fixture');
  move();
  file(target,source+'additional content\n');
  const read = threshold=>JSON.parse(run('staged','--format','json','--similarity',threshold).stdout);
  assert.equal(read('50').counts.moves,1);
  assert.equal(read('100').status,'review');
});

test('unresolved index conflicts fail even before a rename is staged',t=>{
  const {git,file,run} = fixture(t);
  git('switch','-qc','side');
  file(original,'other side\n');
  git('commit','-qm','side');
  git('switch','-q','main');
  file(original,'this side\n');
  git('commit','-qm','current');
  assert.throws(()=>git('merge','side'));
  const out=run('staged');
  assert.equal(out.status,2);
  assert.match(out.stderr,/conflict/);
});

test('Action produces deterministic outputs and enforces the selected gate',async t=>{
  const {run: action} = await import('../src/action.mjs');
  const {dir,move,git,file} = fixture(t);
  const env={GITHUB_WORKSPACE:dir,GITHUB_OUTPUT:join(dir,'out'),GITHUB_STEP_SUMMARY:join(dir,'summary'),
    SIMILARITY:'50',FAIL_ON:'loss',BASE:'HEAD~1',HEAD_COMMIT:'HEAD'};
  move();
  git('commit','-qm','move');
  assert.equal(action(env),1);
  assert.match(readFileSync(env.GITHUB_STEP_SUMMARY,'utf8'),/Lost code owner/);
  assert.equal(readFileSync(env.GITHUB_OUTPUT,'utf8'),'status=loss\n');
  assert.equal(action({...env,FAIL_ON:'never'}),0);
  assert.throws(()=>action({...env,FAIL_ON:'anything'}));
  assert.throws(()=>action({...env,SIMILARITY:'0'}));
  assert.throws(()=>action({...env,HEAD_COMMIT:''}));
  move(target,'packages/refunds/refund-v2.ts');
  file('AGENTS.md','Updated instruction');
  git('commit','-qm','edit guide');
  assert.equal(action(env),0);
  assert.equal(action({...env,FAIL_ON:'review'}),1);
  assert.match(readFileSync(env.GITHUB_OUTPUT,'utf8'),/status=review/);
});

test('a clean browser preview and git preview agree on paths, matching evidence and warnings', async t => {
  const {dir, preview} = fixture(t);
  const {indexFolder, planMove} = await import('../src/folder.mjs');
  const {inspectPlan} = await import('../src/local.mjs');
  const paths = [original, owners, workflow, guide, 'AGENTS.md', 'CODEOWNERS', 'docs/CODEOWNERS'];
  const files = paths.map(path => {
    const file = new File([readFileSync(join(dir, path))], path.split('/').at(-1));
    Object.defineProperty(file, 'webkitRelativePath', {value:'fixture/' + path});
    return file;
  });
  const index = indexFolder(files);
  for (const to of [target, 'services/payments/受付 file.ts']) {
    const result = await inspectPlan(planMove(index, original, to));
    const gitResult = preview(to);
    for (const key of ['counts','status','warnings','moves']) assert.deepEqual(result[key], gitResult[key]);
  }
});
