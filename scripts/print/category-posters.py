import json, sys, html
d = json.load(open(sys.argv[1])); out = sys.argv[2]; qr = sys.argv[3]
T = d['t'][0]
E = html.escape
def who(e):
    if not e: return None
    if e.get('team'): return (e['team']['name'], e['team'].get('club') or '')
    c = e['competitor']; return (f"{c['last_name']} {c['first_name']}", c.get('club') or '')
ORD = {1: '1st', 2: '2nd', 3: '3rd'}
pages = []
for cat in d['cats']:
    if cat['status'] in ('cancelled', 'registration'): continue
    cid = cat['id']; direct = cat['pool_size'] == 1
    pools = sorted([p for p in d['pools'] if p['category_id'] == cid], key=lambda p: p['number'])
    ms = [m for m in d['matches'] if m['category_id'] == cid]
    pool_sh = {}
    for m in ms:
        if m['phase'] == 'pool' and m['pool_id']: pool_sh.setdefault(m['pool_id'], set()).add(m['shiaijo'])
    ko = {m['ko_no']: m for m in ms if m['phase'] != 'pool' and m['ko_no']}
    # --- pools
    pool_html = ''
    if not direct and pools:
        cards = []
        for p in pools:
            rows = ''.join(
                f"<tr><td class=n>{i+1}</td><td class=nm>{E(who(pe['entry'])[0])}</td><td class=cl>{E(who(pe['entry'])[1])}</td><td></td><td></td><td></td><td></td><td></td></tr>"
                for i, pe in enumerate(sorted(p['pool_entries'], key=lambda x: x['position'])))
            sh = ', '.join(str(s) for s in sorted(pool_sh.get(p['id'], [])))
            cards.append(f"<div class=pool><div class=ph><b>Pool {p['number']}</b><span>Shiaijo {sh}</span></div>"
                         f"<table><tr><th></th><th>Name</th><th>Club</th><th>W</th><th>L</th><th>D</th><th>Ip</th><th>Pl</th></tr>{rows}</table></div>")
        pool_html = f"<div class=pools style='grid-template-columns:repeat({3 if len(pools) > 4 else min(len(pools),2) if len(pools)<=2 else 2},1fr)'>{''.join(cards)}</div>"
    # --- bracket
    svg = ''
    if ko:
        final_no = max(n for n, m in ko.items() if not str(m['red_code']).startswith('L'))
        col = {}
        def colof(n):
            if n in col: return col[n]
            m = ko[n]; c = 1
            for code in (m['red_code'], m['white_code']):
                if code.startswith('W'): c = max(c, colof(int(code[1:])) + 1)
            col[n] = c; return c
        colof(final_no)
        nleaves = sum((m['red_code'][0] != 'W') + (m['white_code'][0] != 'W') for m in ko.values() if not m['red_code'].startswith('L'))
        LW0 = 300 if direct else 230; W0 = LW0 + max(col.values()) * 150 + 10
        alone = direct or len(pools) > 6
        RH = max(36, min(64 if alone else 56, (1.2 if alone else 0.62) * W0 / (nleaves + 1)))
        _, LW, CW = 36, (300 if direct else 230), 150
        X = lambda c: LW + (c - 1) * CW
        leaves = []; lines = []; texts = []; ys = {}
        def place(n):
            m = ko[n]; c = col[n]; yy = []
            for side, code in (('red', m['red_code']), ('white', m['white_code'])):
                if code.startswith('W'):
                    k = int(code[1:]); y = place(k)
                    lines.append((X(col[k]), y, X(c), y))
                else:
                    y = (len(leaves) + 1) * RH; leaves.append(code)
                    lines.append((0, y, X(c), y))
                    w = who(m[side]) if direct or m[side] else None
                    if w:
                        texts.append(f"<text x='4' y='{y-6}' class='nm'>{E(w[0])}<tspan class='cl'>  {E(w[1])}</tspan></text>")
                    else:
                        pno, pl = int(code[:2]), int(code[2:])
                        texts.append(f"<text x='4' y='{y-6}' class='slot'>{ORD.get(pl, str(pl)+'th')} of Pool {pno}</text>")
                yy.append(y)
            lines.append((X(c), yy[0], X(c), yy[1]))
            ym = (yy[0] + yy[1]) / 2; ys[n] = ym
            texts.append(f"<text x='{X(c)+5}' y='{ym+14}' class='lab'>{E(m['label'])} · Sh {m['shiaijo']}</text>")
            return ym
        yf = place(final_no)
        cf = col[final_no]
        lines.append((X(cf), yf, X(cf) + CW, yf))
        texts.append(f"<text x='{X(cf)+CW/2}' y='{yf-8}' class='win' text-anchor='middle'>Winner</text>")
        H = (len(leaves) + 1) * RH; W = X(cf) + CW + 10
        ln = ''.join(f"<line x1='{a}' y1='{b}' x2='{c2}' y2='{e}'/>" for a, b, c2, e in lines)
        svg = f"<svg viewBox='-2 0 {W} {H+6}' preserveAspectRatio='xMidYMin meet'><g class=ln>{ln}</g>{''.join(texts)}</svg>"
    info = 'Direct knockout' if direct else f"Pools of {cat['pool_size']} · {'top 2' if cat['advancing']==2 else 'winner'} to the knockout" if cat['advancing'] else 'Pools only'
    third = ' · 3rd place shared' if cat['third_place'] == 'shared' else ' · fight for 3rd'
    head = f"<header><div><div class=t>{E(T['name'])} 2026 · 5.12.2026</div><h1>{E(cat['name'])}</h1><div class=i>{info}{third if ko else ''}</div></div><div class=qr><img src='{qr}'><span>Live results</span></div></header>"
    foot = f"<footer>Draw as of {sys.argv[4]} — changes on the day are possible; the live page is always current · ShiaiFlow — taikai made simple</footer>"
    if not direct and len(pools) > 6 and svg:
        pages.append(f"<section class=page>{head}{pool_html}{foot}</section>")
        pages.append(f"<section class=page>{head}<div class=br>{svg}</div>{foot}</section>")
        continue
    pages.append(f"""<section class=page><header><div><div class=t>{E(T['name'])} 2026 · 5.12.2026</div><h1>{E(cat['name'])}</h1><div class=i>{info}{third if ko else ''}</div></div>
<div class=qr><img src='{qr}'><span>Live results</span></div></header>{pool_html}<div class=br>{svg}</div>
<footer>Draw as of {sys.argv[4]} — changes on the day are possible; the live page is always current · ShiaiFlow — taikai made simple</footer></section>""")
css = """@page{size:A4;margin:0}body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#1b1b2f}
.page{width:210mm;height:297mm;box-sizing:border-box;padding:10mm 10mm 8mm;display:flex;flex-direction:column;page-break-after:always;overflow:hidden}
header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1b1b2f;padding-bottom:3mm;margin-bottom:4mm}
.t{font-size:10pt;color:#666}h1{font-size:28pt;margin:1mm 0}.i{font-size:10pt;color:#444}
.qr{text-align:center;font-size:8pt;color:#666}.qr img{width:22mm;height:22mm;display:block}
.pools{display:grid;gap:3mm;margin-bottom:4mm}.pool{border:1px solid #999;border-radius:2mm;padding:1.5mm 2mm}
.ph{display:flex;justify-content:space-between;font-size:10pt;margin-bottom:1mm}.ph span{color:#666;font-size:8.5pt}
table{width:100%;border-collapse:collapse;font-size:8.5pt}th{font-weight:normal;color:#888;font-size:7pt;text-align:left}
td{border-top:1px solid #ddd;padding:1.2mm 1mm;height:4mm}td.n{color:#888;width:3mm}td.nm{font-weight:bold}td.cl{color:#666;font-size:7.5pt}
th:nth-child(n+4),td:nth-child(n+4){width:5.5mm;border-left:1px solid #ddd;text-align:center}
.br{flex:1;min-height:0}.br svg{width:100%;height:100%}
.ln line{stroke:#1b1b2f;stroke-width:1.3}
text.nm{font-size:14px;font-weight:bold}text .cl{font-weight:normal;fill:#666;font-size:11px}text.slot{font-size:12px;fill:#888}
text.lab{font-size:10px;fill:#888}text.win{font-size:12px;fill:#888}
footer{font-size:7.5pt;color:#999;text-align:center;margin-top:2mm}"""
open(out, 'w').write(f"<!DOCTYPE html><html><head><meta charset=utf-8><style>{css}</style></head><body>{''.join(pages)}</body></html>")
print(len(pages))
