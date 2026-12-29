// Standalone, script-free HTML. Output can contain private paths and owner names.
// Escape all repository data, including control and directional characters.
const escape = value=>String(value)
  .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,
    char=>'\\u'+char.codePointAt(0).toString(16).padStart(4,'0'))
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'","&#39;");
const code = value=>'<code>'+escape(value)+'</code>';
const items = list=>list.length ? list.map(code).join('<br>') : '<span>None</span>';

const style = `
:root{color-scheme:light dark;--bg:#f2f4f9;--panel:white;--fg:#172342;--sub:#4a5975;--line:#dbe1ef;--blue:#3046de;--warn:#9a3412;--good:#156342}
@media(prefers-color-scheme:dark){:root{--bg:#0d1422;--panel:#182236;--fg:#f0f4ff;--sub:#b6c3dd;--line:#3f506f;--blue:#a9bdff;--warn:#ffb19b;--good:#95ebc8}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}
main{margin:auto;max-width:960px;padding:clamp(16px,4vw,54px) 4vw}
h1,h2,h3,p{margin:.35em 0}h1{font-size:clamp(2rem,5vw,3rem);letter-spacing:-.04em;line-height:1.08}
h2{font-size:1.12rem;line-height:1.4}h3{font-size:1rem;margin-top:1.3rem}
a,header strong{color:var(--blue);text-underline-offset:.2em}
header strong{display:block;margin-bottom:1rem;font-size:1.3rem}header{margin-bottom:2rem}
header p,span{color:var(--sub)}a{margin-right:1em;display:inline-block;padding:.3rem 0}
article,aside{margin:1rem 0;padding:clamp(16px,3vw,28px);border-radius:14px;background:var(--panel);border:1px solid var(--line)}
table{border-collapse:collapse;table-layout:fixed;width:100%;margin:1rem 0;text-align:left}
th,td{vertical-align:top;padding:.72rem .35rem;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
th:first-child{width:23%}code{font:500 .91em/1.45 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.loss,.review,aside h2{color:var(--warn)}.ok{color:var(--good)}
ul{margin:.5rem 0;padding-inline-start:1.35em}li{margin:.35em 0;overflow-wrap:anywhere}
summary{cursor:pointer;color:var(--blue);font-weight:600;padding:.4em 0}
details p{margin:.45em 0;font-size:.93rem}
@media(max-width:520px){table{font-size:.82rem}td,th{padding-inline:.18rem}th:first-child{width:27%}}
@media print{body{background:white;color:black}main{padding:0}article{break-inside:avoid;box-shadow:none}nav{display:none}}
`;

const labels={owners:'Owners',workflows:'Workflows',instructions:'Guides'};
const titles={loss:'Coverage lost',review:'Manual review',ok:'No loss detected'};
function evidence(scope) {
  const rule=scope.ownerRule;
  const line=rule?code(rule.file+':'+rule.line+' '+rule.pattern):'No owner rule matches.';
  const gates=scope.gates.map(item=>'<li>'+code(item.file+' @ '+item.event)+' · '+
    (item.matches?'included':'excluded')+' · '+code(item.mode)+(item.pattern?' '+code(item.pattern):'')+'</li>');
  return '<p>'+line+'</p>'+(gates.length?'<ul>'+gates.join('')+'</ul>':'');
}

function block(move) {
  const changes=[];
  const rows=Object.entries(labels).map(([group,label])=>{
    for(const value of move.lost[group])changes.push('<li class="loss">Lost '+code(value)+'</li>');
    for(const value of move.gained[group])changes.push('<li class="ok">Gained '+code(value)+'</li>');
    return '<tr><th scope="row">'+label+'</th><td>'+items(move.before[group])+'</td><td>'+items(move.after[group])+'</td></tr>';
  });
  for(const value of move.relocated)changes.push('<li>Identical guide found at '+code(value.to)+'</li>');
  for(const value of move.changed)changes.push('<li>Updated guide '+code(value)+'</li>');
  for(const value of move.checks)changes.push('<li>'+escape(value)+'</li>');
  return '<article><strong class="'+move.status+'">'+titles[move.status]+'</strong>'+
    '<h2>'+code(move.from)+' → '+code(move.to)+'</h2>'+
    (changes.length?'<ul>'+changes.join('')+'</ul>':'')+
    '<table><thead><tr><th scope="col">Rule</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>'+
    '<tbody>'+rows.join('')+'</tbody></table>'+
    '<details><summary>Show matching rules</summary><h3>Before</h3>'+evidence(move.before)+
    '<h3>After</h3>'+evidence(move.after)+'</details></article>';
}

export function offline(report,summary) {
  const states=['loss','review','ok'].filter(name=>report.counts[name]);
  const alerts=report.warnings.map(entry=>'<li>'+escape(entry)+'</li>');
  const index=states.map(name=>'<a href="#'+name+'">'+titles[name]+' ('+report.counts[name]+')</a>').join('');
  const sections=states.map(name=>'<section id="'+name+'" aria-label="'+titles[name]+'">'+
    report.moves.filter(m=>m.status===name).map(block).join('')+'</section>');
  const version=report.base?'<p>'+code(report.base.slice(0,12))+' → '+
    (report.mode==='preview'?'preview':report.head?code(report.head.slice(0,12)):'index')+'</p>':'';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>MoveLint — Rename review</title><style>'+style+'</style></head><body><main>'+
    '<header><strong>MoveLint</strong><h1>Rename review</h1><p>'+escape(summary)+'</p>'+version+
    '<p>What would match a future edit to each file? The current pull request uses the base branch for code owners.</p>'+
    (index?'<nav aria-label="Results">'+index+'</nav>':'')+'</header>'+
    (alerts.length?'<aside><h2>Review these warnings</h2><ul>'+alerts.join('')+'</ul></aside>':'')+
    (sections.length?sections.join(''):'<p>No rename pairs detected. Other edits are outside this report.</p>')+
    '</main></body></html>';
}
