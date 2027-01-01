import { indexFolder, planMove } from '../src/folder.mjs';
import { tag } from './display.mjs';
import { pathSearch } from './search.mjs';
import { results } from './results.mjs';

const el = id => document.getElementById(id);

function inventory(index) {
  const {owners, policies, workflows, guides, entries, root, skipped} = index;
  el('project-name').textContent = root;
  const summary = [
    owners || 'No CODEOWNERS',
    workflows.length + (workflows.length === 1 ? ' workflow' : ' workflows'),
    guides.length + (guides.length === 1 ? ' guide' : ' guides'),
  ];
  el('inventory-header').textContent = summary.join(' · ');
  el('inventory').open = false;
  const list = el('policy-files');
  list.replaceChildren();
  for (const name of policies.slice(0, 100)) list.append(tag('code', name));
  if (policies.length > 100) list.append(tag('span', 'Showing the first 100 of ' + policies.length + ' paths.'));
  el('excluded').textContent = entries.size + ' files indexed. ' + skipped +
    ' excluded. The first CODEOWNERS file in .github, the root or docs takes precedence.';
  el('scope-note').textContent = policies.length
    ? 'Check the list for missing or hidden policies. Only rules for the selected paths are read.'
    : 'No policies found. Select the repository root and check that your browser includes hidden files.';
}

export function mount() {
  const picker = el('repository');
  const choose = el('choose');
  const project = el('project');
  const from = el('from');
  const to = el('to');
  const note = el('picker-note');
  const feedback = el('feedback');
  const compare = el('compare');
  const alternate = el('alternate');
  const sample = el('try');
  const output = results();
  let index;
  let worker;
  let timer;

  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    el('cancel').hidden = true;
    el('review').disabled = false;
    el('review-result').removeAttribute('aria-busy');
  }

  function invalidate() {
    stop();
    output.reset();
    feedback.textContent = '';
    feedback.className = '';
  }

  const close = pathSearch(from, el('matches'), el('found'), () => index?.sourcePaths ?? [], value => {
    invalidate();
    if (!to.value) to.value = value;
    to.focus();
    to.select();
  });

  function reset() {
    invalidate();
    close();
    index = undefined;
    el('move-form').reset();
    compare.open = false;
    sample.hidden = false;
    picker.value = '';
    el('choose-name').textContent = 'Choose repository';
    for (const id of ['project-name', 'policy-files', 'inventory-header', 'excluded', 'scope-note']) el(id).replaceChildren();
    project.hidden = true;
    note.textContent = '';
  }

  if (!('webkitdirectory' in picker) || !window.Worker) {
    choose.hidden = true;
    note.textContent = 'Use the example here, or choose a folder in a desktop browser.';
  }
  choose.addEventListener('click', () => picker.click());
  el('forget').addEventListener('click', () => {
    reset();
    choose.focus();
    note.textContent = 'Folder cleared.';
  });
  picker.addEventListener('change', async () => {
    if (!picker.files.length) return;
    const files = picker.files.length > 100_000 ? {length: picker.files.length} : Array.from(picker.files);
    reset();
    note.textContent = 'Indexing filenames…';
    choose.disabled = true;
    await new Promise(resolve => setTimeout(resolve, 20));
    try {
      index = indexFolder(files);
      inventory(index);
      project.hidden = false;
      sample.hidden = true;
      el('choose-name').textContent = 'Change folder';
      note.textContent = '';
      el('project-name').focus({preventScroll: true});
      project.scrollIntoView({block: 'start'});
    } catch (error) {
      note.textContent = error.message;
    } finally {
      choose.disabled = false;
    }
  });

  el('edit-paths').addEventListener('click', () => {
    to.focus({preventScroll: true});
    to.scrollIntoView({block: 'center'});
  });
  el('sample-link').addEventListener('click', () => {
    sample.hidden = false;
    window.dispatchEvent(new Event('resize'));
    sample.focus({preventScroll: true});
  });
  for (const input of [from, to, alternate]) input.addEventListener('input', invalidate);
  compare.addEventListener('toggle', () => {
    invalidate();
    el('review').textContent = compare.open ? 'Compare paths' : 'Check move';
  });
  el('cancel').addEventListener('click', () => {
    invalidate();
    feedback.textContent = 'Review cancelled.';
    el('review').focus();
  });

  function fail(message) {
    stop();
    el('review').focus();
    feedback.className = 'loss';
    feedback.textContent = message;
  }

  el('move-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!index) return;
    invalidate();
    close();
    try {
      const targets = compare.open ? [to.value, alternate.value] : [to.value];
      if (targets.some(path => !path)) throw new Error('Enter a path for each destination.');
      const plans = targets.map(path => planMove(index, from.value, path));
      if (plans[0].files[0].to === plans[1]?.files[0].to) throw new Error('Choose two different destinations.');
      const count = plans[0].files.length;
      feedback.textContent = 'Checking ' + count + (count === 1 ? ' file…' : ' files…');
      el('review').disabled = true;
      el('cancel').hidden = false;
      el('review-result').setAttribute('aria-busy', 'true');

      // Embed the same parser in both editions. Keep costly parsing off the
      // main thread and terminate it on cancellation, path edits or timeout.
      const url = URL.createObjectURL(new Blob([MOVELINT_WORKER], {type: 'text/javascript'}));
      let active;
      try {
        active = worker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      timer = setTimeout(() => {
        if (active === worker) fail('The review took too long. Check a smaller folder or use the CLI.');
      }, 20_000);
      active.onerror = event => {
        event.preventDefault();
        if (active === worker) fail('The local parser stopped. Try another browser or the CLI.');
      };
      active.onmessage = ({data}) => {
        if (active !== worker) return;
        if (data.error) return fail(data.error);
        stop();
        output.render(data.reports, targets);
        feedback.textContent = '';
        el('review-result').focus({preventScroll: true});
        if (matchMedia('(max-width: 820px)').matches) el('review-result').scrollIntoView({block: 'start'});
      };
      active.postMessage(plans);
    } catch (error) {
      fail(error.message);
    }
  });
  window.addEventListener('pagehide', reset);
}
