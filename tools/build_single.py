#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把拆分版内联成单文件离线包。

读 index.html，把它引用的每个 <script src="xxx.js"></script> 换成内联内容，
输出 离线单文件版_PDF工具集.html（放在项目根目录，与 index.html 并列）。

用法：
    python3 tools/build_single.py            # 生成
    python3 tools/build_single.py --check    # 只校验现有离线包是否与源码同步
"""
import argparse
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "index.html"
OUT = ROOT / "离线单文件版_PDF工具集.html"
SCRIPT_RE = re.compile(r'<script src="([^"]+\.js)"></script>')


def load_sources():
    html = SRC.read_text(encoding="utf-8")
    names = SCRIPT_RE.findall(html)
    if not names:
        sys.exit("✗ index.html 里没找到任何 <script src=\"*.js\">，结构可能已变，先确认。")
    parts = []
    for name in names:
        p = ROOT / name
        if not p.exists():
            sys.exit(f"✗ 缺文件：{name}")
        js = p.read_text(encoding="utf-8")
        # 防止 js 里出现 </script 提前闭合（当前三个库都不含，留作保险）
        js = js.replace("</script", r"<\/script")
        parts.append((name, js, p.stat().st_size))
    return html, parts


def build():
    html, parts = load_sources()

    def repl(m):
        name = m.group(1)
        js = next(js for n, js, _ in parts if n == name)
        return f"<!-- 内联自 {name} -->\n<script>\n{js}\n</script>"

    out, n = SCRIPT_RE.subn(repl, html)
    if n != len(parts):
        sys.exit(f"✗ 替换数量不符：替换了 {n} 处，源文件 {len(parts)} 个")

    OUT.write_text(out, encoding="utf-8")
    size = OUT.stat().st_size
    print(f"✓ 已生成 {OUT.name}")
    for name, _, s in parts:
        print(f"    内联 {name:<16} {s/1024:>7.1f} KB")
    print(f"    源码 index.html      {SRC.stat().st_size/1024:>7.1f} KB")
    print(f"    成品                 {size/1024:>7.1f} KB")
    return out, parts


def check():
    if not OUT.exists():
        sys.exit("✗ 离线单文件版不存在，先跑一次 build。")
    html, parts = load_sources()
    expect = SCRIPT_RE.sub(
        lambda m: f"<!-- 内联自 {m.group(1)} -->\n<script>\n"
        + next(js for n, js, _ in parts if n == m.group(1)) + "\n</script>",
        html,
    )
    got = OUT.read_text(encoding="utf-8")
    h = lambda s: hashlib.sha256(s.encode("utf-8")).hexdigest()[:12]
    if expect == got:
        print(f"✓ 同步：离线包与当前源码一致（sha {h(got)}）")
        return 0
    print(f"✗ 不同步！源码应为 {h(expect)}，离线包是 {h(got)}")
    print("  跑一次 python3 tools/build_single.py 重新生成。")
    return 1


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="只校验，不生成")
    a = ap.parse_args()
    sys.exit(check() if a.check else (build() and 0))
