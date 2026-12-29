/** Small, bounded path matchers. Rules are data, never regular expression source. */

export function checkPath(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\0-\x1f\x7f\\]/u.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      /^[A-Za-z]:\//u.test(value)) {
    throw new Error('Expected a repository-relative file path with forward slashes and no dot segments or controls.');
  }
  return value;
}

function characterSet(group) {
  if (!/^[a-zA-Z0-9-]+$/u.test(group)) throw new Error('Unsupported character class');
  const chars = new Set();
  for (let i = 0; i < group.length; i++) {
    if (group[i] === '-') throw new Error('Invalid character range');
    if (group[i + 1] !== '-') {
      chars.add(group[i]);
      continue;
    }
    const start = group[i];
    const end = group[i + 2];
    if (!end || start > end ||
        ![/^[a-z]{2}$/u, /^[A-Z]{2}$/u, /^[0-9]{2}$/u].some(re => re.test(start + end))) {
      throw new Error('Invalid character range');
    }
    for (let n = start.charCodeAt(0); n <= end.charCodeAt(0); n++) chars.add(String.fromCharCode(n));
    i += 2;
  }
  return char => chars.has(char);
}

// CODEOWNERS uses '?' for one character. Actions uses it for an optional
// preceding character. They deliberately do not share an off-the-shelf glob.
function compileSegment(source, mode) {
  const chars = Array.from(source);
  const tokens = [];
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char === '*') {
      tokens.push({repeat: '*'});
      continue;
    }
    if (mode === 'actions' && (char === '?' || char === '+')) {
      const previous = tokens.at(-1);
      if (!previous || previous.repeat) throw new Error('Unsupported quantifier');
      previous.repeat = char;
      continue;
    }
    if (mode === 'actions' && char === '[') {
      const end = chars.indexOf(']', i + 1);
      if (end < 0) throw new Error('Unclosed character class');
      tokens.push({test: characterSet(chars.slice(i + 1, end).join(''))});
      i = end;
      continue;
    }
    if (mode === 'owners' && char === '?') tokens.push({test: () => true});
    else tokens.push({test: value => value === char});
  }
  if (!/[?*+[]/u.test(source)) return segment => segment === source;
  return segment => {
    const letters = Array.from(segment);
    let previous = new Uint8Array(letters.length + 1);
    previous[0] = 1;
    for (const {repeat, test} of tokens) {
      const next = new Uint8Array(letters.length + 1);
      if (repeat === '*' || repeat === '?') next[0] = previous[0];
      for (let n = 1; n < next.length; n++) {
        if (repeat === '*') next[n] = previous[n] || next[n - 1];
        else if (repeat === '?' && previous[n]) next[n] = 1;
        else if (test(letters[n - 1])) next[n] = previous[n - 1] || (repeat === '+' && next[n - 1]);
      }
      previous = next;
    }
    return Boolean(previous.at(-1));
  };
}

export function matcher(input, mode) {
  if (!['actions', 'owners'].includes(mode)) throw new Error('Unknown match mode');
  if (typeof input !== 'string' || !input || input.length > 1024 ||
      /[\0-\x1f\x7f\\]/u.test(input) || input.startsWith('!')) throw new Error('Unsupported pattern');
  const owners = mode === 'owners';
  if (owners && /[[\]]/u.test(input)) throw new Error('CODEOWNERS has no bracket ranges');
  const directory = owners && input.endsWith('/');
  const pattern = directory ? input.slice(0, -1) : input;
  const anywhere = owners && !pattern.includes('/');
  const body = owners && pattern.startsWith('/') ? pattern.slice(1) : pattern;
  const segments = body.split('/');
  if (segments.some(part => !part || part === '.' || part === '..' ||
      (part !== '**' && part.includes('**')))) throw new Error('Use ** as a complete path segment');
  const steps = segments.map(part => part === '**' ? null : compileSegment(part, mode));
  if (anywhere) {
    const match = steps[0] || (() => true);
    return path => {
      const parts = path.split('/');
      return (directory ? parts.slice(0, -1) : parts).some(match);
    };
  }
  return path => {
    const parts = path.split('/');
    let reachable = new Set([0]);
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const next = new Set();
      if (!step) {
        const from = Math.min(...reachable);
        // A final /** matches descendants. A /**/ between segments can be empty.
        const start = from + (i === steps.length - 1 ? 1 : 0);
        for (let n = start; n <= parts.length; n++) next.add(n);
      } else {
        for (const pos of reachable) if (pos < parts.length && step(parts[pos])) next.add(pos + 1);
      }
      if (!next.size) return false;
      reachable = next;
    }
    if (directory) return [...reachable].some(n => n < parts.length);
    // A wildcard in the final component describes a filename, whereas a
    // literal last component can refer to a directory and its contents.
    if (owners && !/[*?]/u.test(segments.at(-1))) return true;
    return reachable.has(parts.length);
  };
}
