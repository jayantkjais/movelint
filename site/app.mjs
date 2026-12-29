import {examples, demo, original, sampleRules} from '../src/demo.mjs';

const byId = id=>document.getElementById(id);
const destination = byId('destination');
const fix = byId('fix');
const status = byId('status');
const rows = byId('rows');
const figure = document.querySelector('.diagram');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const tag = (name,text,cls='')=>{
  const node=document.createElement(name);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
const labels = {owners:'Code owners', workflows:'GitHub Actions', instructions:'Agent instructions'};
const shortened = (group,value)=>group==='workflows' ? value.replace('.github/workflows/','').replace(' @ ',' · ') : value;

function evidence(group,scope) {
  if(group==='owners'){
    const line=scope.ownerRule;
    return line?line.file+':'+line.line+'   '+line.pattern+'  '+line.owners.join(' '):'No owner rule matches.';
  }
  if(group==='workflows'){
    return scope.gates.map(item=>[
      item.file.split('/').at(-1),item.event,
      item.matches?'included':'excluded',
      item.pattern??'no matching path'
    ].join('  ·  ')).join('\n');
  }
  return scope.instructions.join('\n')||'No applicable guide.';
}

function ruleTable(repaired) {
  const rules=sampleRules(repaired);
  const node=byId('rule-files');
  node.replaceChildren();
  const listing=(label,code)=>{
    node.append(tag('p',label), tag('pre',code));
  };
  listing(rules.codeowners.file,rules.codeowners.text);
  for(const workflow of rules.workflows){
    listing(workflow.file, 'on:\n  '+workflow.event+':\n    paths:\n'+workflow.include.map(rule=>"      - '"+rule+"'").join('\n'));
  }
  listing('Instruction files',rules.guides.map(g=>g.file).join('\n'));
}

function updateRow(group,move,section) {
  const lost=move.lost[group], added=move.gained[group];
  const kept=move.after[group].filter(key=>!added.includes(key));
  const isRelocated=group==='instructions'&&move.relocated.length>0;
  const state=lost.length?'lost':isRelocated?'moved':added.length?'added':'kept';
  const summary=tag('summary');
  const descriptions=tag('span',null,'reading');
  descriptions.append(tag('strong',labels[group]));
  if(lost.length)descriptions.append(tag('span','Lost '+lost.map(item=>shortened(group,item)).join(', '),'loss'));
  if(added.length)descriptions.append(tag('span','Added '+added.map(item=>shortened(group,item)).join(', '),'added'));
  if(isRelocated)descriptions.append(tag('span','Guide moved to '+move.relocated[0].to,'added'));
  if(!lost.length&&!added.length&&!isRelocated)descriptions.append(tag('span',kept.map(item=>shortened(group,item)).join(' · ')||'No matching rule'));
  const icon=tag('span',state==='lost'?'−':'✓','verdict');
  icon.setAttribute('aria-hidden','true');
  summary.append(icon, descriptions);
  const details=tag('div',null,'evidence');
  for(const side of ['before','after']){
    details.append(tag('div',side),tag('pre',evidence(group,move[side])));
  }
  section.dataset.state=state;
  section.replaceChildren(summary,details);
}

const sections = Object.entries(labels).map(([group])=>{
  const section=tag('details',null,'rule');
  rows.append(section);
  return [group,section];
});

function play() {
  if(!motion.matches)return;
  for (const anim of figure.getAnimations({subtree:true}))anim.cancel();
  figure.querySelector('.connection').animate([{strokeDashoffset:39},{strokeDashoffset:0}],{duration:620});
  figure.querySelector('.file').animate([
    {transform:'translate(-120px, 5px) scale(.84)'},
    {transform:'translate(0,-13px) scale(1)',offset:.45},
    {transform:'translate(120px, 5px) scale(.84)',offset:.86,opacity:1},
    {transform:'translate(120px,5px) scale(.84)',opacity:0},
  ],{duration:730,easing:'ease-in-out'});
}

function sizePath() {
  destination.style.height='auto';
  destination.style.height=destination.scrollHeight+'px';
}

function render(animate=false) {
  sizePath();
  const path=destination.value;
  for(const button of byId('samples').querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(path===button.dataset.path));
  }
  let move;
  try {
    if(path===original)throw new Error('Choose a different path to preview a move.');
    if(path.startsWith(original+'/'))throw new Error('Choose a path outside the original file.');
    const rules=sampleRules(fix.checked);
    const reserved=[rules.codeowners.file,...rules.guides.map(e=>e.file),...rules.workflows.map(e=>e.file)];
    if(reserved.some(name=>name===path||path.startsWith(name+'/')||name.startsWith(path+'/')) ||
        /(^|\/)AGENTS(?:\.override)?\.md$|^\.github\/workflows\/[^/]+\.ya?ml$/.test(path))
      throw new Error('Choose a file path outside the sample policy files.');
    move=demo(path,fix.checked).moves[0];
  }catch(error){
    destination.setAttribute('aria-invalid','true');
    rows.hidden=byId('rules').hidden=true;
    status.textContent='Check the path';
    byId('explanation').textContent=error.message;
    destination.setAttribute('aria-describedby','explanation');
    return;
  }
  destination.removeAttribute('aria-invalid');
  destination.setAttribute('aria-describedby','hint');
  rows.hidden=byId('rules').hidden=false;
  const count=Object.values(move.lost).flat().length;
  status.textContent=count===0?'No coverage lost':count===1?'1 rule lost':count+' rules lost';
  byId('explanation').textContent='Open a row to see what matches a future edit to this file. The current pull request still uses the base branch for reviewer selection.';
  for(const [group,section] of sections)updateRow(group,move,section);
  ruleTable(fix.checked);
  if(animate)play();
}

for(const sample of examples) {
  const button=tag('button',sample.name);
  button.type='button';
  button.dataset.path=sample.to;
  button.addEventListener('click',()=>{
    destination.value=sample.to;
    render(true);
  });
  byId('samples').append(button);
}
fix.setAttribute('aria-describedby','repair-hint');
fix.addEventListener('change',()=>render(true));
destination.addEventListener('input',()=>render());
destination.addEventListener('change',play);
destination.addEventListener('keydown',event=>{
  if (event.key==='Enter' && !event.isComposing) {
    event.preventDefault();
    play();
  }
});
window.addEventListener('resize',sizePath);
document.fonts.ready.then(sizePath);
byId('copy').addEventListener('click',async()=>{
  const message=byId('copy-message');
  try {
    await navigator.clipboard.writeText(byId('command').textContent);
    message.textContent='Copied. Change ../your-repo to your own path.';
  }catch{
    const range=document.createRange();
    range.selectNodeContents(byId('command'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    message.textContent='Use your copy command to copy the selected text.';
  }
});
render();
