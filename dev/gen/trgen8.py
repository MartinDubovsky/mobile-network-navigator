#!/usr/bin/env python3
import os as _os, struct
HERE = _os.path.dirname(_os.path.abspath(__file__))
"""Real-world cases for the Wireshark filters (documentation addresses only):
   j-edge.pcapng   – ICMP errors that carry GTP-U headers (from a router and from the peer), a UE packet inside GTP-U whose
                     inner address is another element, the same address pair on two VLANs, O&M traffic of an element,
                     two SCTP associations on one address pair, SCTP set-up on a port the analysis does not know,
                     IKEv2 with UDP-encapsulated and native ESP, two Diameter applications on one TCP connection (a DRA)
   k-headers.pcap  – headers only: every packet cut to 48 bytes, as a probe recording headers would store it"""
src = open(_os.path.join(HERE, 'trgen.py')).read().split('# ===================== capture A')[0]
ns = {'__file__': _os.path.join(HERE, 'trgen.py')}; exec(src, ns); globals().update({k: v for k, v in ns.items() if not k.startswith('__')})
OUT = _os.path.join(HERE, '..', 'trcap')

def icmp4(ty, code, emb): return struct.pack('!BBHI', ty, code, 0, 0 if ty != 3 or code != 4 else 1400) + emb
def sch(ty, body=b'', fl=0):   # an SCTP control chunk
    c = struct.pack('!BBH', ty, fl, 4 + len(body)) + body
    return c + b'\0' * ((-len(c)) % 4)
def esp(spi, seq, n=80): return struct.pack('!II', spi, seq) + b'\x5a' * n
def ike_hdr(ex, resp, init, natt=False, n=60):
    h = struct.pack('!QQBBBBII', 0x1122334455667788, 0 if ex == 34 and not resp else 0x99aabbccddeeff00, 33, 0x20, ex,
                    (0x20 if resp else 0) | (0x08 if init else 0), 0, 28 + n) + b'\0' * n
    return (b'\0\0\0\0' + h) if natt else h

A = PcapNG(); A.idb('probe0')
T = [1700004000.0]
def put(frame):
    T[0] += 0.001; A.pkt(0, T[0], frame)

GNB1, GNB2, UPF, RTR = '192.0.2.30', '192.0.2.31', '198.51.100.30', '192.0.2.254'
UE, SRV = '203.0.113.5', '198.51.100.200'
# 1 · N3 (PDU Session Container) gNB1 ↔ UPF, VLAN 300 – 20 G-PDUs
for i in range(10):
    put(eth(v4(GNB1, UPF, 17, udp(2152, 2152, gtpu(0x100, inner4(UE, SRV), ext85=True))), vlans=[300]))
    put(eth(v4(UPF, GNB1, 17, udp(2152, 2152, gtpu(0x200, inner4(SRV, UE), ext85=True))), vlans=[300]))
emb = v4(GNB1, UPF, 17, udp(2152, 2152, gtpu(0x100, inner4(UE, SRV), ext85=True)))[:20 + 8 + 16]
# 1a · a router reports “fragmentation needed” to gNB1 about a GTP-U packet to the UPF (its inner header names gNB1 and the UPF)
for i in range(3): put(eth(v4(RTR, GNB1, 1, icmp4(3, 4, emb)), vlans=[300]))
# 1b · the UPF itself answers a GTP-U packet with “port unreachable”
for i in range(2): put(eth(v4(UPF, GNB1, 1, icmp4(3, 3, emb)), vlans=[300]))
# 1c · gNB2 ↔ UPF tunnel whose UE packet goes to gNB1’s address (inner address = another element)
for i in range(4): put(eth(v4(GNB2, UPF, 17, udp(2152, 2152, gtpu(0x300, inner4('203.0.113.6', GNB1), ext85=True))), vlans=[300]))
# 2 · the same pair gNB1 ↔ UPF on VLAN 301 without any hint – an undecided group, not N3
for i in range(6): put(eth(v4(GNB1, UPF, 17, udp(2152, 2152, gtpu(0x400, inner4(UE, SRV)))), vlans=[301]))
# 3 · O&M of gNB1: SSH, NTP and ping with the O&M server
OAM = '192.0.2.250'
for i in range(4):
    put(eth(v4(OAM, GNB1, 6, tcp(50000, 22, 1 + i, 1, 0x18, b's' * 40)), vlans=[300]))
    put(eth(v4(GNB1, OAM, 6, tcp(22, 50000, 1, 2 + i, 0x18, b'S' * 40)), vlans=[300]))
put(eth(v4(GNB1, OAM, 17, udp(123, 123, b'\x23' + b'\0' * 47)), vlans=[300]))
put(eth(v4(OAM, GNB1, 1, struct.pack('!BBHHH', 8, 0, 0, 1, 1) + b'p' * 32), vlans=[300]))
put(eth(v4(GNB1, OAM, 1, struct.pack('!BBHHH', 0, 0, 0, 1, 1) + b'p' * 32), vlans=[300]))
# 4 · MME ↔ MSC/VLR: an SGsAP association (29118) and an M3UA association (2905) on the same address pair
MME, MSC = '192.0.2.20', '192.0.2.21'
for i in range(4):
    put(eth(v4(MME, MSC, 132, sctp(40001, 29118, [sdata(0, b'\x01\x02' + b'\0' * 14, tsn=i + 1)]))))
    put(eth(v4(MSC, MME, 132, sctp(29118, 40001, [sack()]))))
for i in range(5):
    put(eth(v4(MME, MSC, 132, sctp(2905, 2905, [sdata(3, b'\x01\x00\x01\x01' + b'\0' * 12, tsn=i + 1)]))))
    put(eth(v4(MSC, MME, 132, sctp(2905, 2905, [sack()]))))
# 5 · gNB3 ↔ AMF: NGAP on port 39412 (not a known port) – the set-up (INIT … COOKIE ACK) comes before the first DATA chunk
GNB3, AMF = '192.0.2.32', '198.51.100.40'
put(eth(v4(GNB3, AMF, 132, sctp(41000, 39412, [sch(1, struct.pack('!IIHHI', 1, 65535, 2, 2, 1))]))))
put(eth(v4(AMF, GNB3, 132, sctp(39412, 41000, [sch(2, struct.pack('!IIHHI', 2, 65535, 2, 2, 1) + struct.pack('!HH', 7, 8) + b'cook')]))))
put(eth(v4(GNB3, AMF, 132, sctp(41000, 39412, [sch(10, b'cook')]))))
put(eth(v4(AMF, GNB3, 132, sctp(39412, 41000, [sch(11)]))))
for i in range(4):
    put(eth(v4(GNB3, AMF, 132, sctp(41000, 39412, [sdata(60, b'\x00\x15\x00\x20' + b'\0' * 28, tsn=i + 1)]))))
    put(eth(v4(AMF, GNB3, 132, sctp(39412, 41000, [sack()]))))
# 6 · UE ↔ ePDG: IKEv2 on 500 and 4500, a NAT-T keepalive, ESP in UDP 4500 and native ESP
EPDG, UEW = '198.51.100.50', '203.0.113.9'
put(eth(v4(UEW, EPDG, 17, udp(500, 500, ike_hdr(34, False, True)))))
put(eth(v4(EPDG, UEW, 17, udp(500, 500, ike_hdr(34, True, False)))))
put(eth(v4(UEW, EPDG, 17, udp(4500, 4500, ike_hdr(35, False, True, natt=True)))))
put(eth(v4(EPDG, UEW, 17, udp(4500, 4500, ike_hdr(35, True, False, natt=True)))))
put(eth(v4(UEW, EPDG, 17, udp(4500, 4500, b'\xff'))))
for i in range(5):
    put(eth(v4(UEW, EPDG, 17, udp(4500, 4500, esp(0x1001, i + 1)))))
    put(eth(v4(EPDG, UEW, 17, udp(4500, 4500, esp(0x2002, i + 1)))))
for i in range(3):
    put(eth(v4(UEW, EPDG, 50, esp(0x3003, i + 1))))
    put(eth(v4(EPDG, UEW, 50, esp(0x4004, i + 1))))
# 7 · P-GW ↔ DRA: Gx and Gy on one TCP connection (CER/CEA, CCRs and CCAs of both, DWR/DWA, bare ACKs)
PGW, DRA = '192.0.2.60', '192.0.2.61'
cs, ss = 1000, 5000
def c2s(p, fl=0x18):
    global cs; put(eth(v4(PGW, DRA, 6, tcp(40100, 3868, cs, ss, fl, p)), vlans=[600])); cs += len(p) + (1 if fl & 2 else 0)
def s2c(p, fl=0x18):
    global ss; put(eth(v4(DRA, PGW, 6, tcp(3868, 40100, ss, cs, fl, p)), vlans=[600])); ss += len(p) + (1 if fl & 2 else 0)
c2s(b'', 0x02); s2c(b'', 0x12); c2s(b'', 0x10)
c2s(dia(257, 0, True, [avp(264, 'pgw01.example.org'), avp(258, 16777238), avp(258, 4)]))
s2c(dia(257, 0, False, [avp(268, 2001), avp(264, 'dra01.example.org')]))
for i in range(3):
    c2s(dia(272, 16777238, True, [avp(264, 'pgw01.example.org'), avp(258, 16777238), avp(416, 1), avp(1027, 5, 10415, 0xc0)], hbh=10 + i)); s2c(b'', 0x10)
    s2c(dia(272, 16777238, False, [avp(263, 'pgw01;1;%d' % i), avp(264, 'dra01.example.org'), avp(296, 'example.org'), avp(268, 2001)], hbh=10 + i)); c2s(b'', 0x10)
    c2s(dia(272, 4, True, [avp(264, 'pgw01.example.org'), avp(258, 4), avp(416, 1), avp(461, '32251@3gpp.org')], hbh=20 + i)); s2c(b'', 0x10)
    s2c(dia(272, 4, False, [avp(263, 'pgw01;2;%d' % i), avp(264, 'dra01.example.org'), avp(296, 'example.org'), avp(268, 2001)], hbh=20 + i)); c2s(b'', 0x10)
    if i == 1:   # a Gy answer and a Gx request in one segment: the frame shows both applications
        s2c(b'', 0x10)
c2s(dia(272, 16777238, True, [avp(264, 'pgw01.example.org'), avp(258, 16777238), avp(416, 3)], hbh=30) + dia(272, 4, True, [avp(264, 'pgw01.example.org'), avp(258, 4), avp(416, 3), avp(461, '32251@3gpp.org')], hbh=31))
s2c(dia(272, 16777238, False, [avp(263, 'pgw01;1;9'), avp(264, 'dra01.example.org'), avp(296, 'example.org'), avp(268, 2001)], hbh=30)); c2s(b'', 0x10)
c2s(dia(280, 0, True, [avp(264, 'pgw01.example.org'), avp(296, 'example.org')])); s2c(dia(280, 0, False, [avp(264, 'dra01.example.org'), avp(296, 'example.org'), avp(268, 2001)]))
open(f'{OUT}/j-edge.pcapng', 'wb').write(A.b)

# ===================== headers only: 48 bytes per packet =====================
class Snap(Pcap):
    def __init__(s, n): super().__init__(); s.n = n; s.b[16:20] = struct.pack('<I', n)
    def pkt(s, ts, data):
        sec = int(ts); frac = int((ts - sec) * 1e6); cut = data[:s.n]
        s.b += struct.pack('<IIII', sec, frac, len(cut), len(data)) + cut
K = Snap(48); t = 1700005000.0
ENB, SGW, SGWC, MMEC, SMF, UPF2 = '192.0.2.70', '198.51.100.70', '198.51.100.71', '192.0.2.72', '192.0.2.73', '198.51.100.73'
def k(frame):
    global t; t += 0.001; K.pkt(t, frame)
for i in range(8):   # S1-U-like GTP-U without VLAN: 6 bytes of the GTP header are stored
    k(eth(v4(ENB, SGW, 17, udp(2152, 2152, gtpu(0x500, inner4('203.0.113.20', SRV, 400))))))
    k(eth(v4(SGW, ENB, 17, udp(2152, 2152, gtpu(0x600, inner4(SRV, '203.0.113.20', 900))))))
for i in range(4):   # GTP-U with a VLAN tag: only 2 bytes of the GTP header are left
    k(eth(v4(ENB, SGW, 17, udp(2152, 2152, gtpu(0x700, inner4('203.0.113.21', SRV, 400)))), vlans=[10]))
for i in range(3):   # GTPv2-C and PFCP, cut inside their headers
    k(eth(v4(MMEC, SGWC, 17, udp(2123, 2123, gtpv2(32, [fteid(10, 1, a4=MMEC)] * 4, teid=0, seq=i)))))
    k(eth(v4(SMF, UPF2, 17, udp(8805, 8805, pfcp(50, [pie(60, b'\0' * 40)], seid=7, seq=i)))))
k(eth(v4(ENB, SGW, 1, icmp4(3, 4, v4(ENB, SGW, 17, udp(2152, 2152, gtpu(0x500, b'')))[:28]))))
open(f'{OUT}/k-headers.pcap', 'wb').write(K.b)
print('ok', len(A.b), len(K.b))
