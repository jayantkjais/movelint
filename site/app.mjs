import { examples, demo, original, sampleRules } from '../src/demo.mjs';

import { format } from '../src/report.mjs';

const byId = (id) => document.getElementById(id);
const destination = byId('destination');
const fix = byId('fix');
const status = byId('status');
const rows = byId('rows');
const figure = document.querySelector('.diagram');
const owners = byId('owners');
const paths = byId('paths');
const warning = byId('warning');
const save = byId('save');
let currentReport;
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const tag = (name, text, cls = '') => {
  const node = document.createElement(name);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const labels = {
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
          item.pattern ?? 'no matching path',
        ].join('  ·  ')
      )
      .join('\n');
  }
  return scope.instructions.join('\n') || 'No applicable guide.';
}

function ruleTable(rules) {
  const node = byId('rule-files');
  node.replaceChildren();
  const listing = (label, code) => {
    node.append(tag('p', label), tag('pre', code));
  };
  listing(rules.codeowners.file, rules.codeowners.text);
  for (const workflow of rules.workflows) {
    listing(
      workflow.file,
      'on:\n  ' +
        workflow.event +
        ':\n    paths:\n' +
        workflow.include.map((rule) => "      - '" + rule + "'").join('\n')
    );
  }
  listing('Instruction files', rules.guides.map((g) => g.file).join('\n'));
}

function updateRow(group, move, section) {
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
  const icon = tag('span', state === 'lost' ? '−' : '✓', 'verdict');
  icon.setAttribute('aria-hidden', 'true');
  summary.append(icon, descriptions);
  const details = tag('div', null, 'evidence');
  for (const side of ['before', 'after']) {
    details.append(tag('div', side), tag('pre', evidence(group, move[side])));
  }
  section.dataset.state = state;
  section.replaceChildren(summary, details);
}

const sections = Object.entries(labels).map(([group]) => {
  const section = tag('details', null, 'rule');
  rows.append(section);
  return [group, section];
});

function play() {
  if (!motion.matches || !figure.animate || !window.DOMMatrixReadOnly) return;
  // Continue from the current position, including when someone reverses a move.
  const current = (selector) => {
    const value = getComputedStyle(figure.querySelector(selector)).transform;
    return new DOMMatrixReadOnly(value === 'none' ? undefined : value);
  };
  const x = current('.carrier').e;
  const y = current('.load').f;
  const target = fix.checked ? 171 : -172;
  const height = -2;
  if (Math.abs(x - target) < 0.5 && Math.abs(y - height) < 0.5) return;
  for (const anim of figure.getAnimations({ subtree: true })) anim.cancel();
  // Raise the folder above both trays, roll along the rail and lower it.
  // Derive both cables from the same height as the clamp.
  const vertical = [y, -22, -22, height];
  const stops = [0, 0.23, 0.75, 1];
  const duration = 620 + Math.abs(target - x) * 2;
  for (const [selector, transforms] of [
    ['.carrier', [x, x, target, target].map((v) => 'translateX(' + v + 'px)')],
    ['.load', vertical.map((v) => 'translateY(' + v + 'px)')],
    ['.cable', vertical.map((v) => 'scaleY(' + (34 + v) / 34 + ')')],
  ]) {
    const frames = transforms.map((transform, i) => ({
      transform,
      offset: stops[i],
      easing: 'cubic-bezier(.4,0,.36,1)',
    }));
    figure.querySelector(selector).animate(frames, { duration, fill: 'forwards' });
  }
}
function cancelMotion() {
  if (!motion.matches)
    for (const animation of figure.getAnimations({ subtree: true })) animation.cancel();
}
motion.addEventListener('change', cancelMotion);

function resetRules() {
  const initial = sampleRules();
  owners.value = initial.codeowners.text;
  paths.value = initial.workflows[0].include.join('\n');
  fix.checked = false;
}

function sizePathHint(text) {
  const link = byId('jump');
  link.textContent = text + ' ↓';
  link.setAttribute('aria-label', text + '. Jump to results');
}

function sizePath() {
  destination.style.height = 'auto';
  destination.style.height = destination.scrollHeight + 'px';
}

function render(animate = false) {
  sizePath();
  const path = destination.value;
  for (const button of byId('samples').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(path === button.dataset.path));
  }
  const edits = { owners: owners.value, paths: paths.value };
  const rules = sampleRules(fix.checked, edits);
  ruleTable(rules);
  byId('lift-label').textContent = fix.checked ? 'Undo sample fix' : 'Try the fix';
  byId('save-message').textContent = '';
  warning.textContent = '';
  save.disabled = true;
  currentReport = undefined;
  let move;
  try {
    if (path === original) throw new Error('Choose a different path to preview a move.');
    if (path.startsWith(original + '/'))
      throw new Error('Choose a path outside the original file.');
    const reserved = [
      rules.codeowners.file,
      ...rules.guides.map((e) => e.file),
      ...rules.workflows.map((e) => e.file),
    ];
    if (
      reserved.some(
        (name) => name === path || path.startsWith(name + '/') || name.startsWith(path + '/')
      ) ||
      /(^|\/)AGENTS(?:\.override)?\.md$|^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)
    )
      throw new Error('Choose a file path outside the sample policy files.');
    currentReport = demo(path, fix.checked, edits);
    move = currentReport.moves[0];
  } catch (error) {
    destination.setAttribute('aria-invalid', 'true');
    rows.hidden = true;
    status.dataset.state = 'invalid';
    sizePathHint('Check the path');
    for (const lamp of figure.querySelectorAll('[data-lamp]')) lamp.removeAttribute('data-kept');
    status.textContent = 'Check the path';
    byId('explanation').textContent = error.message;
    destination.setAttribute('aria-describedby', 'explanation');
    return;
  }
  destination.removeAttribute('aria-invalid');
  destination.setAttribute('aria-describedby', 'hint');
  rows.hidden = false;
  save.disabled = false;
  const count = Object.values(move.lost).flat().length;
  const incomplete = currentReport.warnings.length > 0;
  status.dataset.state = incomplete ? 'invalid' : move.status;
  status.textContent = incomplete
    ? 'Check the rules'
    : count === 0
      ? 'No coverage lost'
      : count === 1
        ? '1 rule lost'
        : count + ' rules lost';
  sizePathHint(status.textContent);
  warning.textContent = currentReport.warnings.join(' ');
  byId('explanation').textContent = incomplete
    ? 'Some sample rules could not be read. Check the warnings in the rule editor before relying on the result.'
    : 'These rules apply to the next edit. For the current pull request, GitHub uses the base branch for code owners.';
  for (const [group, section] of sections) {
    updateRow(group, move, section);
    figure
      .querySelector('[data-lamp="' + group + '"]')
      .toggleAttribute('data-kept', !incomplete && !move.lost[group].length);
  }
  if (animate) play();
}

for (const sample of examples) {
  const button = tag('button', sample.name);
  button.type = 'button';
  button.dataset.path = sample.to;
  button.addEventListener('click', () => {
    destination.value = sample.to;
    render(true);
  });
  byId('samples').append(button);
}
byId('lift').addEventListener('click', () => {
  fix.checked = !fix.checked;
  render(true);
});
for (const input of [owners, paths]) input.addEventListener('input', () => render());
byId('reset').addEventListener('click', () => {
  resetRules();
  for (const anim of figure.getAnimations({ subtree: true })) anim.cancel();
  render();
  if (!warning.textContent) warning.textContent = 'The original sample rules are back.';
});
save.addEventListener('click', () => {
  if (!currentReport) return;
  const file = new Blob([format(currentReport, 'html')], { type: 'text/html;charset=utf-8' });
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = 'movelint-review.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
  byId('save-message').textContent =
    'The HTML report includes file paths and matching rules. Check it before sharing.';
});
fix.setAttribute('aria-describedby', 'repair-hint');
fix.addEventListener('change', () => render(true));
destination.addEventListener('input', () => render());
destination.addEventListener('change', play);
destination.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    play();
  }
});
window.addEventListener('resize', sizePath);
document.fonts.ready.then(sizePath);
byId('copy').addEventListener('click', async () => {
  const message = byId('copy-message');
  try {
    await navigator.clipboard.writeText(byId('command').textContent);
    message.textContent = 'Copied. Change ../your-repo to your own path.';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(byId('command'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    message.textContent = 'Use your copy command to copy the selected text.';
  }
});
resetRules();
render();
