import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demo, original, proposed, sampleRules } from '../src/demo.mjs';
import { compile, compare } from '../src/coverage.mjs';
import { readWorkflow } from '../src/workflows.mjs';
import { exitStatus, format } from '../src/report.mjs';
import { main } from '../src/cli.mjs';

const wf='.github/workflows/ci.yml';
const codeowners = text=>({file: '.github/CODEOWNERS',text});
const run = (tree,from=original,to=proposed)=>compare(tree,tree,[{from,to}]);
test('demo exposes three separate losses', ()=>{
  const report=demo();
  assert.equal(exitStatus(report),1);
  assert.deepEqual(report.moves[0].lost,{
    owners:['@payments'],workflows:['.github/workflows/payments.yml @ pull_request'],
    instructions:['services/payments/AGENTS.md']
  });
  assert.deepEqual(report.moves[0].gained.owners,['@platform']);
  assert.equal(report.moves[0].before.ownerRule.line,2);
  assert.equal(report.moves[0].after.ownerRule.pattern,'*');
});
test('repaired coverage follows a byte-identical guide to its new path', ()=>{
  const report=demo(undefined,true);
  assert.equal(exitStatus(report),0);
  assert.deepEqual(report.moves[0].relocated,[{
    from:'services/payments/AGENTS.md',to:'packages/refunds/AGENTS.md'
  }]);
});
test('path changes can add coverage while losing a different check', ()=>{
  const row=demo('services/payments/tests/refund.ts').moves[0];
  assert.deepEqual(row.gained.owners,['@qa']);
  assert.equal(row.lost.workflows.length,1);
  assert.equal(row.after.gates[0].pattern,'!services/payments/tests/**');
  assert.equal(row.status,'loss');
});
test('last CODEOWNERS match wins and ownerless rules clear ownership', ()=>{
  const tree=compile({codeowners:codeowners('* @ALL\n/lib/ @Org/Team @second\n/lib/empty/\n/lib/special @Mr # note')});
  assert.deepEqual(tree.at('lib/ok').owners,['@org/team','@second']);
  assert.deepEqual(tree.at('lib/empty/ok').owners,[]);
  assert.equal(tree.at('lib/empty/ok').ownerRule.line,3);
  assert.deepEqual(tree.at('lib/special').owners,['@mr']);
});
test('handles paths with spaces and address-based owner syntax', ()=>{
  const tree=compile({codeowners:codeowners('/my\\ app/ dev@example.org @DEV @dev')});
  assert.deepEqual(tree.at('my app/foo').owners,['@dev','dev@example.org']);
});
test('invalid rules surface as review while valid owners remain visible', ()=>{
  const tree=compile({codeowners:codeowners('* @everyone\n!docs @x\nbad invalid\n[AZ] @x')});
  const report=run(tree);
  assert.equal(report.warnings.length,3);
  assert.equal(exitStatus(report),3);
  assert.deepEqual(report.moves[0].after.owners,['@everyone']);
});
test('workflow triggers accept shorthand, lists, tags and branches', ()=>{
  assert.equal(readWorkflow(wf,'on: push').rules[0].event,'push');
  assert.deepEqual(readWorkflow(wf,'on: [push, pull_request, schedule, workflow_dispatch]').rules.map(x=>x.event),['push','pull_request']);
  assert.equal(readWorkflow(wf,'on:\n  push:\n    tags: [v1]').rules.length,0);
  assert.equal(readWorkflow(wf,'on:\n  push:\n    tags: [v1]\n    branches: [main]').rules.length,1);
  assert.equal(readWorkflow(wf,'on:\n  pull_request_target:\n').rules.length,1);
  assert.throws(()=>readWorkflow(wf,'not a workflow'));
  assert.throws(()=>readWorkflow(wf,'on: ['));
});
test('a later positive path restores a file after an exclusion', ()=>{
  const tree=compile({workflows:[
    {file:wf,event:'push',include:['src/**','!src/draft/**','src/draft/public/**']},
    {file:wf,event:'pull_request',ignore:['**/*.md']},
  ]});
  assert.equal(tree.at('src/draft/private/data.md').workflows.length,0);
  assert.equal(tree.at('src/draft/public/data.md').workflows.length,1);
  assert.equal(tree.at('src/draft/public/data.ts').workflows.length,2);
  assert.equal(tree.at('outside.js').workflows.length,1);
});
test('unsupported workflow filters do not silently become unfiltered', ()=>{
  for (const attrs of [{include:[]},{include:'lib/**'},{include:['a'],ignore:['b']},
    {include:['!src/**']},{ignore:['!x']},{include:[42]},{ignore:null},{include:['$'+'{{ matrix.folder }}/**']}]) {
    const tree=compile({workflows:[{file:wf,event:'push',...attrs}]});
    assert.equal(tree.warnings.length,1);
    assert.deepEqual(tree.at('a').workflows,[]);
  }
});
test('guides follow parent directories, using the first nonempty file per level', ()=>{
  const files=['AGENTS.md','AGENTS.override.md','a/AGENTS.md','a/AGENTS.override.md','a/b/AGENTS.md','c/AGENTS.md'];
  const tree=compile({guides:files.map((file,i)=>({file,nonempty:i!==1,id:i}))});
  assert.deepEqual(tree.at('a/b/index').instructions,['AGENTS.md','a/AGENTS.override.md','a/b/AGENTS.md']);
  assert.deepEqual(tree.at('index').instructions,['AGENTS.md']);
});
test('changed instructions at the same path require review', ()=>{
  const guides=id=>compile({guides:[{file:'AGENTS.md',nonempty:true,id}]});
  const report=compare(guides('old'),guides('new'),[{from:'x',to:'y'}]);
  assert.equal(report.status,'review');
  assert.deepEqual(report.moves[0].changed,['AGENTS.md']);
});
test('a large guide prompts review and two missing copies cannot match the same replacement', ()=>{
  const guide=(file,bytes=1)=>({file,nonempty:true,id:'same',bytes});
  const tree=compile({guides:[guide('a/AGENTS.md',34000),guide('a/b/AGENTS.md'),guide('d/AGENTS.md')]});
  const result=run(tree,'a/b/c','d/c');
  assert.equal(result.moves[0].lost.instructions.length,1);
  assert.equal(result.moves[0].relocated.length,1);
  assert.match(result.moves[0].checks[0],/32 KiB/);
});
test('Markdown treats filenames and review handles as literal data', ()=>{
  const tree=compile(sampleRules());
  const report=run(tree,original,'pkg/<i>|'+String.fromCharCode(96)+'@hello.ts');
  const message=format(report,'markdown',true);
  assert(!message.includes('<i>'));
  assert(!message.includes('@hello'));
  assert(!message.includes('@payments'));
  assert.match(message,/&#124;/u);
  assert.match(message,/&#96;/u);
  assert.equal(JSON.parse(format(report,'json')).moves[0].to,report.moves[0].to);
});
test('clear, loss, review and usage are distinct', ()=>{
  const out=[];
  const write=s=>out.push(s);
  assert.equal(main(['demo'],write),1);
  assert.equal(main(['demo','--repaired','--format','json'],write),0);
  assert.equal(JSON.parse(out.at(-1)).status,'ok');
  assert.throws(()=>main(['staged','--repaired'],write));
  assert.throws(()=>main(['diff','a','b','--similarity','0'],write));
  assert.throws(()=>main(['preview','x','y','--similarity','50'],write));
  assert.throws(()=>main(['unknown'],write));
  assert.equal(main(['--help'],write),0);
});

test('null gates and merge keys surface manual review',()=>{
  for(const field of ['paths','paths-ignore']){
    const {rules}=readWorkflow(wf,'on:\n  pull_request:\n    '+field+': null');
    const tree=compile({workflows:rules});
    assert.equal(tree.warnings.length,1);
    assert.equal(tree.at('src/foo.js').gates.length,0);
  }
  assert.throws(()=>readWorkflow(wf,'on: push\n<<: {name: example}'));
});

test('images and links in a filename stay inert in Markdown',()=>{
  const tree=compile(sampleRules());
  const markdown=format(run(tree,original,'pkg/![url](x)@org.ts'),'markdown');
  assert.ok(!markdown.includes('![url]('));
  assert.ok(!markdown.includes('@org'));
});

test('offline reports escape repository strings and require no network',()=>{
  const tree=compile(sampleRules());
  const report=run(tree,original,'lib/<img src=x>&.tsx');
  report.warnings.push('<script>alert(1)</script>');
  const html=format(report,'html');
  assert.match(html,/&lt;img src=x&gt;&amp;/);
  assert.ok(html.includes("default-src 'none'"));
  assert.doesNotMatch(html,/<script|<img|https?:\/\//);
  assert.ok(html.includes('services/payments/AGENTS.md'));
  assert.match(html,/Show matching rules/);
});

test('empty offline report is explicit about scope',()=>{
  const tree=compile({});
  const html=format(compare(tree,tree,[]),'html');
  assert.match(html,/No rename pairs/);
  assert.doesNotMatch(html,/<article|<nav/);
});
