#!/usr/bin/env python3
"""按空格块自身字体统计 gap 分布，并检查行内 gap 一致性。"""
import re
import collections
import statistics
import pymupdf as fitz

PDF = "/Users/kanata/Library/Containers/com.tencent.xinWeChat/Data/Library/Caches/com.tencent.xinWeChat/2.0b4.0.9/4f8b3e29532f7130d6c5925c9cbf6722/SaveTemp/0dcc93a987e65798d3f28d722a005513/Day I Fell Into a Fairytale_ The bestselling classic adventure, The - Ben Miller.pdf"

PAT_TM = re.compile(r'([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm')
PAT_TF = re.compile(r'/(\w+)\s+([\d.]+)\s+Tf')
PAT_TJ = re.compile(r'\[(.*?)\]\s*TJ', re.S)
PAT_HEX = re.compile(r'<([0-9A-Fa-f]+)>')
SPACE_GID = '0003'


def blocks_of(stream):
    out = []
    for m in re.finditer(r'BT(.*?)ET', stream, re.S):
        body = m.group(1)
        tm = PAT_TM.search(body)
        tf = PAT_TF.search(body)
        tj = PAT_TJ.search(body)
        if not tm or not tf or not tj:
            continue
        out.append({
            'x': float(tm.group(5)), 'y': float(tm.group(6)),
            'font': tf.group(1), 'size': float(tf.group(2)),
            'gids': PAT_HEX.findall(tj.group(1)),
            'span': m.span(), 'tm_span': tm.span(),
        })
    return out


def main():
    doc = fitz.open(PDF)
    gap_by_font = collections.defaultdict(list)
    inconsistent = 0
    rows_with_space = 0
    for pno in range(doc.page_count):
        for x in doc[pno].get_contents():
            bs = blocks_of(doc.xref_stream(x).decode('latin-1'))
            rows = collections.defaultdict(list)
            for b in bs:
                rows[round(b['y'], 2)].append(b)
            for y, row in rows.items():
                row = sorted(row, key=lambda b: b['x'])
                gaps = []
                for i, b in enumerate(row[:-1]):
                    if b['gids'] == [SPACE_GID] and row[i+1]['gids'][0] != SPACE_GID:
                        g = row[i+1]['x'] - b['x']
                        gap_by_font[(b['font'], round(b['size'], 1))].append(round(g, 3))
                        gaps.append(g)
                if gaps:
                    rows_with_space += 1
                    if max(gaps) - min(gaps) > 0.05:
                        inconsistent += 1
    print("rows with >=1 gap:", rows_with_space, "inconsistent rows:", inconsistent)
    print()
    for key, vals in sorted(gap_by_font.items(), key=lambda kv: -len(kv[1])):
        vals.sort()
        n = len(vals)
        p5 = vals[int(n*.05)]
        print(f"{key}: n={n:5d} min={vals[0]:6.3f} p2={vals[int(n*.02)]:6.3f} p5={p5:6.3f} "
              f"p10={vals[int(n*.10)]:6.3f} med={statistics.median(vals):6.3f} max={vals[-1]:6.3f} "
              f"-> TARGET {p5:.3f}")


if __name__ == '__main__':
    main()
