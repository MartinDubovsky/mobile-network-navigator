const E=require('../env');
const { chromium } = require('playwright');
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++;};
/* Check and decide: tick several groups and set one interface for all of them */
const load=async(p,f)=>{const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>trPick())]);await fc.setFiles(f);await p.waitForFunction(()=>!trJob&&TR,null,{timeout:30000});await p.waitForTimeout(200);};
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1600,height:1000}});const errs=[];p.on('pageerror',e=>errs.push(String(e)));
await p.goto(E.APP);await p.waitForTimeout(200);await p.click('#trbtn');await load(p,E.CAP+'/a.pcapng');
const G=await p.evaluate(()=>TR.groups.map(g=>({gk:g.gk,lbl:g.lbl,plain:!!g.plain})));console.log('  groups: '+G.map(g=>g.gk).join(' '));
const box=k=>`#panel input[data-tsel="${k}"]`,bar=()=>p.textContent('#panel .trbulk');
ok(G.length===8&&await p.locator('#panel input[data-tsel]').count()===9,'a checkbox per group and one for all');
ok(/Tick several groups/.test(await bar()),'hint while nothing is ticked');
const plain=G.filter(g=>g.plain).map(g=>g.gk);ok(plain.length===3,'3 plain-IP groups');
await p.click(box(plain[0]));await p.click(box(plain[1]));
ok(/2 selected/.test(await bar())&&await p.evaluate(()=>document.querySelectorAll('#panel tr.trsel').length===2),'2 ticked, rows highlighted');
let opts=await p.evaluate(()=>[...document.querySelectorAll('#trbulksel optgroup')].map(g=>g.label+':'+[...g.children].map(o=>o.value).join(',')));console.log('  '+opts.join(' | '));
ok(/^Candidates:.*sgi/.test(opts[0])&&/gi/.test(opts[0])&&/n6/.test(opts[0])&&!/s11/.test(opts.join()),'options: candidates first, user plane only');
ok(await p.evaluate(()=>{const h=document.querySelector('#panel input[data-tsel="*"]');return h.indeterminate&&!h.checked;}),'header checkbox half-ticked');
/* shift-click: a range */
const ks=G.map(g=>g.gk);await p.click(box(ks[0]));await p.click(box(ks[3]),{modifiers:['Shift']});
let sel=await p.evaluate(()=>[...trDecSel]);ok([0,1,2,3].every(i=>sel.includes(ks[i])),'Shift-click ticks the range 1–4 ('+sel.length+' ticked)');
/* mixed planes: both plane lists */
opts=await p.evaluate(()=>[...document.querySelectorAll('#trbulksel optgroup')].map(g=>g.label));ok(opts.some(l=>/user and control plane/.test(l)),'mixed selection: other interfaces of both planes');
/* apply without choosing */
await p.click('[data-ta=decbulk]');ok(await p.evaluate(()=>trDecSel.size)===sel.length&&await p.evaluate(()=>/Choose the interface/.test([...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|'))),'Apply without a choice: asks for it, nothing changed');
/* clear, select the plain ones, set SGi */
await p.click('[data-ta=decsel][data-v=clear]');ok(await p.evaluate(()=>trDecSel.size===0),'select none');
for(const k of plain)await p.click(box(k));await p.selectOption('#trbulksel','sgi');await p.click('[data-ta=decbulk]');
let man=await p.evaluate(()=>({...TR.manual}));ok(plain.every(k=>man[k]==='sgi')&&Object.keys(man).length===3,'SGi set for the 3 plain-IP groups');
ok(await p.evaluate(()=>trDecSel.size===0&&/SGi set for 3 groups/.test([...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|'))),'selection cleared, toast');
ok(await p.evaluate(ks=>ks.every(k=>document.querySelector(`select[data-tg="${k}"]`).value==='sgi'),plain),'each row shows SGi, badge assigned');
ok(await p.evaluate(()=>TR.rows.some(r=>r.canon==='sgi'&&r.conf.manual)),'the SGi interface row counts them as assigned');
/* quick picks */
await p.click('[data-ta=decsel][data-v=undecided]');sel=await p.evaluate(()=>[...trDecSel]);
const und=await p.evaluate(()=>TR.groups.filter(G=>TR.manual[G.gk]==null&&!trTop(G.cur)).map(G=>G.gk));ok(sel.length===und.length&&und.length>0,'select undecided: '+und.length);
await p.click('[data-ta=decsel][data-v=all]');ok(await p.evaluate(()=>trDecSel.size===TR.groups.length&&document.querySelector('#panel input[data-tsel="*"]').checked),'select all (header ticked)');
/* not a mobile-network interface, then automatic again */
await p.selectOption('#trbulksel','none');await p.click('[data-ta=decbulk]');ok(await p.evaluate(()=>TR.groups.every(G=>TR.manual[G.gk]==='none')),'all: not a mobile-network interface');
await p.click(box('*'));await p.selectOption('#trbulksel','auto');await p.click('[data-ta=decbulk]');ok(await p.evaluate(()=>Object.keys(TR.manual).length===0),'automatic: your choices removed');
/* the selection survives a re-render, not a new trace */
await p.click(box(ks[1]));await p.evaluate(()=>{trResolve();trRender();});ok(await p.evaluate(k=>trDecSel.has(k)&&document.querySelector(`input[data-tsel="${k}"]`).checked,ks[1]),'selection kept across re-renders');
await load(p,E.CAP+'/a.pcapng');ok(await p.evaluate(()=>trDecSel.size===0),'cleared when a trace is opened');
/* single-row selector still works */
await p.evaluate(k=>{const s=document.querySelector(`select[data-tg="${k}"]`);s.value='gi';s.dispatchEvent(new Event('change',{bubbles:true}));},plain[0]);ok(await p.evaluate(k=>TR.manual[k]==='gi',plain[0]),'per-row selector unchanged');
/* each group's own guess: select likely, confirm – every group keeps its own interface (l-guess: a partly guessed GTP-U group,
   Gy guessed as two interfaces, IKEv2 ⇒ SWu, X2AP without a guess) */
await load(p,E.CAP+'/l-guess.pcapng');
const toasts=()=>p.evaluate(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|'));
const GQ=await p.evaluate(()=>TR.groups.map(g=>g.gk));console.log('  groups: '+GQ.join(' '));
ok(GQ.length===4&&['gtpu|300|0','dia:4|600|0','x2ap|700|0','ike||0'].every(k=>GQ.includes(k)),'l-guess: 4 groups');
ok(/confirm each one’s own guess/.test(await bar()),'hint mentions confirming the guesses');
await p.click('[data-ta=decsel][data-v=likely]');
ok(await p.evaluate(()=>[...trDecSel].sort().join())===['dia:4|600|0','gtpu|300|0','ike||0'].sort().join(),'select likely: GTP-U, Gy, IKEv2');
ok(/Confirm each guess \(2\)/.test(await bar()),'button: 2 guesses can be confirmed (Gy names two interfaces)');
await p.evaluate(()=>document.querySelectorAll('.toast').forEach(t=>t.remove()));
await p.click('[data-ta=decguess]');
let mq=await p.evaluate(()=>({...TR.manual}));console.log('  manual: '+JSON.stringify(mq));
ok(mq['gtpu|300|0']==='n3'&&mq['ike||0']==='swu'&&Object.keys(mq).length===2,'each group gets its own guess: GTP-U → N3, IKEv2 → SWu');
let tq=await toasts();console.log('  toast: '+tq);
ok(/Guess confirmed for 2 groups/.test(tq)&&/1 only partly guessed/.test(tq)&&/1 guessed as two interfaces/.test(tq),'toast: confirmed, partly guessed, two interfaces');
ok(await p.evaluate(()=>[...trDecSel].join())==='dia:4|600|0','the Gy group is left as it is and stays ticked');
ok(await p.evaluate(()=>{const r=TR.rows.find(r=>r.canon==='n3');return r&&r.pk===16&&r.conf.manual===16;}),'N3 now counts the whole group (16 packets) as assigned');
ok(await p.evaluate(()=>['gy4g','gy3g'].every(c=>{const r=TR.rows.find(r=>r.canon===c);return r&&r.pk===7&&r.conf.likely===7;})),'Gy stays likely on both Gy 4G and Gy 3G');
ok(await p.evaluate(()=>document.querySelector('select[data-tg="gtpu|300|0"]').value==='n3'&&/assigned/i.test(document.querySelector('select[data-tg="gtpu|300|0"]').closest('td').textContent)),'GTP-U row: N3, assigned');
/* the saved results keep the automatic result apart from your choice */
await p.evaluate(()=>{TR.manual['ike||0']='none';trResolve();apply();trRender();});
let dq=await p.evaluate(()=>trResultsData(false).decisions);console.log('  decisions: '+dq.map(d=>d.group+' '+d.automatic+'→'+d.choice).join(', '));
ok(dq.find(d=>d.group==='ike||0').automatic==='swu'&&dq.find(d=>d.group==='ike||0').choice==='none','saved results: the automatic result stays SWu when your choice differs');
ok(dq.find(d=>d.group==='gtpu|300|0').automatic==='n3'&&dq.find(d=>d.group==='x2ap|700|0').automatic===null,'saved results: automatic N3 / none');
/* nothing left to confirm: no button, the action says why */
await p.click('[data-ta=decsel][data-v=all]');ok(!/Confirm each guess/.test(await bar()),'all ticked, nothing to confirm: no button');
await p.evaluate(()=>document.querySelectorAll('.toast').forEach(t=>t.remove()));
ok(await p.evaluate(()=>trDecGuess())===0&&/Nothing to confirm – 1 without a guess, 1 guessed as two interfaces \(choose one yourself\), 2 already assigned by you/.test(await toasts())&&await p.evaluate(()=>trDecSel.size===4),'nothing to confirm: the reasons, selection kept');
await p.selectOption('#trbulksel','auto');await p.click('[data-ta=decbulk]');ok(await p.evaluate(()=>Object.keys(TR.manual).length===0&&TR.groups.find(g=>g.gk==='gtpu|300|0').cur['']===4),'automatic again: the GTP-U group is partly guessed again');
ok(errs.length===0,'errors '+errs.join(' | '));console.log(fails?fails+' FAILED':'ALL PASSED');await b.close();process.exit(fails?1:0);})();
