# -*- coding: utf-8 -*-
import json, os, subprocess, sys, time, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "tools", "songs_raw.json")
rows = json.load(open(RAW, encoding="utf-8"))


def search(term, limit=15):
    url = "https://itunes.apple.com/search?" + urllib.parse.urlencode(
        {"term": term, "media": "music", "entity": "song", "limit": limit, "country": "tw"})
    for _ in range(4):
        p = subprocess.run(["curl", "-sS", "--max-time", "30", url], capture_output=True)
        try:
            return json.loads(p.stdout)["results"]
        except Exception:
            time.sleep(5)
    return []


def pick(res, artist_sub, track_sub, album_sub):
    for r in res:
        if artist_sub in (r.get("artistName", "") + r.get("trackName", "")) and track_sub in r.get("trackName", "") and album_sub in r.get("collectionName", ""):
            return r
    return None


def dl(url, path):
    subprocess.run(["curl", "-sS", "-L", "--max-time", "60", "-o", path, url], check=True)


jobs = [
    dict(id="s072", term="大魚 周深", artist_sub="周深", track_sub="大魚", album_sub="深的深"),
    dict(id="s092", term="涼涼 張碧晨", artist_sub="楊宗緯", track_sub="涼涼", album_sub="三生三世十里桃花"),
]
for j in jobs:
    res = search(j["term"])
    r = pick(res, j["artist_sub"], j["track_sub"], j["album_sub"])
    if not r:
        print("NO PICK", j["id"], [(x.get("artistName"), x.get("trackName")) for x in res][:8])
        continue
    row = next(x for x in rows if x["id"] == j["id"])
    dl(r["previewUrl"], os.path.join(ROOT, row["file"]))
    al = {row["title"]}
    if row.get("aliases"):
        al.add(row["aliases"][0])
    al.add(r["trackName"].strip())
    al.discard(row["title"])
    row.update({
        "album": r["collectionName"], "year": r["releaseDate"][:4],
        "bytes": os.path.getsize(os.path.join(ROOT, row["file"])), "ms": r.get("trackTimeMillis"),
        "matched": "%s / %s / %s" % (r["artistName"], r["trackName"], r["collectionName"]),
        "aliases": sorted(al),
    })
    print("FIXED", j["id"], row["artist"], row["title"], "|", row["matched"], row["bytes"] // 1024, "KB")
    time.sleep(2)

res = search("煙火裡的塵埃")
cand = [r for r in res if "華晨宇" in r.get("artistName", "") and "煙火" in r.get("trackName", "")]
if cand:
    r = cand[0]
    rel = "audio/s097.m4a"
    path = os.path.join(ROOT, rel)
    dl(r["previewUrl"], path)
    rows = [x for x in rows if x["id"] != "s097"]
    rows.append({
        "id": "s097", "title": "烟火里的尘埃", "aliases": ["煙火裡的塵埃"], "artist": "华晨宇",
        "album": r["collectionName"], "year": r["releaseDate"][:4], "file": rel,
        "bytes": os.path.getsize(path),
        "matched": "%s / %s / %s" % (r["artistName"], r["trackName"], r["collectionName"]),
        "ms": r.get("trackTimeMillis"),
    })
    print("ADDED s097 华晨宇 烟火里的尘埃 |", rows[-1]["matched"], rows[-1]["bytes"] // 1024, "KB")
else:
    print("NO 烟火里的尘埃:", [(x.get("artistName"), x.get("trackName")) for x in res][:8])

json.dump(rows, open(RAW, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("TOTAL", len(rows))
