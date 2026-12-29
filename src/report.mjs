import { offline } from './offline.mjs';
import { groups } from './coverage.mjs';

const titles = {owners: 'code owner', workflows: 'workflow', instructions: 'guide'};
const control = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu;
const clean = value => String(value).replace(control, char => '\\u' + char.codePointAt(0).toString(16).padStart(4,'0'));
const escape = s => clean(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('|','&#124;').replaceAll('@','&#64;').replaceAll('\u0060','&#96;')
  .replace(/[\[\]()*!_~:\\]/gu, char => '&#' + char.codePointAt(0) + ';');
const code = s => '<code>' + escape(s) + '</code>';

export function exitStatus(result) {
  return {ok:0, loss:1, review:3}[result.status];
}

function summary(report) {
  const {moves,loss,review,ok} = report.counts;
  const text = moves + (moves === 1 ? ' move' : ' moves') + ' · ' + loss + ' with losses · ' +
    review + ' to review · ' + ok + ' clear';
  const rest = report.unpaired;
  return !rest || (!rest.added && !rest.deleted) ? text :
    text + ' · ' + rest.added + ' added and ' + rest.deleted + ' deleted without a match';
}

function evidence(side) {
  const match = side.ownerRule;
  return match ? match.file + ':' + match.line + ' ' + match.pattern + ' → ' + (match.owners.join(' ') || '(cleared)') : 'no matching rule';
}

function explain(lines, label, side) {
  lines.push('  ' + label + ' owners: ' + clean(evidence(side)));
  for (const item of side.gates) {
    lines.push('  ' + label + ' ' + clean(item.file) + ' @ ' + item.event +
      ': ' + (item.matches ? 'included' : 'excluded') + ' (' + item.mode +
      (item.pattern ? ' ' + clean(item.pattern) : '') + ')');
  }
  lines.push('  ' + label + ' guides: ' + (side.instructions.map(clean).join(' → ') || 'none'));
}

function text(report, details) {
  const lines = [];
  for (const entry of report.warnings) lines.push('REVIEW  ' + clean(entry));
  for (const move of report.moves) {
    lines.push(move.status.toUpperCase() + '  ' + clean(move.from) + ' → ' + clean(move.to));
    for (const group of groups) {
      for (const item of move.lost[group]) lines.push('  - ' + titles[group] + '  ' + clean(item));
      for (const item of move.gained[group]) lines.push('  + ' + titles[group] + '  ' + clean(item));
    }
    for (const item of move.relocated) lines.push('  = same guide  ' + clean(item.from) + ' → ' + clean(item.to));
    for (const item of move.changed) lines.push('  ~ changed guide  ' + clean(item));
    for (const check of move.checks) lines.push('  ? ' + clean(check));
    if (details) {
      explain(lines, 'before', move.before);
      explain(lines, 'after', move.after);
    }
  }
  if (!report.counts.moves) lines.push('No rename pairs detected. Other edits are outside this report.');
  lines.push(summary(report));
  return lines.join('\n');
}

function markdown(report, details) {
  const lines = ['## MoveLint', '', summary(report),
    '', 'Path coverage for a future edit to each file. The base branch governs review requests on this pull request.'];
  for (const entry of report.warnings.slice(0,20)) lines.push('', '**Review** ' + code(entry));
  if (report.warnings.length > 20) lines.push('', 'More warnings in the JSON report.');
  const rank = {loss:0, review:1, ok:2};
  const sorted = [...report.moves].sort((a,b)=>rank[a.status]-rank[b.status]);
  for (const move of sorted.slice(0,50)) {
    lines.push('', '### ' + move.status.toUpperCase() + ' · ' + code(move.from) + ' → ' + code(move.to),'');
    for (const group of groups) {
      const lost = move.lost[group].map(code), gained = move.gained[group].map(code);
      if (lost.length) lines.push('- Lost ' + titles[group] + ' coverage from ' + lost.join(', '));
      if (gained.length) lines.push('- Added ' + titles[group] + ' coverage from ' + gained.join(', '));
    }
    for (const item of move.relocated) lines.push('- Same guide moved from ' + code(item.from) + ' to ' + code(item.to));
    for (const item of move.changed) lines.push('- Guide contents changed in ' + code(item));
    for (const check of move.checks) lines.push('- ' + escape(check));
    if (move.status==='ok') lines.push('- No coverage loss detected.');
    if (details) {
      lines.push('', 'Ownership before and after', '', code(evidence(move.before)) + ' → ' + code(evidence(move.after)));
    }
  }
  if (!sorted.length) lines.push('', 'No rename pairs detected. Other edits are outside this report.');
  if (sorted.length>50) lines.push('', 'Showing 50 moves. Use the JSON report for the complete list.');
  return lines.join('\n');
}

export function format(report, type = 'text', details = false) {
  if (type === 'html') return offline(report,summary(report));
  if (type === 'json') return JSON.stringify(report, null, 2);
  if (type === 'markdown') return markdown(report, details);
  if (type === 'text') return text(report, details);
  throw new Error('Expected --format text, json, markdown or html.');
}
