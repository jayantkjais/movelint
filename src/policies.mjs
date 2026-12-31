import { readWorkflow } from './workflows.mjs';
import { compile } from './coverage.mjs';
import { guideFile, ownerFiles, workflowFile } from './selection.mjs';

const utf8 = new TextDecoder('utf-8', {fatal: true});

// Content IDs need only identify byte-equal guides across the two snapshots.
// The parser drops the instruction text before returning a rule set.
export function compilePolicies(records, warnings = []) {
  const input = {warnings, workflows: [], guides: []};
  for (const {file, id, bytes} of records) {
    try {
      if (ownerFiles.includes(file) && bytes.length >= 3_000_000) {
        throw new Error('CODEOWNERS reaches the 3 MB limit');
      }
      let content;
      try { content = utf8.decode(bytes); }
      catch { throw new Error('Policy text is not UTF-8'); }
      if (content.includes('\0')) throw new Error('Policy is not text');
      if (ownerFiles.includes(file)) {
        input.codeowners = {file, text: content};
      } else if (workflowFile.test(file)) {
        const parsed = readWorkflow(file, content);
        warnings.push(...parsed.warnings);
        input.workflows.push(...parsed.rules);
      } else if (guideFile.test(file)) {
        input.guides.push({file, id, nonempty: Boolean(content.trim()), bytes: bytes.length});
      }
    } catch (error) {
      // A bad policy should not invalidate comparisons for independent policies.
      warnings.push(file + ' — ' + (error instanceof RangeError ? 'Policy too complex' : error.message));
    }
  }
  return compile(input);
}
