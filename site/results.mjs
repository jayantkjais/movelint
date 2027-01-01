import { download, labels, tag, updateRow } from './display.mjs';
import { format } from '../src/report.mjs';

const el = id => document.getElementById(id);
const statuses = {loss: 'Lost coverage', review: 'Needs review', ok: 'No loss found'};
const pageSize = 5;
const priority = {loss: 0, review: 1, ok: 2};
const formats = {
  json: ['application/json', 'json'],
  html: ['text/html', 'html'],
  markdown: ['text/markdown', 'md'],
};
export function results() {
  let report;
  let list = [];
  let offset = 0;

  function show(move) {
    const pair = el('path-pair');
    pair.replaceChildren(tag('span', 'From'), tag('code', move.from), tag('span', 'To'), tag('code', move.to));
    el('review-checks').textContent = move.checks.join(' ');
    const rows = el('policy-results');
    rows.replaceChildren();
    for (const key of Object.keys(labels)) {
      const section = tag('details', null, 'rule');
      updateRow(key, move, section);
      rows.append(section);
    }
  }

  function page() {
    const menu = el('moves');
    menu.replaceChildren();
    const visible = list.slice(offset, offset + pageSize);
    for (const [i, move] of visible.entries()) {
      const item = tag('button');
      item.setAttribute('aria-pressed', String(!i));
      item.append(tag('code', move.from), tag('span', statuses[move.status], move.status));
      item.addEventListener('click', () => {
        for (const entry of menu.children) entry.setAttribute('aria-pressed', String(entry === item));
        show(move);
        el('file-report').focus({preventScroll: true});
        el('file-report').scrollIntoView({block: 'nearest'});
      });
      menu.append(item);
    }
    el('pager').hidden = list.length <= pageSize;
    el('page-range').textContent = (offset + 1) + '–' + (offset + visible.length) + ' of ' + list.length;
    el('prev').disabled = offset === 0;
    el('next').disabled = offset + pageSize >= list.length;
    show(visible[0]);
  }

  function filter() {
    if (!report) return;
    const mode = el('severity').value;
    list = report.moves.filter(move => mode === 'all' || move.status === mode)
      .sort((a, b) => priority[a.status] - priority[b.status]);
    offset = 0;
    page();
  }

  function showReview(value) {
    const {moves, loss, review} = value.counts;
    report = value;
    el('empty-review').hidden = true;
    el('assessment').hidden = false;
    el('edit-paths').hidden = false;
    const first = report.moves[0];
    const count = Object.values(first.lost).flat().length;
    el('review-title').dataset.state = value.status;
    el('review-title').textContent = moves === 1 && count
      ? count + (count === 1 ? ' rule lost' : ' rules lost')
      : loss ? loss + ' of ' + moves + ' lose coverage' : review ? 'Review the rules' : 'No loss found';
    const guides = report.movedGuides.length;
    el('review-caption').textContent = moves + (moves === 1 ? ' file' : ' files') + ' checked' +
      (guides ? ' · ' + guides + (guides === 1 ? ' guide moves' : ' guides move') + ' with the folder' : '') +
      '. Expand a rule to compare both paths.';
    const issues = el('issues');
    issues.replaceChildren();
    if (report.warnings.length) {
      const details = tag('details');
      details.open = true;
      details.append(tag('summary', 'Incomplete evidence'));
      for (const entry of report.warnings.slice(0, 10)) details.append(tag('p', entry));
      if (report.warnings.length > 10) details.append(tag('p', 'More warnings in the report.'));
      issues.append(details);
    }
    el('browse').hidden = moves === 1;
    const select = el('severity');
    select.replaceChildren(new Option('All files (' + moves + ')', 'all'));
    for (const [key, title] of Object.entries(statuses)) {
      if (value.counts[key]) select.add(new Option(title + ' (' + value.counts[key] + ')', key));
    }
    filter();
  }

  function render(reports, targets) {
    const options = el('alternatives');
    options.hidden = reports.length === 1;
    options.replaceChildren();
    if (!options.hidden) {
      for (const [position, value] of reports.entries()) {
        const choice = tag('button');
        choice.setAttribute('aria-pressed', String(!position));
        const totals = {owners: 0, workflows: 0, instructions: 0};
        for (const move of value.moves) {
          for (const key of Object.keys(totals)) totals[key] += move.lost[key].length;
        }
        const counts = [
          totals.owners + (totals.owners === 1 ? ' owner' : ' owners'),
          totals.workflows + (totals.workflows === 1 ? ' check' : ' checks'),
          totals.instructions + (totals.instructions === 1 ? ' guide' : ' guides'),
        ];
        const text = value.status === 'ok' ? 'No loss found'
          : value.status === 'review' ? 'Needs review'
          : 'Lost ' + counts.join(' · ') + (value.warnings.length ? ' · Incomplete' : '');
        choice.append(tag('code', targets[position]), tag('span', text, value.status));
        choice.addEventListener('click', () => {
          for (const button of options.children) button.setAttribute('aria-pressed', String(button === choice));
          el('saved').textContent = '';
          showReview(value);
        });
        options.append(choice);
      }
    }
    el('export-note').textContent = (options.hidden ? '' : 'Only the selected destination is exported. ') +
      'Reports include paths, owners and matching rules. Review them before sharing.';
    showReview(reports[0]);
  }

  function reset() {
    report = null;
    list = [];
    el('assessment').hidden = true;
    el('edit-paths').hidden = true;
    el('empty-review').hidden = false;
    delete el('review-title').dataset.state;
    el('review-title').textContent = 'What will change?';
    for (const id of ['review-caption','alternatives','issues','moves','path-pair','policy-results','review-checks','saved','severity','page-range']) {
      el(id).replaceChildren();
    }
  }

  el('severity').addEventListener('change', filter);
  for (const [id, step] of [['prev', -1], ['next', 1]]) {
    el(id).addEventListener('click', () => {
      offset += step * pageSize;
      page();
      el('moves').firstElementChild.focus();
    });
  }
  for (const button of el('downloads').querySelectorAll('button')) {
    const mode = button.dataset.format;
    const [type, ext] = formats[mode];
    button.addEventListener('click', () => {
      if (!report) return;
      download(format(report, mode, true), type, 'movelint-review.' + ext);
      el('saved').textContent = mode === 'markdown' && report.moves.length > 50
        ? 'Markdown includes the first 50 moves. Use HTML or JSON for all files.'
        : button.textContent.replace('Save ', '') + ' download requested.';
    });
  }
  return {render, reset};
}
