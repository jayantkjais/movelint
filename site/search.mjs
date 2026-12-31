import { tag } from './display.mjs';

// Keep the menu small even for a large working copy. The text field remains a
// valid way to enter an exact path regardless of the number of partial matches.
export function pathSearch(input, list, status, choices, onSelect) {
  let active = -1;
  let visible = [];
  const close = () => {
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    status.textContent = '';
    list.hidden = true;
    list.replaceChildren();
    visible = [];
  };

  function open() {
    close();
    const needle = input.value.toLowerCase();
    const matches = [];
    const partial = [];
    for (const path of choices()) {
      const normalized = path.toLowerCase();
      if (normalized.startsWith(needle)) matches.push(path);
      else if (normalized.includes(needle)) partial.push(path);
    }
    const count = matches.length + partial.length;
    visible = matches.slice(0, 12).concat(partial.slice(0, Math.max(0, 12 - matches.length)));
    if (!count) {
      status.textContent = 'No matching paths.';
      return;
    }
    for (const [i, path] of visible.entries()) {
      const item = tag('li', path);
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.id = 'path-' + i;
      item.dataset.folder = String(path.endsWith('/'));
      list.append(item);
    }
    input.setAttribute('aria-expanded', 'true');
    list.hidden = false;
    list.scrollTop = 0;
    status.textContent = count + ' matches. Use arrow keys to select a path.';
  }

  function select(index) {
    input.value = visible[index];
    close();
    onSelect(input.value);
  }

  input.addEventListener('input', open);
  input.addEventListener('click', open);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      select(active);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (list.hidden) open();
      if (!visible.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 && step < 0 ? visible.length - 1 : (active + step + visible.length) % visible.length;
      for (const [i, item] of [...list.children].entries()) item.setAttribute('aria-selected', String(i === active));
      const item = list.children[active];
      input.setAttribute('aria-activedescendant', item.id);
      item.scrollIntoView({block: 'nearest'});
    }
  });
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => {
    const item = event.target.closest('[role="option"]');
    if (item) select([...list.children].indexOf(item));
  });
  return close;
}
