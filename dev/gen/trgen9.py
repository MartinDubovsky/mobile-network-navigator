#!/usr/bin/env python3
import os as _os, struct
HERE = _os.path.dirname(_os.path.abspath(__file__))
"""Check and decide – confirming each group's own guess (documentation addresses only):
   l-guess.pcapng – a GTP-U group only partly guessed (one tunnel with a PDU Session Container ⇒ N3 likely, one without ⇒ no result),
                    Gy from a combined GGSN / P-GW (its Gx carries 3GPP-GPRS and 3GPP-EPS ⇒ the guess names Gy 4G and Gy 3G),
                    IKEv2 between a UE and an ePDG (⇒ SWu likely), X2AP between two eNodeBs (no guess: LTE X2 or EN-DC X2)"""
src = open(_os.path.join(HERE, 'trgen.py')).read().split('# ===================== capture A')[0]
ns = {'__file__': _os.path.join(HERE, 'trgen.py')}; exec(src, ns); globals().update({k: v for k, v in ns.items() if not k.startswith('__')})
OUT = _os.path.join(HERE, '..', 'trcap')

A = PcapNG(); A.idb('probe0')
T = [1700006000.0]
def put(frame):
    T[0] += 0.001; A.pkt(0, T[0], frame)

# 1 · VLAN 300, GTP-U: gNB1 ↔ UPF1 with a PDU Session Container (N3 likely, 12 packets), gNB2 ↔ UPF2 without one (no result, 4 packets)
GNB1, GNB2, UPF1, UPF2 = '192.0.2.80', '192.0.2.81', '198.51.100.80', '198.51.100.81'
UE, SRV = '203.0.113.80', '198.51.100.200'
for i in range(6):
    put(eth(v4(GNB1, UPF1, 17, udp(2152, 2152, gtpu(0x100, inner4(UE, SRV), ext85=True))), vlans=[300]))
    put(eth(v4(UPF1, GNB1, 17, udp(2152, 2152, gtpu(0x200, inner4(SRV, UE), ext85=True))), vlans=[300]))
for i in range(2):
    put(eth(v4(GNB2, UPF2, 17, udp(2152, 2152, gtpu(0x300, inner4(UE, SRV)))), vlans=[300]))
    put(eth(v4(UPF2, GNB2, 17, udp(2152, 2152, gtpu(0x400, inner4(SRV, UE)))), vlans=[300]))

# 2 · VLAN 600: a combined GGSN / P-GW – Gx with IP-CAN-Type 3GPP-GPRS (0) and 3GPP-EPS (5) (TS 29.212 §5.3.27), Gy with …32251@3gpp.org
PCEF, PCRF, OCS = '192.0.2.90', '198.51.100.90', '198.51.100.91'
def conv(cli, srv, msgs, cport):
    cs, ss = 1000, 5000
    def c2s(p, fl=0x18):
        nonlocal cs; put(eth(v4(cli, srv, 6, tcp(cport, 3868, cs, ss, fl, p)), vlans=[600])); cs += len(p) + (1 if fl & 2 else 0)
    def s2c(p, fl=0x18):
        nonlocal ss; put(eth(v4(srv, cli, 6, tcp(3868, cport, ss, cs, fl, p)), vlans=[600])); ss += len(p) + (1 if fl & 2 else 0)
    c2s(b'', 0x02); s2c(b'', 0x12); c2s(b'', 0x10)
    for q, a in msgs: c2s(q); s2c(a)
OH, PH, CH = 'gw01.example.org', 'pcrf01.example.org', 'ocs01.example.org'
def cca(app, sid, hbh, host): return dia(272, app, False, [avp(263, sid), avp(264, host), avp(296, 'example.org'), avp(268, 2001)], hbh=hbh)
conv(PCEF, PCRF, [(dia(272, 16777238, True, [avp(263, 'gw01;1;%d' % i), avp(264, OH), avp(258, 16777238), avp(416, 1), avp(1027, ipcan, 10415, 0xc0)], hbh=40 + i),
                   cca(16777238, 'gw01;1;%d' % i, 40 + i, PH)) for i, ipcan in enumerate([0, 5])], 40200)
conv(PCEF, OCS, [(dia(272, 4, True, [avp(263, 'gw01;2;%d' % i), avp(264, OH), avp(258, 4), avp(416, 1), avp(461, '32251@3gpp.org')], hbh=50 + i),
                  cca(4, 'gw01;2;%d' % i, 50 + i, CH)) for i in range(2)], 40201)

# 3 · no VLAN: IKEv2 IKE_SA_INIT between a UE and an ePDG on port 500 (SWu likely)
UEW, EPDG = '203.0.113.81', '198.51.100.92'
def ike(resp):
    return struct.pack('!QQBBBBII', 0x1122334455667788, 0x99aabbccddeeff00 if resp else 0, 33, 0x20, 34, 0x20 if resp else 0x08, 0, 88) + b'\0' * 60
for i in range(2):
    put(eth(v4(UEW, EPDG, 17, udp(500, 500, ike(False)))))
    put(eth(v4(EPDG, UEW, 17, udp(500, 500, ike(True)))))

# 4 · VLAN 700: X2AP (PPID 27) between two eNodeBs – no guess (LTE X2 or EN-DC X2)
ENB1, ENB2 = '192.0.2.95', '192.0.2.96'
for i in range(3):
    put(eth(v4(ENB1, ENB2, 132, sctp(36422, 36422, [sdata(27, b'\0\x06\0\x10' + b'\0' * 12, tsn=1 + i)])), vlans=[700]))
    put(eth(v4(ENB2, ENB1, 132, sctp(36422, 36422, [sack()])), vlans=[700]))

open(f'{OUT}/l-guess.pcapng', 'wb').write(A.b)
print('ok', len(A.b))
