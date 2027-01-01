import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { inspectRepository } from './git.mjs';
import { demo } from './demo.mjs';
import { exitStatus, format } from './report.mjs';

const usage = 'MoveLint · preview path coverage after a Git rename\n\n' +
  '  movelint demo [--repaired]\n' +
  '  movelint preview OLD NEW [--ref COMMIT]\n' +
  '  movelint staged [--similarity 50]\n' +
  '  movelint diff BASE HEAD [--similarity 50]\n\n' +
  'Paths are relative to the repository root. Use -- to separate paths starting with a dash.\n' +
  'Options: --format text|markdown|json|html, --explain, --repo DIRECTORY, --help, --version\n' +
  'Exits: 0 clear, 1 lost coverage, 2 invalid input, 3 manual review.';

export function main(args, write = console.log) {
  const {values, positionals} = parseArgs({args,allowPositionals:true,strict:true,options:{
    format:{type:'string',default:'text'}, explain:{type:'boolean'}, repo:{type:'string'},
    similarity:{type:'string'}, ref:{type:'string'}, repaired:{type:'boolean'},
    help:{type:'boolean',short:'h'}, version:{type:'boolean',short:'v'}
  }});
  if (values.help || !args.length) { write(usage); return 0; }
  if (values.version) {
    const manifest = new URL('../package.json', import.meta.url);
    write(JSON.parse(readFileSync(manifest, 'utf8')).version);
    return 0;
  }
  const [mode, ...paths] = positionals;
  const modes = new Map([['preview',2],['diff',2],['staged',0],['demo',0]]);
  if (!modes.has(mode) || paths.length !== modes.get(mode)) throw new Error('Check command and argument count with movelint --help.');
  if (!['text','json','markdown','html'].includes(values.format)) throw new Error('Expected --format text, json, markdown or html.');
  if (values.ref !== undefined && mode !== 'preview') throw new Error('--ref applies only to preview.');
  if (values.repaired && mode !== 'demo') throw new Error('--repaired applies only to demo.');
  if (values.repo !== undefined && (!values.repo || mode === 'demo')) throw new Error('Use --repo DIRECTORY with a Git command.');
  if (values.similarity !== undefined && (!['diff','staged'].includes(mode) || !/^(?:[1-9]\d?|100)$/u.test(values.similarity))) {
    throw new Error('--similarity requires a percentage between 1 and 100, for diff or staged.');
  }
  const result = mode === 'demo' ? {...demo(undefined,values.repaired),mode:'demo'} :
    inspectRepository(values.repo ?? process.cwd(), {
      mode,threshold:Number(values.similarity ?? 50),ref:mode === 'diff' ? paths[0] : values.ref,
      head:paths[1],from:paths[0],to:paths[1]
    });
  write(format(result, values.format, values.explain));
  return exitStatus(result);
}
