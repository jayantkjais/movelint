import { compare } from './coverage.mjs';
import { compilePolicies } from './policies.mjs';
import { guideFile } from './selection.mjs';

// Only policy files referenced by the plan reach the worker. Intern guide bytes
// for this single comparison so an identical copy can be recognised even when
// it is a different File object. Never return the raw contents in a report.
async function loadPolicies(inputs, records) {
  const guides = new Set(records.filter(p => guideFile.test(p.file)).map(p => p.key));
  const decoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
  const ids = new Map();
  const policies = [];
  for (const [key, file] of inputs.entries()) {
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      throw new Error('Could not read a policy. Select the folder again and check file permissions.');
    }
    if (bytes.length !== file.size) throw new Error('A policy changed while reading. Select the folder again.');
    let id = null;
    if (guides.has(key)) {
      try {
        const text = decoder.decode(bytes);
        if (!ids.has(text)) ids.set(text, ids.size + 1);
        id = ids.get(text);
      } catch {
        // The shared compiler will report invalid UTF-8 with the policy path.
      }
    }
    policies.push({bytes, id});
  }
  return policies;
}

export async function inspectPlan(plan) {
  const {files, inputs, movedGuides, before, after} = plan;
  const policies = await loadPolicies(inputs, [...before, ...after]);
  const snapshot = records => compilePolicies(records.map(({file, key}) => ({file, ...policies[key]})));
  const prior = snapshot(before);
  const next = snapshot(after);
  const warnings = [];
  if (!before.length && !after.length) {
    warnings.push('No applicable policy files found. Check the repository root and whether your picker included .github.');
  }
  if (prior.warnings.length + next.warnings.length > 500) {
    throw new Error('Too many policy warnings. Review the files using the CLI.');
  }
  // A path matrix can expand considerably when trigger evidence is attached
  // to each move. Cap it before posting results to the browser thread.
  const result = compare(prior, next, files, {warnings, maxReportCharacters: 4_000_000});
  result.mode = 'folder';
  result.policies = {before: before.map(r => r.file), after: after.map(r => r.file)};
  result.movedGuides = movedGuides;
  return result;
}
