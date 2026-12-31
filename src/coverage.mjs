import { checkPath, matcher } from './pattern.mjs';

export const events = ['push', 'pull_request', 'pull_request_target'];
export const groups = ['owners', 'workflows', 'instructions'];

function ownerRules(file, warnings) {
  if (!file) return [];
  const result = [];
  const lines = file.text.split(/\r?\n/u);
  for (const [i, line] of lines.entries()) {
    const rule = line.trim();
    if (!rule || rule.startsWith('#')) continue;
    try {
      const tokens = rule.match(/(?:\\ |[^\s])+/gu);
      const pattern = tokens.shift().replaceAll('\\ ', ' ');
      const owners = [];
      for (const name of tokens) {
        if (name.startsWith('#')) break;
        if (!/^(?:@[\w.-]+(?:\/[\w.-]+)?|[^\s@]+@[^\s@]+)$/u.test(name)) {
          throw new Error('Unrecognized owner');
        }
        owners.push(name.toLowerCase());
      }
      const match = matcher(pattern, 'owners');
      result.push({ match, evidence: {file: file.file, line: i + 1, pattern, owners: [...new Set(owners)].sort()} });
    } catch (error) {
      warnings.push(file.file + ':' + (i + 1) + ' — ' + error.message);
    }
  }
  return result;
}

function gate(rule) {
  const {include, ignore} = rule;
  if (!events.includes(rule.event)) throw new Error('Unsupported workflow event');
  if (include !== undefined && ignore !== undefined) throw new Error('Both paths and paths-ignore');
  if (include === undefined && ignore === undefined) return () => ({matches: true, pattern: null});
  const patterns = include === undefined ? ignore : include;
  if (!Array.isArray(patterns) || !patterns.length || patterns.some(p => typeof p !== 'string' || !p.length)) {
    throw new Error('Expected a literal non-empty pattern list');
  }
  if (include && patterns.every(p => p.startsWith('!'))) throw new Error('paths needs a positive rule');
  const entries = patterns.map(pattern => {
    const exclude = pattern.startsWith('!');
    if (pattern.includes('$' + '{{') || (ignore && exclude)) throw new Error('Unsupported path expression');
    return {pattern, exclude, match: matcher(exclude ? pattern.slice(1) : pattern, 'actions')};
  });
  return path => {
    let matches = Boolean(ignore);
    let pattern = null;
    for (const entry of entries) {
      if (entry.match(path)) {
        pattern = entry.pattern;
        matches = !ignore && !entry.exclude;
      }
    }
    return { matches, pattern };
  };
}

export function compile(input) {
  const warnings = [...(input.warnings || [])];
  const owners = ownerRules(input.codeowners, warnings);
  const workflows = [];
  for (const rule of input.workflows || []) {
    try {
      workflows.push({...rule, evaluate: gate(rule)});
    } catch (error) {
      warnings.push(rule.file + ' (' + rule.event + ') — ' + error.message);
    }
  }
  const guides = new Map((input.guides || []).map(g => [g.file, g]));
  return {warnings, at(path) {
    checkPath(path);
    let ownerRule = null;
    for (let i = owners.length - 1; i >= 0; i--) {
      if (owners[i].match(path)) { ownerRule = owners[i].evidence; break; }
    }
    const gates = workflows.map(rule => {
      const {matches, pattern} = rule.evaluate(path);
      const mode = rule.ignore ? 'paths-ignore' : rule.include ? 'paths' : 'all';
      return {file: rule.file, event: rule.event, mode, matches, pattern};
    });
    const instructions = [];
    let prefix = '';
    for (const part of path.split('/')) {
      const override = guides.get(prefix + 'AGENTS.override.md');
      const regular = guides.get(prefix + 'AGENTS.md');
      const guide = override?.nonempty ? override : regular?.nonempty ? regular : null;
      if (guide) instructions.push(guide.file);
      prefix += part + '/';
    }
    return {
      path, ownerRule, gates, owners: ownerRule?.owners ?? [],
      workflows: gates.filter(g => g.matches).map(g => g.file + ' @ ' + g.event).sort(),
      instructions,
    };
  }, guides};
}

const difference = (one, other) => {
  const known = new Set(other);
  return one.filter(value => !known.has(value));
};

export function compare(before, after, files, options = {}) {
  const warnings = [...new Set([...before.warnings, ...after.warnings, ...(options.warnings ?? [])])];
  let size = 0;
  const moves = files.map(({from, to, similarity = null}) => {
    const prior = before.at(from);
    const next = after.at(to);
    const lost = {}, gained = {};
    for (const key of groups) {
      lost[key] = difference(prior[key], next[key]);
      gained[key] = difference(next[key], prior[key]);
    }
    // An unchanged guide moved with the file is still applicable. Match
    // one occurrence at a time, because two directories can share a template.
    const relocated = [];
    for (const source of [...lost.instructions]) {
      const id = before.guides.get(source).id;
      const dest = id && gained.instructions.find(f => after.guides.get(f).id === id);
      if (!dest) continue;
      relocated.push({from: source, to: dest});
      lost.instructions.splice(lost.instructions.indexOf(source), 1);
      gained.instructions.splice(gained.instructions.indexOf(dest), 1);
    }
    const changed = next.instructions.filter(file => prior.instructions.includes(file)
      && before.guides.get(file).id !== after.guides.get(file).id);
    const checks = [];
    if (changed.length) checks.push('Instruction contents changed. Read the updated files.');
    for (const [name, tree, scope] of [['Before', before, prior], ['After', after, next]]) {
      const bytes = scope.instructions.reduce((total, file) => total + (tree.guides.get(file).bytes || 0), 0);
      if (bytes > 32768) checks.push(name + ' instruction chain exceeds 32 KiB. Some text may be truncated.');
    }
    const loss = groups.some(key => lost[key].length);
    const status = loss ? 'loss' : warnings.length || checks.length ? 'review' : 'ok';
    const move = {from, to, similarity, status, lost, gained, changed, relocated, checks, before: prior, after: next};
    if (options.maxReportCharacters) {
      size += JSON.stringify(move).length;
      if (size > options.maxReportCharacters) throw new Error('The report is too large for the browser. Choose a smaller folder or use the CLI.');
    }
    return move;
  });
  const counts = { moves: moves.length, loss: 0, review: 0, ok: 0 };
  for (const move of moves) counts[move.status]++;
  const status = counts.loss ? 'loss' : counts.review || warnings.length ? 'review' : 'ok';
  return {version: 1, status, counts, warnings, moves};
}
