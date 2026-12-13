#!/usr/bin/env python3
"""在已统一词距的 PDF 上，微调字符间距（tracking）。

原理：该 PDF 逐字符用 Tm 绝对定位。对每行第 i 个字符块，x += i * tracking。
行首字符 i=0 不动 → 段落缩进与首字下沉顶格都保留。
"""
import argparse
import collections
import sys

import pymupdf as fitz

sys.path.insert(0, '/Users/kanata/WorkBuddy/2026-11-30-19-15-52')
from pdf_align_fix import parse_blocks, set_tm_x, SPACE_GID


def apply_tracking(stream, tracking, stats):
    bs = parse_blocks(stream)
    if not bs:
        return stream
    rows = collections.defaultdict(list)
    for b in bs:
        rows[round(b['y'], 2)].append(b)
    edits = []
    for row in rows.values():
        row = sorted(row, key=lambda b: b['x'])
        for i, b in enumerate(row):
            dx = i * tracking
            if abs(dx) < 1e-6:
                continue
            s, e = b['tm_abs']
            edits.append((s, e, set_tm_x(stream[s:e], b['x'] + dx)))
            stats['chars'] += 1
    for s, e, text in sorted(edits, reverse=True):
        stream = stream[:s] + text + stream[e:]
    return stream


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', default='/Users/kanata/WorkBuddy/2026-11-30-19-15-52/Day I Fell Into a Fairytale_左对齐统一词距.pdf')
    ap.add_argument('--output', required=True)
    ap.add_argument('--tracking', type=float, required=True,
                    help='每字符累加位移（PDF 内容流单位）；正文 20pt 字号缩放后约 0.742 倍')
    ap.add_argument('--pages', default='all')
    args = ap.parse_args()

    doc = fitz.open(args.input)
    page_range = (range(doc.page_count) if args.pages == 'all'
                  else range(*[int(x) for x in (args.pages.split('-')[0],
                                                int(args.pages.split('-')[1]) + 1)]))
    stats = {'chars': 0, 'streams': 0}
    for pno in page_range:
        for xref in doc[pno].get_contents():
            s = doc.xref_stream(xref).decode('latin-1')
            new = apply_tracking(s, args.tracking, stats)
            stats['streams'] += 1
            if new != s:
                doc.update_stream(xref, new.encode('latin-1'))
    print('stats', stats, 'tracking', args.tracking)
    doc.save(args.output, garbage=3, deflate=True)
    print('saved', args.output)


if __name__ == '__main__':
    main()
