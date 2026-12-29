# -*- coding: utf-8 -*-
"""把 tools/songs_raw.json 整理成前端使用的 songs.js"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = json.load(open(os.path.join(ROOT, "tools", "songs_raw.json"), encoding="utf-8"))

out = []
for r in rows:
    al = set()
    for a in r.get("aliases", []):
        base = re.split(r"\s*[\(（\[]", a)[0].strip()
        if base and base != r["title"]:
            al.add(base)
    out.append({
        "id": r["id"], "title": r["title"], "artist": r["artist"],
        "year": r["year"], "file": r["file"], "aliases": sorted(al),
    })

js = "// 曲库由 tools/build_songs.py 生成；音频来自 iTunes 官方 30 秒试听片段\n"
js += "// 想加歌：在数组里加一条 { id, title, artist, year, file, aliases }，把音频放进 audio/ 即可\n"
js += "window.SONGS = " + json.dumps(out, ensure_ascii=False, indent=1) + ";\n"
open(os.path.join(ROOT, "songs.js"), "w", encoding="utf-8").write(js)

missing = [o["id"] for o in out if not os.path.exists(os.path.join(ROOT, o["file"]))]
print("songs:", len(out), "artists:", len({o["artist"] for o in out}), "missing files:", missing)
print("with aliases:", sum(1 for o in out if o["aliases"]))
print("bytes:", sum(o["bytes"] for o in rows) // 1024, "KB")
