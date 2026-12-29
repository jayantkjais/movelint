import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
await mkdir('.pages/fonts',{recursive:true});
for(const file of ['index.html','style.css'])await copyFile('site/'+file,'.pages/'+file);
for(const family of ['geist','bricolage-grotesque','jetbrains-mono']){
  for(const suffix of ['.woff2','-LICENSE.txt']){
    const file=family+suffix;
    await copyFile('site/fonts/'+file,'.pages/fonts/'+file);
  }
}
await copyFile('docs/brand/mark.svg','.pages/mark.svg');
await build({entryPoints:['site/app.mjs'],bundle:true,format:'iife',platform:'browser',
  target:'es2022',outfile:'.pages/app.js',minify:true});
await writeFile('.pages/.nojekyll','');
