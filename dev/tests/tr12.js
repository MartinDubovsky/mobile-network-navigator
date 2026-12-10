const E=require('../env');
const { chromium } = require('playwright');
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++;};
/* Detection that the Wireshark filters rely on (trgen8.py): headers-only packets counted by port, SCTP set-up with its association,
   Diameter frames split as Wireshark shows them, ICMP noted per pair, elements without their O&M traffic. tr10 checks the filters themselves with tshark. */
const load=async(p,f)=>{const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>trPick())]);await fc.setFiles(f);await p.waitForFunction(()=>!trJob&&TR,null,{timeout:30000});await p.waitForTimeout(200);};
const flows=p=>p.evaluate(()=>TR.flows.map(f=>`${f.cls}${f.app!=null?':'+f.app:''}|${f.A}|${f.B}|${f.vlan}=${f.pk}`).sort());
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1600,height:950}});const errs=[];p.on('pageerror',e=>errs.push(String(e)));
await p.goto(E.APP);await p.waitForTimeout(200);await p.click('#trbtn');
/* headers only: 48 bytes per packet */
await load(p,E.CAP+'/k-headers.pcap');let F=await flows(p);console.log('  '+F.join(' · '));
ok(F.includes('gtpu|192.0.2.70|198.51.100.70|=16')&&F.includes('gtpu|192.0.2.70|198.51.100.70|10=4'),'GTP-U cut to 6 and to 2 header bytes: counted by port (16 + 4 on VLAN 10)');
ok(F.includes('gtpc2|192.0.2.72|198.51.100.71|=3')&&F.includes('pfcp|192.0.2.73|198.51.100.73|=3'),'GTPv2-C by its version byte, PFCP by its port (3 + 3)');
ok(await p.evaluate(()=>TR.plain.reduce((a,g)=>a+g.pk,0))===1,'only the ICMP packet is plain IP');
ok(await p.evaluate(()=>TR.flows.find(f=>f.cls==='gtpu').x.cut===16),'cut packets are marked as counted, not decoded');
/* the edge cases */
await load(p,E.CAP+'/j-edge.pcapng');F=await flows(p);console.log('  '+F.join(' · '));
ok(F.includes('ngap|192.0.2.32|198.51.100.40|=12')&&!F.some(x=>/^sctp\|192\.0\.2\.32\|/.test(x)),'NGAP on port 39412: the 4 set-up packets join the association (12), no “SCTP (other)” left');
ok(F.includes('sgsap|192.0.2.20|192.0.2.21|=8')&&F.includes('m3ua|192.0.2.20|192.0.2.21|=10'),'two associations on one pair stay apart: SGsAP 8, M3UA 10');
ok(await p.evaluate(()=>[...TR.flows.find(f=>f.cls==='sgsap').x.ap].join()==='29118|40001'),'SGsAP flow knows its association ports');
ok(F.includes('ike|198.51.100.50|203.0.113.9|=5')&&F.includes('esp|198.51.100.50|203.0.113.9|=16'),'IKE 5 (500, 4500 with marker, keepalive); ESP 16 (in UDP 4500 and native)');
const dia=await p.evaluate(()=>TR.flows.filter(f=>f.cls==='dia').map(f=>f.app+':'+f.pk+(f.x.main?':main':'')+(f.x.mix?':mix'+f.x.mix:'')).sort());console.log('  Diameter: '+dia.join(' '));
ok(dia.join()==='16777238:28:main,4:7','DRA connection: Gx (main) 28 frames – handshake, ACKs, base messages, its own messages; Gy 7 – the frames its messages complete in, also the one with both');
ok(await p.evaluate(()=>!TR.flows.some(f=>f.cls==='dia'&&f.app===0)),'the base messages joined the main application');
ok(await p.evaluate(()=>TR.icmp.size===3),'ICMP noted for 3 pairs (router–gNB, UPF–gNB, O&M–gNB)');
const el=await p.evaluate(()=>TR.ends.get('192.0.2.30').pk);ok(el===26,'gNB1 counts its GTP-U only (20 on VLAN 300 + 6 on VLAN 301), not SSH / NTP / ping: '+el);
const w=await p.evaluate(()=>{const x=trWsFor('el:192.0.2.30');return x.f+' | '+x.n;});ok(/^\(udp\.port#1==2152 && \(ip\.addr#1==192\.0\.2\.30 && ip\.addr#1==198\.51\.100\.30\)\) && !\(ip\.proto#1==1\) \| 26$/.test(w),'its filter: the GTP-U pair without ICMP, 26 packets: '+w);
/* the message after copying names the expected count */
await p.evaluate(()=>trWsCopy('if:sgs'));await p.waitForTimeout(150);
ok(await p.evaluate(()=>/Wireshark 4 should show 8 packets/.test([...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|'))),'message: “Wireshark 4 should show 8 packets”');
ok(errs.length===0,'errors '+errs.join(' | '));console.log(fails?fails+' FAILED':'ALL PASSED');await b.close();process.exit(fails?1:0);})();
