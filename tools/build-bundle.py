#!/usr/bin/env python3
"""obs-bundle.js を生成する: OBS用HTML書き出しに必要な play.html / style.css / app.js を設定ページに埋め込む。
使い方: python3 tools/build-bundle.py"""
import json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rd = lambda f: open(os.path.join(root, f), encoding="utf-8").read()
import re
strip = lambda t: re.sub(r'(href|src)="(style\.css|app\.js)\?v=[0-9a-f]+"', r'\1="\2"', t)
bundle = {"play": strip(rd("play.html")), "css": rd("style.css"), "js": rd("app.js")}
out = "// 自動生成ファイル（tools/build-bundle.py）。直接編集しない。\nwindow.__OBS_BUNDLE__ = " + json.dumps(bundle, ensure_ascii=True).replace("</", "<\\/") + ";\n"
open(os.path.join(root, "obs-bundle.js"), "w", encoding="utf-8").write(out)
print("obs-bundle.js", len(out))
