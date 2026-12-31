import { checkPath } from './pattern.mjs';

export const ownerFiles = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'];
export const workflowFile = /^\.github\/workflows\/[^/]+\.ya?ml$/u;
export const guideFile = /(^|\/)AGENTS(?:\.override)?\.md$/u;

export function policyPath(path) {
  return ownerFiles.includes(path) || workflowFile.test(path) || guideFile.test(path);
}

// Both readers use this order. A missing higher-priority CODEOWNERS is different
// from one that exists but cannot be parsed. Never fall back after a read error.
export function selectedPolicies(entries, paths) {
  const selected = [];
  const chosen = ownerFiles.find(file => entries.has(file));
  if (chosen) selected.push(chosen);
  for (const file of entries.keys()) {
    if (workflowFile.test(file)) selected.push(checkPath(file));
  }
  const directories = new Set(['']);
  for (const path of paths) {
    let prefix = '';
    for (const part of path.split('/').slice(0, -1)) {
      prefix += part + '/';
      directories.add(prefix);
    }
  }
  for (const directory of directories) {
    for (const name of ['AGENTS.override.md', 'AGENTS.md']) {
      const file = directory + name;
      if (entries.has(file)) selected.push(checkPath(file));
    }
  }
  return selected.sort();
}
