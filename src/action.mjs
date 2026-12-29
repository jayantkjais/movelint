import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { inspectRepository } from './git.mjs';
import { format } from './report.mjs';

export function run(env) {
  if (!['loss','review','never'].includes(env.FAIL_ON)) throw new Error('Unknown fail-on setting');
  if (!/^(?:[1-9]\d?|100)$/u.test(env.SIMILARITY)) throw new Error('Invalid similarity');
  if (!env.BASE || !env.HEAD_COMMIT) throw new Error('Both base and head are required');
  const result=inspectRepository(env.GITHUB_WORKSPACE, {
    mode:'diff',ref:env.BASE,head:env.HEAD_COMMIT,threshold:Number(env.SIMILARITY)
  });
  const summary=format(result,'markdown',true);
  // GitHub enforces a size limit per summary. Drop complete sections rather
  // than cutting mid-record or splitting a multi-byte path.
  const parts=summary.split('\n### ');
  let body=parts[0];
  const note='\n\nThe report is long. Run MoveLint locally with --format json for details.';
  const limit=950_000;
  if (Buffer.byteLength(body)>limit)body='## MoveLint\n\nManual review needed.'+note;
  else for (const section of parts.slice(1)) {
    if (Buffer.byteLength(body)+Buffer.byteLength(section)+5>limit) {
      body+=note;
      break;
    }
    body+='\n### '+section;
  }
  appendFileSync(env.GITHUB_STEP_SUMMARY,body+'\n');
  appendFileSync(env.GITHUB_OUTPUT,'status='+result.status+'\n');
  console.log('MoveLint: '+result.counts.moves+' moves, '+result.counts.loss+' with losses, '+result.counts.review+' to review.');
  return env.FAIL_ON!=='never' &&
    (result.status==='loss'||(env.FAIL_ON==='review' && result.status==='review')) ? 1 : 0;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode=run(process.env);
  } catch(error) {
    console.error('MoveLint: '+error.message.replace(/[\0-\x1f\x7f]/gu,' '));
    process.exitCode=2;
  }
}
