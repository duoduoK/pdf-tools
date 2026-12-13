#!/usr/bin/env python3
"""验证修正后的 PDF：页数、文本一致性、行尾位置、渲染抽样。"""
import sys
import pymupdf as fitz

SRC = "/Users/kanata/Library/Containers/com.tencent.xinWeChat/Data/Library/Caches/com.tencent.xinWeChat/2.0b4.0.9/4f8b3e29532f7130d6c5925c9cbf6722/SaveTemp/0dcc93a987e65798d3f28d722a005513/Day I Fell Into a Fairytale_ The bestselling classic adventure, The - Ben Miller.pdf"
OUT = "/Users/kanata/WorkBuddy/2026-11-30-19-15-52/Day I Fell Into a Fairytale_左对齐统一词距.pdf"


def main():
    a = fitz.open(SRC)
    b = fitz.open(OUT)
    print('pages', a.page_count, b.page_count)
    diff = 0
    for i in range(a.page_count):
        ta = a[i].get_text().strip()
        tb = b[i].get_text().strip()
        if ta != tb:
            diff += 1
            if diff <= 3:
                print('text differs at page', i, len(ta), len(tb))
    print('text diff pages:', diff)

    # 检查右边界：用 rawdict 的 char bbox
    over = []
    for i in range(b.page_count):
        pg = b[i]
        for blk in pg.get_text('rawdict')['blocks']:
            if 'lines' not in blk:
                continue
            for line in blk['lines']:
                for sp in line['spans']:
                    for c in sp['chars']:
                        if c['bbox'][2] > pg.rect.width - 5:
                            over.append((i, c['c'], round(c['bbox'][2], 1)))
    print('chars near/over right edge:', len(over), over[:10])

    for i in [3, 20, 80, 150]:
        pg = b[i]
        pix = pg.get_pixmap(matrix=fitz.Matrix(1.4, 1.4), alpha=False)
        out = f'/Users/kanata/WorkBuddy/2026-11-30-19-15-52/verify_p{i}.png'
        pix.save(out)
        print('rendered', out)


if __name__ == '__main__':
    main()
