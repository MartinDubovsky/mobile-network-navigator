/* Network diagram export (draw.io / Mermaid): address summarising, the model as the map shows it, files, dialog. Documentation addresses only. */
const E=require('../env');
const { chromium } = require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1600,height:1000},acceptDownloads:true});const p=await ctx.newPage();
const ok=(c,m)=>console.log((c?'PASS ':'FAIL ')+m);
await p.goto(E.APP);await p.waitForTimeout(300);

/* --- summarising --- */
const S=await p.evaluate(()=>{const r5=[];for(let i=5;i<=253;i++)r5.push('192.0.2.'+i);
 const big=[];for(const n of ['192.0.2.','198.51.100.','203.0.113.'])for(let i=1;i<200;i+=3)big.push(n+i);
 const f=(ips,max)=>dgSum(ips,max).t.join(' ; ');
 return {r5:f(r5,3),r5x:f(r5,0),two:f(['192.0.2.11','192.0.2.12'],3),four1:f(['192.0.2.10','192.0.2.11','192.0.2.12','192.0.2.13'],1),
  floor:f(['192.0.2.1','192.0.2.9','198.51.100.7','203.0.113.4','203.0.113.200'],2),nets:f(['192.0.2.0/28','192.0.2.5','192.0.2.16/28'],3),
  v6:f(['2001:db8:100::/48','2001:db8:200::/48','2001:db8::1'],1),v6h:f(['2001:db8::1','2001:db8::2','2001:db8::7'],1),
  pfx:f(['192.0.2.11/24','192.0.2.12/24'],3),other:f(['mme.example.net','192.0.2.1'],3),big:f(big,4),sumflag:dgSum(r5,3).sum,exflag:dgSum(r5,0).sum};});
ok(S.r5==='192.0.2.0/24 (249 addresses)','range .5–.253 summarised as its /24 with the count: '+S.r5);
ok(S.r5x==='192.0.2.5–253'&&S.sumflag&&!S.exflag,'exact mode keeps the range: '+S.r5x);
ok(S.two==='192.0.2.11–12','two addresses stay a range (do not fill half of their /28): '+S.two);
ok(S.four1==='192.0.2.8/29 (4 addresses)','one item allowed: covering prefix with count: '+S.four1);
ok(S.floor==='192.0.2.0/28 (2 addresses) ; 198.51.100.7 ; 203.0.113.0/24 (2 addresses)','never merged across /8 (more than max kept): '+S.floor);
ok(S.nets==='192.0.2.0/27','subnets and an address inside merge exactly: '+S.nets);
ok(S.v6==='2001:db8::/38 (partly used)'&&S.v6h==='2001:db8::/125 (3 addresses)','IPv6 prefixes and counts: '+S.v6+' | '+S.v6h);
ok(S.pfx==='192.0.2.11–12','addresses written with their prefix length count as addresses: '+S.pfx);
ok(S.other==='192.0.2.1 ; mme.example.net','names kept as written: '+S.other);
ok(S.big==='192.0.2.0/24 (67 addresses) ; 198.51.100.0/24 (67 addresses) ; 203.0.113.0/24 (67 addresses)','scattered addresses → one prefix per /24: '+S.big);

/* --- menu without data --- */
await p.click('#ndbtn');ok(await p.$eval('#ndmenu button[data-ndm="diagram"]',x=>x.disabled),'Export network diagram… disabled without data');await p.click('#ndbtn');

/* --- template data, default view --- */
await p.evaluate(async()=>{await ndLoadText(ND_TEMPLATE_CSV,'t.csv');});
const D=await p.evaluate(()=>{const r=dgBuild('drawio',{max:3,vlan:true,all:false});const d=new DOMParser().parseFromString(r.text,'application/xml');
 const lab=id=>{const o=d.querySelector(`object[id="el-${id}"]`);return o?o.getAttribute('label'):'';};
 const geo=c=>{const g=c.querySelector('mxGeometry');let x=+g.getAttribute('x'),y=+g.getAttribute('y');const par=c.getAttribute('parent');const z=d.querySelector(`mxCell[id="${par}"] > mxGeometry`);if(z){x+=+z.getAttribute('x');y+=+z.getAttribute('y');}return {x,y,x2:x+ +g.getAttribute('width'),y2:y+ +g.getAttribute('height')};};
 const cards=[...d.querySelectorAll('object[id^="el-"]')].map(o=>({id:o.id,...geo(o.querySelector('mxCell'))}));const ov=[];
 cards.forEach((a,i)=>cards.forEach((c,j)=>{if(j>i&&a.x<c.x2&&c.x<a.x2&&a.y<c.y2&&c.y<a.y2)ov.push(a.id+'/'+c.id);}));
 const edges=[...d.querySelectorAll('mxCell[edge="1"]')];const ids=new Set([...d.querySelectorAll('[id]')].map(x=>x.id));
 return {err:d.getElementsByTagName('parsererror').length,root:d.documentElement.nodeName,cards:cards.map(c=>c.id),ov,mme:lab('mme'),enb:lab('enb'),
  s1:edges.filter(e=>e.getAttribute('source')==='el-enb'&&e.getAttribute('target')==='el-mme').map(e=>e.getAttribute('value')),
  bus:edges.filter(e=>e.getAttribute('target')==='bus').length,dangling:edges.filter(e=>!ids.has(e.getAttribute('source'))||!ids.has(e.getAttribute('target'))).length,
  zones:[...d.querySelectorAll('mxCell[id^="zone"]')].map(z=>z.getAttribute('value')),legend:d.querySelector('mxCell[id="legend"]').getAttribute('value'),
  dashed:edges.filter(e=>/dashed=1/.test(e.getAttribute('style'))).length,shown:r.M.shown,total:r.M.total};});
ok(D.err===0&&D.root==='mxfile','draw.io file is well-formed XML (mxfile)');
ok(['el-mme','el-enb','el-sgw','el-pgw','el-amf','el-upf','el-gnbcucp'].every(x=>D.cards.includes(x))&&!D.cards.includes('el-sgwc')&&!D.cards.includes('el-ausf'),'cards: elements with addresses in the classic / service-based view – '+D.cards.length);
ok(D.ov.length===0,'no two element boxes overlap '+D.ov.join(','));
ok(D.mme.includes('MME01')&&D.mme.includes('192.0.2.11–12')&&D.mme.includes('MME02')&&D.mme.includes('VLAN 101')&&D.mme.includes('O&amp;M'),'MME box: instances, range, VLAN, O&M');
ok(D.s1.length===1&&D.s1[0].includes('S1-MME')&&D.s1[0].includes('192.0.2.0/28'),'S1-MME edge eNodeB → MME with the interface subnet');
ok(D.bus===3&&D.dangling===0,'SBI bus with the stubs of AMF, SMF and NRF, no dangling edge: '+D.bus);
ok(D.zones.some(z=>z.startsWith('EPC'))&&D.zones.some(z=>z.startsWith('5GC')),'zones as containers');
ok(D.legend.includes('36 of 36 addresses shown')&&D.legend.includes('summarised, at most 3')&&D.shown===36&&D.total===36,'legend: counts and summarising rule');
ok(D.dashed===0,'interfaces without addresses left out by default');
const all=await p.evaluate(()=>{const r=dgBuild('drawio',{max:3,vlan:false,all:true});return {n:r.M.edges.length,d:(r.text.match(/dashed=1/g)||[]).length};});
ok(all.d>0&&all.n>14,'interfaces without addresses on request, dashed: '+JSON.stringify(all));

/* --- CUPS + reference points; generation filter --- */
const C=await p.evaluate(()=>{state.cups=true;state.rp=true;apply();const r=dgBuild('drawio',{max:3,vlan:false,all:false});const c=r.M.cards;
 const res={ids:[...c.keys()],sgwc:c.get('sgwc')&&c.get('sgwc').sub,sgwcRows:c.get('sgwc')&&c.get('sgwc').rows.filter(x=>x.h==null).map(x=>x.k+':'+x.a.join(',')).join(' '),bus:r.M.busOn,n11:r.M.edges.some(e=>e.L.id==='n11'),legend:r.text.includes('EPC with CUPS')};
 state.cups=false;state.rp=false;state.gens=new Set(['sa']);apply();const s=dgBuild('drawio',{max:3,vlan:false,all:false});res.sa=[...s.M.cards.keys()];res.miss=[...s.M.miss].map(x=>x.join(':')).join(',');res.saShown=s.M.shown;
 state.gens=new Set();apply();return res;});
ok(C.ids.includes('sgwc')&&C.ids.includes('sgwu')&&!C.ids.includes('sgw')&&/from SGW data/.test(C.sgwc)&&C.sgwcRows.includes('198.51.100.5'),'CUPS view: SGW-C / SGW-U boxes from SGW data – '+C.sgwcRows);
ok(!C.bus&&C.n11&&C.legend,'reference-point view: no bus, N11 from the SBI addresses');
ok(!C.sa.includes('mme')&&C.sa.includes('amf')&&/MME/.test(C.miss)&&C.saShown<36,'5G SA filter: MME left out and named in the legend – '+C.miss);

/* --- Mermaid --- */
const M=await p.evaluate(()=>dgBuild('mermaid',{max:3,vlan:false,all:false}).text);
fs.writeFileSync(E.OUT+'/dg1.mmd',M);
ok(M.startsWith('---\ntitle: "Example network – network diagram"')&&/\nflowchart LR\n/.test(M),'Mermaid: title and flowchart');
ok(/el_enb ---\|"S1-MME<br\/>192\.0\.2\.0\/28"\| el_mme/.test(M)&&/el_mme\["<b>MME<\/b>/.test(M)&&/subgraph zone5\["EPC/.test(M)&&/sbi_bus\[\[/.test(M),'Mermaid: nodes, labelled edges, zones, bus');
ok((M.match(/linkStyle \d+/g)||[]).length===(M.match(/ (---|-\.-)\|/g)||[]).length,'Mermaid: one linkStyle per edge');

/* --- escaping: names with quotes, brackets, &, # --- */
const X=await p.evaluate(async()=>{ND=null;await ndLoadText(['# network: Lab "A" <B> & #1','element,instance,site,interface,ip,port,vlan,note','mme,"MME ""x"" <1> & #2",Site-<A>,s1mme,192.0.2.11,,7,','sgw,SGW;1,Site-A,s11,198.51.100.5,,,','mme,"MME ""x"" <1> & #2",Site-<A>,s11,192.0.2.21,,,'].join('\n'),'x.csv');ndCloseModal();
 const t=dgBuild('drawio',{max:3,vlan:true,all:true}).text,d=new DOMParser().parseFromString(t,'application/xml'),m=dgBuild('mermaid',{max:3,vlan:true,all:true}).text;
 const box=document.createElement('div');box.innerHTML=d.querySelector('object[id="el-mme"]').getAttribute('label');
 return {err:d.getElementsByTagName('parsererror').length,txt:box.textContent,name:d.querySelector('diagram').getAttribute('name'),m:m.split('\n').find(l=>l.includes('el_mme['))||'',title:m.split('\n')[1]};});
ok(X.err===0&&X.txt.includes('MME "x" <1> & #2')&&X.txt.includes('Site-<A>')&&X.name==='Lab "A" <B> & #1','draw.io: names escaped and shown as written');
ok(X.m.includes('#quot;x#quot; #60;1#62; #38; #35;2')&&!/[^\\]"[^\]]/.test(X.m.slice(X.m.indexOf('["')+2,X.m.lastIndexOf('"]'))),'Mermaid: entity codes inside labels');
ok(X.title==='title: "Lab \\"A\\" ＜B＞ ＆ #1 – network diagram"','Mermaid title: full-width & < >');

/* --- 2000 eNodeBs: combined and summarised, quickly --- */
const G=await p.evaluate(async()=>{const L=['# network: Big lab','element,instance,site,interface,ip,port,vlan,note'];
 for(let i=0;i<2000;i++){const s=i<1200?'Site-A':'Site-B';L.push(`enb,ENB${String(i).padStart(4,'0')},${s},s1mme,${i<250?'198.51.100.'+(i+1):i<500?'203.0.113.'+(i-249):'2001:db8:e::'+i.toString(16)},,,`);if(i<249)L.push(`enb,ENB${String(i).padStart(4,'0')},${s},s1u,192.0.2.${i+5},,,`);}
 L.push('mme,MME01,Site-A,s1mme,192.0.2.1,,,');ND=null;await ndLoadText(L.join('\n'),'big.csv');ndCloseModal();
 const t0=performance.now();const r=dgBuild('drawio',{max:3,vlan:false,all:false});const ms=performance.now()-t0;const c=r.M.cards.get('enb');
 const d=new DOMParser().parseFromString(r.text,'application/xml');
 return {ms,rows:c.rows.map(x=>x.h!=null?x.h+' | '+x.s:x.k+': '+x.a.join(' ; ')),tip:(d.querySelector('object[id="el-enb"]').getAttribute('tooltip')||'').length};});
ok(G.rows[0]==='2000 instances | Site-A 1200 · Site-B 800'&&G.rows[1]==='S1-MME: 198.51.100.0/24 (250 addresses) ; 203.0.113.0/24 (250 addresses) ; 2001:db8:e::/117 (1500 addresses)'&&G.rows[2]==='S1-U: 192.0.2.0/24 (249 addresses)','2000 eNodeBs combined: '+G.rows.join(' / '));
ok(G.tip>40&&G.ms<3000,`exact addresses in the tooltip (${G.tip} chars); built in ${Math.round(G.ms)} ms`);

/* --- dialog, downloads, site filter --- */
await p.evaluate(async()=>{ND=null;await ndLoadText(ND_TEMPLATE_CSV,'t.csv');ndCloseModal();});
await p.click('#ndbtn');await p.click('#ndmenu button[data-ndm="diagram"]');await p.waitForTimeout(150);
const dt=await p.textContent('#modal');ok(/Export network diagram/.test(dt)&&/draw\.io/.test(dt)&&/Mermaid/.test(dt)&&/192\.0\.2\.0\/24 \(249 addresses\)/.test(dt),'dialog: formats and the summarising rule');
await p.screenshot({path:E.OUT+'/dg1-dialog.png'});
let [dl]=await Promise.all([p.waitForEvent('download'),p.click('#modal .mbtns button.primary')]);
ok(dl.suggestedFilename()==='example-network-diagram.netdata.drawio','draw.io download name (git-ignored *.netdata.*): '+dl.suggestedFilename());
ok(fs.readFileSync(await dl.path(),'utf8').startsWith('<mxfile'),'draw.io download content');
await p.evaluate(()=>{NDF={sel:new Set(['Site-B']),noSite:true};ndSiteApply();});
await p.click('#ndbtn');await p.click('#ndmenu button[data-ndm="diagram"]');await p.waitForTimeout(150);
await p.check('#modal input[name=dgfmt][value=mermaid]');await p.selectOption('#dgmax','0');
[dl]=await Promise.all([p.waitForEvent('download'),p.click('#modal .mbtns button.primary')]);
const mm=fs.readFileSync(await dl.path(),'utf8');
ok(dl.suggestedFilename()==='example-network-site-b-diagram.netdata.mmd','Mermaid download with the site in its name: '+dl.suggestedFilename());
ok(mm.includes('MME02')&&!mm.includes('MME01')&&mm.includes('sites: Site-B')&&mm.includes('Addresses: all, exact'),'site filter and exact mode in the Mermaid file');
await p.waitForTimeout(200);const toast=await p.evaluate(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).pop());
ok(/Network diagram saved – \d+ elements, \d+ interfaces, \d+ of \d+ addresses/.test(toast),'toast: '+toast);
await b.close();})();
