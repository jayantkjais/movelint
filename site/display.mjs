const visible = text => String(text).replace(/[\u0080-\u009f\u202a-\u202e\u2066-\u2069]/gu,
  char => '\\u' + char.codePointAt(0).toString(16).padStart(4,'0'));
export const tag = (name, text, cls = '') => {
  const node = document.createElement(name);
  if (text != null) node.textContent = visible(text);
  if (cls) node.className = cls;
  return node;
};
export const labels = {
  owners: 'Code owners',
  workflows: 'GitHub Actions',
  instructions: 'Agent instructions',
};
const shortened = (group, value) =>
  group === 'workflows' ? value.replace('.github/workflows/', '').replace(' @ ', ' · ') : value;

function evidence(group, scope) {
  if (group === 'owners') {
    const line = scope.ownerRule;
    return line
      ? line.file + ':' + line.line + '   ' + line.pattern + '  ' + line.owners.join(' ')
      : 'No owner rule matches.';
  }
  if (group === 'workflows') {
    return scope.gates
      .map((item) =>
        [
          item.file.split('/').at(-1),
          item.event,
          item.matches ? 'included' : 'excluded',
          item.mode === 'all' ? 'all paths' : item.mode + ' ' + (item.pattern ?? '(no match)'),
        ].join('  ·  ')
      )
      .join('\n') || 'No applicable workflow trigger.';
  }
  return scope.instructions.join('\n') || 'No applicable guide.';
}

export function updateRow(group, move, section) {
  const lost = move.lost[group],
    added = move.gained[group];
  const kept = move.after[group].filter((key) => !added.includes(key));
  const isRelocated = group === 'instructions' && move.relocated.length > 0;
  const state = lost.length ? 'lost' : isRelocated ? 'moved' : added.length ? 'added' : 'kept';
  const summary = tag('summary');
  const descriptions = tag('span', null, 'reading');
  descriptions.append(tag('strong', labels[group]));
  if (lost.length)
    descriptions.append(
      tag('span', 'Lost ' + lost.map((item) => shortened(group, item)).join(', '), 'loss')
    );
  if (added.length)
    descriptions.append(
      tag('span', 'Added ' + added.map((item) => shortened(group, item)).join(', '), 'added')
    );
  if (isRelocated)
    descriptions.append(tag('span', 'Guide moved to ' + move.relocated[0].to, 'added'));
  if (!lost.length && !added.length && !isRelocated)
    descriptions.append(
      tag('span', kept.map((item) => shortened(group, item)).join(' · ') || 'No matching rule')
    );
  const neutral = !move.before[group].length && !move.after[group].length;
  const icon = tag('span', neutral ? '·' : state === 'lost' ? '−' : '✓', 'verdict');
  icon.setAttribute('aria-hidden', 'true');
  summary.append(icon, descriptions);
  const details = tag('div', null, 'evidence');
  for (const side of ['before', 'after']) {
    details.append(tag('div', side), tag('pre', evidence(group, move[side])));
  }
  section.dataset.state = neutral ? 'none' : state;
  section.replaceChildren(summary, details);
}

export function download(body, type, name) {
  const file = new Blob([body], { type: type + ';charset=utf-8' });
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}
