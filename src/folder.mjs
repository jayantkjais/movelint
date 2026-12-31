import { checkPath } from './pattern.mjs';
import { guideFile, ownerFiles, policyPath, selectedPolicies, workflowFile } from './selection.mjs';

const MAX_ITEMS = 100_000;
const MAX_MOVES = 500;
const MAX_POLICY_BYTES = 8 * 1024 * 1024;
const excluded = new Set(['.git', '.hg', '.svn', 'node_modules', '.DS_Store']);
const ignored = path => path.split('/').some(part => excluded.has(part) || part.startsWith('._'));

function safePath(value) {
  if (/[\u0080-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
    throw new Error('Paths containing control or direction markers need manual review.');
  }
  return checkPath(value);
}

// Index names, never source file contents. Relative paths from a browser folder
// selection include the name of the chosen directory as their first component.
export function indexFolder(files) {
  if (!files?.length) throw new Error('Choose a nonempty repository folder.');
  if (files.length > MAX_ITEMS) throw new Error('Over 100,000 entries. Use the CLI on this repository.');
  let root;
  let skipped = 0;
  let pathLength = 0;
  const entries = new Map();
  const directories = new Set();
  const original = [];
  for (const item of files) {
    const relative = item.webkitRelativePath;
    const slash = relative?.indexOf('/');
    if (!(slash > 0)) throw new Error('Choose a folder in a browser that supplies relative paths.');
    const name = safePath(relative.slice(0, slash));
    if (root && name !== root) throw new Error('Choose one repository root at a time.');
    root = name;
    const path = relative.slice(slash + 1);
    if (ignored(path)) {
      skipped++;
      continue;
    }
    safePath(path);
    pathLength += path.length;
    if (pathLength > 16_000_000 || path.split('/').length > 128) {
      throw new Error('This folder tree is too large or too deep for the browser. Use the CLI.');
    }
    if (entries.has(path) || directories.has(path)) throw new Error('Duplicate or conflicting paths in this folder.');
    entries.set(path, item);
    if (!policyPath(path)) original.push(path);
    for (let i = path.lastIndexOf('/'); i >= 0; i = path.lastIndexOf('/', i - 1)) {
      const folder = path.slice(0, i);
      if (directories.has(folder)) break;
      if (entries.has(folder)) throw new Error('Duplicate or conflicting paths in this folder.');
      directories.add(folder);
    }
  }
  if (!original.length) throw new Error('No source files found. Select the root that contains both files and policies.');
  const sourcePaths = original.concat(Array.from(directories, name => name + '/')).sort();
  const policies = [...entries.keys()].filter(policyPath).sort();
  const owners = ownerFiles.find(name => entries.has(name));
  const workflows = policies.filter(name => workflowFile.test(name));
  const guides = policies.filter(name => guideFile.test(name));
  return {root, entries, directories, skipped, sourcePaths, policies, owners, workflows, guides};
}

// No merge semantics for directories. An occupied target can hide collisions
// or overwrite a guide. Use the staged CLI check for such a refactor.
export function planMove(index, source, target) {
  const {entries, directories} = index;
  const from = safePath(source.replace(/\/$/u, ''));
  const to = safePath(target.replace(/\/$/u, ''));
  const folder = directories.has(from);
  if (!folder && !entries.has(from)) throw new Error('Choose an existing source file or folder from the list.');
  if (!folder && (source.endsWith('/') || target.endsWith('/'))) {
    throw new Error('Include the filename at both ends of a file move.');
  }
  if (from === to) throw new Error('Choose a new destination.');
  if (to.startsWith(from + '/')) throw new Error('A destination cannot be inside its source.');
  if (ignored(to)) throw new Error('Choose a destination outside excluded directories and system files.');
  if (entries.has(to) || directories.has(to)) throw new Error('This destination is already occupied.');
  for (let i = to.indexOf('/'); i >= 0; i = to.indexOf('/', i + 1)) {
    if (entries.has(to.slice(0, i))) throw new Error('A file blocks this destination.');
  }
  const after = new Map(entries);
  const files = [];
  const movedGuides = [];
  for (const [file, item] of entries) {
    if (folder ? !file.startsWith(from + '/') : file !== from) continue;
    const next = safePath(to + file.slice(from.length));
    if (folder && guideFile.test(file)) {
      movedGuides.push({from: file, to: next});
    } else if (policyPath(file) || policyPath(next)) {
      throw new Error('Stage moves involving policy files and run the CLI. Guides can travel with a folder.');
    } else {
      files.push({from: file, to: next});
      if (files.length > MAX_MOVES) throw new Error('More than 500 files would move. Try a smaller folder or use the CLI.');
    }
    after.delete(file);
    after.set(next, item);
  }
  if (!files.length) throw new Error('This directory has no source files to move.');
  files.sort((a, b) => a.from < b.from ? -1 : a.from === b.from ? 0 : 1);
  const inputs = [];
  const keys = new Map();
  let bytes = 0;
  function collect(tree, paths) {
    return selectedPolicies(tree, paths).map(file => {
      const item = tree.get(file);
      if (!keys.has(item)) {
        if (!Number.isSafeInteger(item.size) || item.size < 0) throw new Error('A policy size is unavailable. Select the repository again.');
        bytes += item.size;
        if (bytes > MAX_POLICY_BYTES || inputs.length >= 1000) {
          throw new Error('Selected policies exceed 8 MiB or 1,000 files. Use the CLI.');
        }
        keys.set(item, inputs.length);
        inputs.push(item);
      }
      return {file, key: keys.get(item)};
    });
  }
  const before = collect(entries, files.map(pair => pair.from));
  const next = collect(after, files.map(pair => pair.to));
  return {files, movedGuides, before, after: next, inputs};
}
