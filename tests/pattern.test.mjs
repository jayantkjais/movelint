import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPath, matcher } from '../src/pattern.mjs';

const actions = pattern => matcher(pattern,'actions');
const owners = pattern => matcher(pattern,'owners');
test('paths stay relative and preserve spaces and Unicode', () => {
  for (const path of ['my app/こんにちは.ts', 'src/café.go', 'a', '.github/workflows/test.yml']) assert.equal(checkPath(path),path);
  for (const path of ['/', '', '//a', 'a//b', '.','a/../b','a/./b','bad\rfile','C:/x','foo\\bar','x/']) {
    assert.throws(()=>checkPath(path));
  }
});
test('single and double stars differ at directory boundaries', ()=>{
  assert(actions('*.ts')('x.ts'));
  assert(!actions('*.ts')('a/x.ts'));
  for (const file of ['x.ts','a/x.ts','a/b/c/x.ts']) assert(actions('**/*.ts')(file));
  assert(!actions('src/**')('src'));
  assert(actions('src/**/spec/**')('src/spec/foo'));
  assert(actions('src/**/spec/**')('src/build/nested/spec/unit/test'));
  assert(!actions('src/**/spec/**')('src/spec'));
  assert(actions('**')('abc'));
});
test('GitHub Actions quantifiers follow the previous character', ()=>{
  const jsx = actions('**/*.jsx?');
  assert(jsx('index.js'));
  assert(jsx('components/index.jsx'));
  assert(!jsx('components/index.jsa'));
  assert(!jsx('components/index.jsxx'));
  const version = actions('release/v[0-9]+.[0-9]+');
  assert(version('release/v42.2'));
  assert(!version('release/v1.'));
  assert(!version('release/v.2'));
  assert(actions('src/[A-Za-z0-9]x')('src/Xx'));
});
test('CODEOWNERS question marks match exactly one character', ()=>{
  assert(owners('file?.ts')('nested/file2.ts'));
  assert(owners('file?.ts')('file💻.ts'));
  assert(!owners('file?.ts')('file.ts'));
  assert(owners('a+b.ts')('a+b.ts'));
});
test('root anchors and unanchored owner directory rules', ()=>{
  assert(owners('docs/')('notes/docs/guide.md'));
  assert(!owners('/docs/')('notes/docs/guide.md'));
  assert(owners('/docs/')('docs/deep/note.txt'));
  assert(!owners('docs/')('docs'));
  assert(owners('docs/*')('docs/page.md'));
  assert(!owners('docs/*')('docs/old/page.md'));
  assert(owners('/docs')('docs'));
  assert(!owners('/docs')('sub/docs'));
  assert(owners('docs/adr/')('docs/adr/foo.txt'));
  assert(!owners('docs/adr/')('sub/docs/adr/foo.txt'));
});
test('filters and owners preserve case', ()=>{
  assert(!owners('/Lib/')('lib/file'));
  assert(!actions('Src/**')('src/a'));
});
test('unsupported patterns are explicit', ()=>{
  for (const bad of ['!never','dir//name','a\\b','a/../b','a**b','[z-a]','[1-a]','?test','*.js++','/repo']) {
    assert.throws(()=>actions(bad),bad);
  }
  assert.throws(()=>owners('[A-Z]*'));
});
test('many alternating stars finish without recursive backtracking', {timeout:1000}, ()=>{
  assert(!actions('*a'.repeat(200)+'z')('a'.repeat(800)));
});

test('a final wildcard is limited to the requested level',()=>{
  assert(!owners('docs/*.md')('docs/file.md/code'));
  assert(owners('docs/intro')('docs/intro/guide.md'));
  assert(owners('docs/**/readme.*')('docs/api/http/readme.md'));
});
