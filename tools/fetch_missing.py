# -*- coding: utf-8 -*-
"""用 curl 子进程补抓被限流/被拦的歌曲（urllib 的 TLS 指纹会被 iTunes 403）。"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch_songs as F

RAW = os.path.join(F.ROOT, "tools", "songs_raw.json")


def curl(url, out=None, retries=5):
    for i in range(retries):
        cmd = ["curl", "-sS", "-L", "--max-time", "40", "-H", "Accept: application/json, */*"]
        if out:
            cmd += ["-o", out]
        else:
            cmd += ["-w", "\n%{http_code}"]
        cmd.append(url)
        try:
            p = subprocess.run(cmd + (["-w", "%{http_code}"] if out else []),
                               capture_output=True, timeout=60)
            rc = p.returncode
            if out:
                code = p.stdout.decode(errors="ignore").strip()[-3:]
                if rc == 0 and code == "200" and os.path.getsize(out) > 5000:
                    return b""
            else:
                body = p.stdout
                code = body[-3:].decode(errors="ignore")
                if rc == 0 and code == "200":
                    return body[:-4]
            print(f"   curl retry {i} rc={rc} http={code} sleep {4*(i+1)}s", flush=True)
        except Exception as e:
            print("   curl exc", e, flush=True)
        time.sleep(4 * (i + 1))
    raise RuntimeError("curl failed " + url)


F.get = lambda url: curl(url)

with open(RAW, encoding="utf-8") as f:
    have = json.load(f)
done = {(x["artist"], x["title"]) for x in have}
todo = [(a, al, ts, tt) for a, al, songs in F.CATALOG for ts, tt in songs if (a, ts) not in done]
print("todo", len(todo), flush=True)
if not todo:
    sys.exit(0)

added = []
for artist_s, aliases, title_s, title_t in todo:
    try:
        r = F.pick(title_t, aliases[0], aliases)
    except Exception as e:
        print("FAIL", artist_s, title_s, repr(e), flush=True)
        r = None
    time.sleep(1.2)
    if not r or not r.get("previewUrl"):
        print("MISS", artist_s, title_s, flush=True)
        continue
    sid = "s%03d" % (len(have) + len(added) + 1)
    ext = ".m4a" if ".m4a" in r["previewUrl"] else ".mp3"
    fname = sid + ext
    path = os.path.join(F.AUDIO_DIR, fname)
    try:
        if not os.path.exists(path):
            curl(r["previewUrl"], out=path)
    except Exception as e:
        print("DLFAIL", artist_s, title_s, repr(e), flush=True)
        continue
    year = (r.get("releaseDate") or "")[:4]
    added.append({
        "id": sid, "title": title_s,
        "aliases": sorted({title_t, title_s, r.get("trackName", "").strip()} - {title_s}),
        "artist": artist_s, "album": r.get("collectionName", ""), "year": year,
        "file": "audio/" + fname, "bytes": os.path.getsize(path),
        "matched": f'{r.get("artistName")} / {r.get("trackName")} / {r.get("collectionName")}',
        "ms": r.get("trackTimeMillis"),
    })
    print(f'OK  {sid} {artist_s} - {title_s} <= {r.get("artistName")} / {r.get("trackName")} / {r.get("collectionName")} ({year}) [{os.path.getsize(path)//1024}KB]', flush=True)
    time.sleep(0.8)

allrows = have + added
with open(RAW, "w", encoding="utf-8") as f:
    json.dump(allrows, f, ensure_ascii=False, indent=1)
print("ADDED", len(added), "TOTAL", len(allrows), flush=True)
