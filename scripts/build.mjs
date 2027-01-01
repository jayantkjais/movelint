import { createHash } from 'node:crypto';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
await mkdir('.pages/fonts', { recursive: true });
for (const file of ['index.html', 'style.css']) {
  await copyFile('site/' + file, '.pages/' + file);
}
await copyFile('docs/brand/mark.svg', '.pages/mark.svg');
// A bundled worker keeps YAML parsing cancellable even in the offline edition.
const worker = await build({
  entryPoints: ['site/worker.mjs'],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
});
await build({
  entryPoints: ['site/app.mjs'],
  define: { MOVELINT_WORKER: JSON.stringify(worker.outputFiles[0].text) },
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  outfile: '.pages/app.js',
  minify: true,
});
await writeFile('.pages/.nojekyll', '');

// A standalone copy opens from disk, also when Pages is unavailable.
// Keep the browser entry point identical to the one used for the hosted demo.
const fonts = ['public-sans', 'bricolage-grotesque', 'jetbrains-mono'];
let css = await readFile('site/style.css', 'utf8');
const parserLicence = await readFile('node_modules/yaml/LICENSE', 'utf8');
const licences = [await readFile('LICENSE', 'utf8'), parserLicence];
await writeFile('.pages/yaml-LICENSE.txt', parserLicence);
for (const family of fonts) {
  for (const suffix of ['.woff2', '-LICENSE.txt']) {
    const file = family + suffix;
    await copyFile('site/fonts/' + file, '.pages/fonts/' + file);
  }
  const font = await readFile('site/fonts/' + family + '.woff2');
  css = css.replaceAll(
    'fonts/' + family + '.woff2',
    'data:font/woff2;base64,' + font.toString('base64')
  );
  licences.push(await readFile('site/fonts/' + family + '-LICENSE.txt', 'utf8'));
}

const script = (await readFile('.pages/app.js', 'utf8')).replace(/\r\n?/g, '\n');
if (/<\/script/i.test(script) || /<\/style/i.test(css))
  throw new Error('Cannot safely inline this build.');
const digest = createHash('sha256').update(script).digest('base64');
const policy =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; " +
  "script-src 'sha256-" +
  digest +
  "'; worker-src blob:; base-uri 'none'; form-action 'none'";
const logo =
  'data:image/svg+xml;base64,' + (await readFile('docs/brand/mark.svg')).toString('base64');
const notices = licences.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const page = (await readFile('site/index.html', 'utf8'))
  .replace(
    /<meta http-equiv="Content-Security-Policy" content="[^"]+">/u,
    '<meta http-equiv="Content-Security-Policy" content="' + policy + '">'
  )
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + css + '</style>')
  .replace('<script defer src="app.js"></script>', '')
  .replace('href="./"', 'href="#headline"')
  .replaceAll('"mark.svg"', '"' + logo + '"')
  .replace(
    '<a href="movelint-demo.html" download>Download offline app</a>',
    () =>
      '<details class="licenses"><summary>Licenses</summary><pre>' + notices + '</pre></details>'
  )
  .replace('</body>', () => '<script>' + script + '</script></body>');
if (
  !page.includes('<details class="licenses">') ||
  page.includes('src="app.js"') ||
  page.includes('href="style.css"') ||
  page.includes("url('fonts/")
) {
  throw new Error('The standalone file would still need external files.');
}
await writeFile('.pages/movelint-demo.html', page);
