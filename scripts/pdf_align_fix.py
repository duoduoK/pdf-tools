#!/usr/bin/env python3
"""把 calibre 两端对齐 PDF 改为左对齐 + 统一词间距。

原理：该 PDF 逐字符用 Tm 绝对定位，每行的两端对齐通过统一拉大该行所有
空格的间距实现。对每个空格块，把其后的所有字符块 x 平移
(target_gap - current_gap)，即可让词间距固定、行末自然不齐，
而行首坐标不变（首行缩进保留）。
"""
import argparse
import collections
import re
import statistics
import sys

import pymupdf as fitz

PDF = "/Users/kanata/Library/Containers/com.tencent.xinWeChat/Data/Library/Caches/com.tencent.xinWeChat/2.0b4.0.9/4f8b3e29532f7130d6c5925c9cbf6722/SaveTemp/0dcc93a987e65798d3f28d722a005513/Day I Fell Into a Fairytale_ The bestselling classic adventure, The - Ben Miller.pdf"
OUT = "/Users/kanata/WorkBuddy/2026-11-30-19-15-52/Day I Fell Into a Fairytale_左对齐统一词距.pdf"

PAT_TM = re.compile(r'([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm')
PAT_TF = re.compile(r'/(\w+)\s+([\d.]+)\s+Tf')
PAT_TJ = re.compile(r'\[(.*?)\]\s*TJ', re.S)
PAT_HEX = re.compile(r'<([0-9A-Fa-f]+)>')
SPACE_GID = '0003'


def parse_blocks(stream):
    """解析 BT...ET 块，保留原始 span 供替换"""
    out = []
    for m in re.finditer(r'BT(.*?)ET', stream, re.S):
        body = m.group(1)
        tm = PAT_TM.search(body)
        tf = PAT_TF.search(body)
        tj = PAT_TJ.search(body)
        if not (tm and tf and tj):
            continue
        gids = PAT_HEX.findall(tj.group(1))
        out.append({
            'x': float(tm.group(5)), 'y': float(tm.group(6)),
            'font': tf.group(1), 'size': float(tf.group(2)),
            'gids': gids,
            'tm_abs': (m.start(1) + tm.start(), m.start(1) + tm.end()),
        })
    return out


def set_tm_x(seg, new_x):
    """替换 Tm 段的第 5 个数（x 平移量）"""
    m = PAT_TM.fullmatch(seg.strip())
    if not m:
        raise ValueError(f'Tm parse failed: {seg!r}')
    g = list(m.groups())
    g[4] = f'{new_x:.6f}'
    return ' '.join(g) + ' Tm'


def compute_targets(doc, sample_limit=None):
    """统计每种 (font,size) 的空格 gap，取 p5 作为统一目标"""
    gaps = collections.defaultdict(list)
    pages = range(doc.page_count) if sample_limit is None else range(min(sample_limit, doc.page_count))
    for pno in pages:
        for xref in doc[pno].get_contents():
            bs = parse_blocks(doc.xref_stream(xref).decode('latin-1'))
            rows = collections.defaultdict(list)
            for b in bs:
                rows[round(b['y'], 2)].append(b)
            for row in rows.values():
                row = sorted(row, key=lambda b: b['x'])
                for i, b in enumerate(row[:-1]):
                    if b['gids'] == [SPACE_GID] and row[i+1]['gids'][0] != SPACE_GID:
                        gaps[(b['font'], round(b['size'], 1))].append(row[i+1]['x'] - b['x'])
    targets = {}
    for key, vals in gaps.items():
        vals.sort()
        targets[key] = vals[int(len(vals) * .05)]
    return targets


def fix_stream(stream, targets, stats):
    bs = parse_blocks(stream)
    if not bs:
        return stream
    rows = collections.defaultdict(list)
    for b in bs:
        rows[round(b['y'], 2)].append(b)
    edits = []
    for row in rows.values():
        row = sorted(row, key=lambda b: b['x'])
        offset = 0.0
        for i, b in enumerate(row):
            offset_before = offset
            if b['gids'] == [SPACE_GID] and i + 1 < len(row) and row[i+1]['gids'][0] != SPACE_GID:
                gap = row[i+1]['x'] - b['x']
                target = targets.get((b['font'], round(b['size'], 1)))
                if target is not None:
                    delta = target - gap
                    offset += delta
                    stats['spaces'] += 1
                    stats['delta_sum'] += abs(delta)
                    stats['delta_max'] = max(stats['delta_max'], abs(delta))
            if abs(offset_before) > 1e-6:
                s, e = b['tm_abs']
                edits.append((s, e, set_tm_x(stream[s:e], b['x'] + offset_before)))
    if not edits:
        return stream
    # 从后往前替换，避免偏移
    for s, e, text in sorted(edits, reverse=True):
        stream = stream[:s] + text + stream[e:]
    return stream


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pages', default='all', help='all 或 起始-结束（0-based，含）')
    ap.add_argument('--out', default=OUT)
    ap.add_argument('--dry', action='store_true')
    args = ap.parse_args()

    doc = fitz.open(PDF)
    targets = compute_targets(doc)
    print('targets:', {str(k): round(v, 3) for k, v in sorted(targets.items(), key=lambda x: -len(str(x)))})

    if args.pages == 'all':
        page_range = range(doc.page_count)
    else:
        a, b = args.pages.split('-')
        page_range = range(int(a), int(b) + 1)

    stats = {'spaces': 0, 'delta_sum': 0.0, 'delta_max': 0.0, 'streams': 0}
    for pno in page_range:
        for xref in doc[pno].get_contents():
            s = doc.xref_stream(xref).decode('latin-1')
            new = fix_stream(s, targets, stats)
            stats['streams'] += 1
            if new != s and not args.dry:
                doc.update_stream(xref, new.encode('latin-1'))
    print('stats:', stats)
    if args.dry:
        return
    doc.save(args.out, garbage=3, deflate=True)
    print('saved:', args.out)


if __name__ == '__main__':
    main()
