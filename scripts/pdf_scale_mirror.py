#!/usr/bin/env python3
"""PDF 每页等比缩小后放回原尺寸页面；奇数页靠右、偶数页靠左（镜像对齐）。

用法:
  python pdf_scale_mirror.py --src in.pdf --out out.pdf --scale 0.95
  python pdf_scale_mirror.py --src in.pdf --out out.pdf --scale 0.95 --pages 10
  python pdf_scale_mirror.py --src in.pdf --out out.pdf --scale 0.95 --no-verify

原理: 新建同尺寸空页 -> show_pdf_page 把源页当 Form XObject 贴入目标矩形。
必读: 同目录 SKILL.md「必查的坑」（体积变小=无损去重、核验要≥150dpi）。
"""
import argparse, os, sys, hashlib
import pymupdf
import numpy as np


def build(src_path, out_path, scale, n_pages=None, vertical="center", align="odd-right"):
    src = pymupdf.open(src_path)
    out = pymupdf.open()

    # 预检：会丢失的交互内容
    n_ann = sum(len(list(p.annots())) for p in src)
    n_lnk = sum(len(p.get_links()) for p in src)
    n_toc = len(src.get_toc())
    if n_ann or n_lnk or n_toc:
        print(f"[警告] 源文件含 注释{n_ann}/链接{n_lnk}/书签{n_toc}，show_pdf_page 不会搬运它们")

    total = src.page_count if not n_pages else min(n_pages, src.page_count)
    for i in range(total):
        r = src[i].rect
        w, h = r.width * scale, r.height * scale
        # 奇数页（第1,3,5…页）= 右页 recto
        if align == "odd-right":
            x = (r.width - w) if (i + 1) % 2 else 0.0
        else:
            x = 0.0 if (i + 1) % 2 else (r.width - w)
        y = 0.0 if vertical == "top" else (r.height - h) / 2.0
        p = out.new_page(width=r.width, height=r.height)
        p.show_pdf_page(pymupdf.Rect(x, y, x + w, y + h), src, i, keep_proportion=True)

    out.set_metadata(src.metadata)
    out.save(out_path, garbage=4, deflate=True)
    print(f"已生成 {out.page_count} 页 → {out_path}  ({os.path.getsize(out_path)/1048576:.1f} MB)")
    return src_path, out_path, scale, total


def verify(src_path, out_path, scale, total, dpi=150, tol=2.5):
    a, b = pymupdf.open(src_path), pymupdf.open(out_path)

    # 1) 结构
    ra = [len(p.get_images(full=True)) for p in a]
    rb = [len(p.get_images(full=True)) for p in b]
    m = min(len(ra), len(rb), total)
    mism = [i + 1 for i in range(m) if ra[i] != rb[i]]
    print(f"\n[结构] 源 {a.page_count} 页 → 输出 {b.page_count} 页；逐页图片引用数不一致: {mism or '无'}")
    if mism:
        print("       ↑ 引用没丢就应该为空；非空说明真丢图了")

    # 只统计被处理页的图片，否则试样模式（--pages）会误报
    ua = {im[0] for p in a[:total] for im in p.get_images(full=True)}
    ub = {im[0] for p in b for im in p.get_images(full=True)}
    if len(ub) < len(ua):
        md5 = set()
        for x in ua:
            try:
                md5.add(hashlib.md5(a.extract_image(x)["image"]).hexdigest())
            except Exception:
                pass
        ok = len(md5) == len(ub) or len(md5) <= len(ub)
        print(f"[去重] 已处理页原唯一对象 {len(ua)} -> 新 {len(ub)}；这些对象真正不同的图像流 {len(md5)} 份"
              f" → {'无损去重，正常' if ok else '⚠ 份数不符，需人工核查'}")

    # 2) 几何
    def ink(doc, i):
        pm = doc[i].get_pixmap(dpi=dpi, colorspace=pymupdf.csRGB, alpha=False)
        arr = np.frombuffer(pm.samples, dtype=np.uint8).reshape(pm.height, pm.width, 3)
        ys, xs = np.where((arr < 250).any(axis=2))
        if len(xs) == 0:
            return None
        k = 72.0 / dpi
        return xs.min() * k, (xs.max() + 1) * k, ys.min() * k, (ys.max() + 1) * k

    bad = []
    for i in range(total):
        o, n = ink(a, i), ink(b, i)
        if o is None or n is None:
            if (o is None) != (n is None):
                bad.append((i + 1, "空白状态不一致"))
            continue
        W, H = a[i].rect.width, a[i].rect.height
        sh = (W - W * scale) if (i + 1) % 2 else 0.0
        y0e = (H - H * scale) / 2.0
        ratio = (n[1] - n[0]) / (o[1] - o[0])
        if not (scale - 0.02 <= ratio <= scale + 0.02):
            bad.append((i + 1, f"宽比 {ratio:.4f}"))
        for got, exp, tag in ((n[0], sh + scale * o[0], "x0"), (n[1], sh + scale * o[1], "x1"),
                              (n[2], y0e + scale * o[2], "y0")):
            if abs(got - exp) > tol:
                bad.append((i + 1, f"{tag} 偏差 {got - exp:+.2f}pt"))

    print(f"[几何] {total} 页 @{dpi}dpi 逐页核验；异常: {bad if bad else '无，全部通过'}")
    if bad:
        print("       注：低 dpi 下满版图淡边缘会报假偏差，复测请用 300dpi 后再定性")
    return not bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--scale", type=float, default=0.95)
    ap.add_argument("--pages", type=int, default=None, help="只处理前 N 页（试样）")
    ap.add_argument("--vertical", choices=["center", "top"], default="center")
    ap.add_argument("--align", choices=["odd-right", "odd-left"], default="odd-right")
    ap.add_argument("--no-verify", action="store_true")
    a = ap.parse_args()

    s, o, sc, n = build(a.src, a.out, a.scale, a.pages, a.vertical, a.align)
    if a.no_verify:
        sys.exit(0)
    ok = verify(s, o, sc, n)
    sys.exit(0 if ok else 1)
