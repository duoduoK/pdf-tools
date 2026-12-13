#!/usr/bin/env python3
"""比对两份 PDF 是否「等价」——给改造做回归用。

判据三条（按重要性）：
  1. 页数一致
  2. 每页尺寸一致（容差 0.01 mm）
  3. 每页文本完全一致

用法：
  python3 scripts/cmp_pdf.py 旧.pdf 新.pdf
  python3 scripts/cmp_pdf.py 旧.pdf 新.pdf --geometry-only   # 只比页数+尺寸（拼版类文本顺序会变）

退出码：0 一致；1 不一致
需要 PyMuPDF（managed venv 里已装）。
"""
import sys
import pymupdf

TOL = 0.01  # mm


def mm(v):
    return round(v / 72.0 * 25.4, 2)


def load(path):
    doc = pymupdf.open(path)
    return doc


def pagesig(doc):
    out = []
    for p in doc:
        r = p.rect
        out.append((mm(r.width), mm(r.height)))
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    geo_only = '--geometry-only' in sys.argv
    if len(args) != 2:
        print(__doc__)
        return 2

    a, b = load(args[0]), load(args[1])
    problems = []

    if a.page_count != b.page_count:
        problems.append(f'页数不同：{a.page_count} vs {b.page_count}')

    sa, sb = pagesig(a), pagesig(b)
    for i, (pa, pb) in enumerate(zip(sa, sb)):
        if abs(pa[0] - pb[0]) > TOL or abs(pa[1] - pb[1]) > TOL:
            problems.append(f'第 {i+1} 页尺寸不同：{pa[0]}×{pa[1]} vs {pb[0]}×{pb[1]} mm')

    if not geo_only:
        n = min(a.page_count, b.page_count)
        textdiff = 0
        first = None
        for i in range(n):
            ta = a[i].get_text().strip()
            tb = b[i].get_text().strip()
            if ta != tb:
                textdiff += 1
                if first is None:
                    first = (i + 1, len(ta), len(tb))
        if textdiff:
            problems.append(f'文本不一致：{textdiff}/{n} 页；首个差异在第 {first[0]} 页（{first[1]} vs {first[2]} 字符）')

    print(f'A: {args[0]}  {a.page_count} 页')
    print(f'B: {args[1]}  {b.page_count} 页')
    if problems:
        print('\n✗ 不一致：')
        for p in problems[:12]:
            print('  -', p)
        if len(problems) > 12:
            print(f'  …还有 {len(problems)-12} 条')
        return 1

    print('✓ 一致' + ('（仅页数与尺寸）' if geo_only else '（页数 / 尺寸 / 逐页文本）'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
