import { parseDocument } from 'yaml';
import { events } from './coverage.mjs';

const mapping = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Extract only trigger path gates. Never evaluate expressions, jobs or actions. */
export function readWorkflow(file, text) {
  const doc = parseDocument(text, { logLevel: 'silent', prettyErrors: false });
  if (doc.errors.length || doc.warnings.length) throw new Error('Unsupported or invalid workflow YAML');
  let data;
  try {
    data = doc.toJS({ maxAliasCount: 50 });
  } catch {
    throw new Error('Workflow YAML could not be expanded');
  }
  if (!mapping(data) || !Object.hasOwn(data, 'on')) throw new Error('Expected an on trigger');
  if (Object.hasOwn(data,'<<')) throw new Error('YAML merge keys require manual review');
  const on = data.on;
  let triggers;
  if (typeof on === 'string') {
    triggers = [[on, null]];
  } else if (Array.isArray(on) && on.every(item => typeof item === 'string')) {
    triggers = [...new Set(on)].map(event => [event, null]);
  } else if (mapping(on) && !Object.hasOwn(on, '<<')) {
    triggers = Object.entries(on);
  } else throw new Error('Unsupported on trigger');

  const rules = [];
  const warnings = [];
  for (const [event, config] of triggers) {
    if (!events.includes(event)) continue;
    if (config !== null && (!mapping(config) || Object.hasOwn(config, '<<'))) {
      warnings.push(file + ' (' + event + ') — unsupported event configuration');
      continue;
    }
    // A push trigger restricted to tags never tests an ordinary branch edit.
    if (event === 'push' && (config?.tags || config?.['tags-ignore']) &&
        !config.branches && !config['branches-ignore']) continue;
    const entry = { file, event };
    if (config && Object.hasOwn(config, 'paths')) entry.include = config.paths;
    if (config && Object.hasOwn(config, 'paths-ignore')) entry.ignore = config['paths-ignore'];
    rules.push(entry);
  }
  return {rules, warnings};
}
