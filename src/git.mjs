import { spawnSync } from 'node:child_process';
import { checkPath } from './pattern.mjs';
import { readWorkflow } from './workflows.mjs';
import { compile, compare } from './coverage.mjs';

const utf8 = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
const ownerFiles = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'];
const workflowFile = /^\.github\/workflows\/[^/]+\.ya?ml$/u;
const guideFile = /(^|\/)AGENTS(?:\.override)?\.md$/u;
const blobName = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const cap = 32 * 1024 * 1024;

function decode(buffer) {
  try { return utf8.decode(buffer); }
  catch { throw new Error('Git data contains a non-UTF-8 path or text file'); }
}

function invoke(cwd, args, input) {
  const env = {...process.env, GIT_OPTIONAL_LOCKS:'0', GIT_NO_LAZY_FETCH:'1', GIT_TERMINAL_PROMPT:'0', LC_ALL:'C'};
  // The selected checkout owns the index. Never inherit a different repository
  // from a tool that happened to invoke us inside a Git hook.
  for (const name of ['GIT_DIR','GIT_COMMON_DIR','GIT_WORK_TREE','GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_NAMESPACE']) delete env[name];
  const result = spawnSync('git', [
    '--no-pager', '--no-replace-objects', '-c', 'core.fsmonitor=false', ...args
  ], {
    cwd, input, env,
    timeout: 30_000, maxBuffer: 128 * 1024 * 1024, windowsHide: true
  });
  if (result.error) throw new Error('Could not run git ' + args[0] + ' (' + result.error.code + ')');
  if (result.status !== 0) throw new Error('git ' + args[0] + ' failed. Check the repository and fetch both revisions.');
  return {data:result.stdout, warning:result.stderr.length > 0};
}

function resolveCommit(cwd, ref) {
  if (typeof ref !== 'string' || !ref || ref.startsWith('-') || /[\0-\x20\x7f]/u.test(ref)) {
    throw new Error('Expected a commit name or object ID');
  }
  const id = decode(invoke(cwd, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']).data).trim();
  if (!blobName.test(id)) throw new Error('Could not resolve a commit');
  return id;
}

export function parseChanges(text) {
  const input = text.split('\0');
  if (input.pop() !== '') throw new Error('Truncated Git change list');
  const files = [];
  const unpaired = {added: 0, deleted: 0};
  for (let i = 0; i < input.length;) {
    const kind = input[i++];
    const path = checkPath(input[i++]);
    if (/^R\d{1,3}$/u.test(kind) && Number(kind.slice(1)) <= 100) {
      const to = checkPath(input[i++]);
      files.push({from: path, to, similarity: Number(kind.slice(1))});
    } else if (kind === 'A') unpaired.added++;
    else if (kind === 'D') unpaired.deleted++;
    else throw new Error('Unexpected Git change type. Resolve any index conflicts first.');
  }
  return {files, unpaired};
}

function listFiles(cwd, revision) {
  const args = revision ? ['ls-tree','-r','-z','--full-tree',revision] : ['ls-files','--stage','--full-name','-z'];
  const lines = decode(invoke(cwd, args).data).split('\0');
  const files = new Map();
  for (const line of lines) {
    if (!line) continue;
    const tab = line.indexOf('\t');
    if (tab < 0) throw new Error('Invalid Git object list');
    const [mode, token, last] = line.slice(0, tab).split(' ');
    const id = revision ? last : token;
    if (!revision && last !== '0') throw new Error('Resolve the index conflicts before running MoveLint.');
    if (!blobName.test(id)) throw new Error('Expected a full Git object ID');
    files.set(line.slice(tab + 1), {mode, id});
  }
  return files;
}

// Read only metadata blobs we need. No checkout, shell, workflow execution
// or invocation of a hook from either revision is necessary.
function readBlobs(cwd, ids) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const input = unique.join('\n') + '\n';
  const info = decode(invoke(cwd, ['cat-file','--batch-check'],input).data).trimEnd().split('\n');
  let total = 0;
  for (const [i, line] of info.entries()) {
    const [id, type, size] = line.split(' ');
    if (unique[i] !== id || type !== 'blob' || !/^\d+$/u.test(size)) {
      throw new Error('A required policy blob is unavailable. Fetch a complete copy of the repository.');
    }
    total += Number(size);
  }
  if (total > cap) throw new Error('Selected policy files exceed 32 MiB.');
  const raw = invoke(cwd, ['cat-file','--batch'],input).data;
  const contents = new Map();
  let offset = 0;
  for (const expected of unique) {
    const end = raw.indexOf(10, offset);
    if (end < 0) throw new Error('Truncated Git object header');
    const [id,type,size] = decode(raw.subarray(offset,end)).split(' ');
    if (id !== expected || type !== 'blob' || !/^\d+$/u.test(size)) throw new Error('Unexpected Git object');
    offset = end + 1;
    const bytes = Number(size);
    if (raw[offset + bytes] !== 10) throw new Error('Truncated Git object body');
    contents.set(id,raw.subarray(offset,offset+bytes));
    offset += bytes + 1;
  }
  return contents;
}

function snapshot(cwd, entries, paths) {
  const warnings = [];
  const chosen = ownerFiles.find(file => entries.has(file));
  const relevant = new Set(['']);
  for (const path of paths) {
    let prefix = '';
    for (const part of path.split('/').slice(0,-1)) {
      prefix += part + '/';
      relevant.add(prefix);
    }
  }
  const metadata = [];
  for (const [file, {mode,id}] of entries) {
    if (file !== chosen && !workflowFile.test(file) &&
        !(guideFile.test(file) && relevant.has(file.slice(0,file.lastIndexOf('/')+1)))) continue;
    if (!/^100(644|755)$/u.test(mode)) {
      warnings.push('Skipped a symlink or non-regular policy file: ' + checkPath(file));
      continue;
    }
    metadata.push({ file:checkPath(file), id });
  }
  const bodies = readBlobs(cwd,metadata.map(entry=>entry.id));
  const input = {warnings, workflows: [], guides: []};
  for (const {file,id} of metadata) {
    const bytes = bodies.get(id);
    try {
      const content = decode(bytes).replace(/^\uFEFF/u,'');
      if (content.includes('\0')) throw new Error('Policy is not text');
      if (file === chosen) {
        if (bytes.length >= 3_000_000) throw new Error('CODEOWNERS reaches the 3 MB limit');
        input.codeowners = {file, text:content};
      } else if (workflowFile.test(file)) {
        const parsed = readWorkflow(file,content);
        warnings.push(...parsed.warnings);
        input.workflows.push(...parsed.rules);
      } else {
        input.guides.push({file, id, nonempty: Boolean(content.trim()), bytes: bytes.length});
      }
    } catch (error) {
      // A bad policy should not invalidate comparisons for independent policies.
      warnings.push(file + ' — ' + (error instanceof RangeError ? 'Policy too complex' : error.message));
    }
  }
  return compile(input);
}

export function inspectRepository(directory, options) {
  const cwd = decode(invoke(directory,['rev-parse','--show-toplevel']).data).replace(/\r?\n$/u,'');
  const {mode, ref = 'HEAD', head, from, to, threshold = 50} = options;
  if (!['preview','staged','diff'].includes(mode)) throw new Error('Expected preview, staged or diff');
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) throw new Error('Similarity must be from 1 to 100');
  const base = resolveCommit(cwd,ref);
  let candidate = base;
  let files;
  let unpaired = {added:0,deleted:0};
  const warnings = [];
  if (mode === 'preview') {
    if (checkPath(from) === checkPath(to)) throw new Error('Choose a different destination.');
    files = [{from,to}];
  } else {
    candidate = mode === 'staged' ? null : resolveCommit(cwd,head);
    if (!candidate && invoke(cwd,['ls-files','-u','-z']).data.length) {
      throw new Error('Resolve index conflicts before checking staged files.');
    }
    const diff = invoke(cwd,[
      'diff','--no-ext-diff','--no-textconv','--no-color','--name-status','-z','--diff-filter=ADR',
      '--find-renames=' + threshold + '%', ...(candidate ? [base,candidate] : ['--cached',base]),'--'
    ]);
    if (diff.warning) warnings.push('Git reported a warning during rename detection. Check the diff manually.');
    ({files,unpaired} = parseChanges(decode(diff.data)));
    if (unpaired.added && unpaired.deleted) {
      warnings.push('Unpaired additions and deletions may hide moves. Check the file list or adjust --similarity.');
    }
  }
  const meta = {mode, base, head: candidate, unpaired, similarity: mode === 'preview' ? null : threshold};
  if (files.length > 5000) throw new Error('More than 5,000 renames. Compare smaller revisions.');
  if (!files.length) {
    const empty = compile({});
    return {...compare(empty,empty,files,{warnings}),...meta};
  }
  const left = listFiles(cwd,base);
  const right = mode === 'preview' ? left : listFiles(cwd,candidate);
  if (mode === 'preview') {
    if (!left.has(from)) throw new Error('The source path is not tracked in the selected revision.');
    if (left.has(to) || [...left.keys()].some(p=>p.startsWith(to+'/') || to.startsWith(p+'/'))) {
      throw new Error('The destination conflicts with a tracked file or directory.');
    }
    if (ownerFiles.includes(from) || ownerFiles.includes(to) || [from,to].some(p=>workflowFile.test(p) || guideFile.test(p))) {
      throw new Error('Stage a policy file move and use movelint staged to include the policy change.');
    }
  }
  const before = snapshot(cwd,left,files.map(item=>item.from));
  const after = snapshot(cwd,right,files.map(item=>item.to));
  return {...compare(before,after,files,{warnings}), ...meta};
}
