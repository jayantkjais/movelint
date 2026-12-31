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
:root{color-scheme:light dark;--bg:#fbfaf4;--fg:#1a312e;--sub:#516460;--line:#bfcbc3;--accent:#0a6759;--warn:#9e351c;--good:#0a6549;--surface:#edf2eb}
@media(prefers-color-scheme:dark){
:root{--bg:#132321;--fg:#f6f3df;--sub:#bad0c7;--line:#435e59;--accent:#8be2c4;--warn:#ffb499;--good:#93e5bb;--surface:#1d3531}}
*{box-sizing:border-box}
body{margin:0;color:var(--fg);background:var(--bg);font:1rem/1.5 system-ui,sans-serif}
main{margin:auto;max-width:1024px;padding:clamp(16px,4vw,56px);overflow-wrap:anywhere}
h1,h2,h3,p{margin:.35em 0}h1{font-size:clamp(1.85rem,4vw,2.8rem);letter-spacing:-.035em;line-height:1.12;margin:1.5rem 0 .5rem}
h2{font-size:1.12rem;line-height:1.4}h3{font-size:1rem;margin-top:1.3rem}
a{color:var(--accent);text-underline-offset:.2em}
a:focus-visible,summary:focus-visible{outline:2px solid currentColor;outline-offset:3px}
header strong{display:flex;align-items:center;gap:.5rem;font-size:1.28rem;letter-spacing:-.035em;border-bottom:1px solid var(--line);padding-bottom:.95rem}
header svg{width:2rem;height:2rem}
header p,span{color:var(--sub)}a{margin-right:1em;display:inline-block;padding:.6rem 0}
article,aside{padding:1.25rem 0;border-top:2px solid var(--fg);margin-top:1.5rem}
section{scroll-margin-top:1rem}
table{border-collapse:collapse;table-layout:fixed;width:100%;margin:1rem 0;text-align:left}
th,td{vertical-align:top;padding:.8rem .6rem;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
th{font-size:.9375rem;font-weight:650}
thead{background:var(--surface)}
th:first-child{width:20%}code{font:500 .91em/1.52 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.loss,.review,aside h2{color:var(--warn)}.ok{color:var(--good)}
ul{margin:.5rem 0;padding-inline-start:1.35em}li{margin:.35em 0;overflow-wrap:anywhere}
summary{cursor:pointer;color:var(--accent);font-weight:600;padding:.6rem 0;width:fit-content}
details p{margin:.45em 0;font-size:.93rem}
@media(max-width:600px){
 thead{position:absolute;overflow:hidden;clip-path:inset(50%);width:1px;height:1px}
 tbody,tbody tr,tbody td,tbody th,tbody th:first-child{display:block;width:100%}
 tbody th{padding:.55rem .45rem;border:none;background:var(--surface)}
 td{font-size:.89rem;padding:.6rem .2rem;display:block;border:none}
 td::before{display:block;font-weight:650;font-size:.85rem;color:var(--sub);margin-bottom:3px}
 td:nth-child(2)::before{content:'Before'}td:nth-child(3)::before{content:'After'}
 td:last-child{padding-bottom:1.1rem}
}
@media print{body{background:white;color:black}main{padding:0}article,tr{break-inside:avoid}nav{display:none}
 :root{color-scheme:light;--sub:#333;--warn:#7d2017;--good:#145445;--accent:#044a3f;--fg:#000;--line:#999}
}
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
  const scope = report.mode === 'folder'
    ? '<p>Working folder preview. Includes untracked files visible to the picker. Check for omitted hidden files and verify staged changes with Git.</p>' +
      '<details><summary>Policies used for this preview</summary><h3>Before</h3>' + items(report.policies.before) +
      '<h3>After</h3>' + items(report.policies.after) + '</details>'
    : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>MoveLint — Rename review</title><style>'+style+'</style></head><body><main>'+
    '<header><strong><svg viewBox="0 0 72 68" aria-hidden="true"><path d="M8 52V13l28 24 25-25m-19 0h19v19" fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round"/><path d="M47 42h20v20H47z" fill="#edaa21" stroke="currentColor" stroke-width="3"/><circle cx="8" cy="53" r="7" fill="#edaa21" stroke="currentColor" stroke-width="3"/></svg>MoveLint</strong><h1>Rename review</h1><p>'+escape(summary)+'</p>'+version+scope+
    '<p>What would match a future edit to each file? The current pull request uses the base branch for code owners.</p>'+
    (index?'<nav aria-label="Results">'+index+'</nav>':'')+'</header>'+
    (alerts.length?'<aside><h2>Review these warnings</h2><ul>'+alerts.join('')+'</ul></aside>':'')+
    (sections.length?sections.join(''):'<p>No rename pairs detected. Other edits are outside this report.</p>')+
    '</main></body></html>';
}
