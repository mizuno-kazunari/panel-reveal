#!/usr/bin/env python3
"""index.html / play.html の CSS・JS 参照に ?v=<内容ハッシュ> を付けて、古いキャッシュが残らないようにする。
obs-bundle.js も作り直す。コミット前に実行する。"""
import hashlib, os, re, subprocess
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
subprocess.check_call(["python3", os.path.join(root, "tools", "build-bundle.py")])
h = hashlib.sha1()
for f in ["app.js", "style.css", "obs-bundle.js", "play.html"]:
    h.update(open(os.path.join(root, f), "rb").read())
v = h.hexdigest()[:10]
for f in ["index.html", "play.html"]:
    p = os.path.join(root, f); s = open(p, encoding="utf-8").read()
    s = re.sub(r'(href|src)="(style\.css|app\.js|obs-bundle\.js)(\?v=[0-9a-f]+)?"', lambda m: f'{m.group(1)}="{m.group(2)}?v={v}"', s)
    open(p, "w", encoding="utf-8").write(s)
print("version", v)
