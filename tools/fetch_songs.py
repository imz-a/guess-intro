# -*- coding: utf-8 -*-
"""从 iTunes Search API 抓取歌曲的 30 秒官方试听片段并落盘。
用法: python tools/fetch_songs.py
输出: songs.json（最终曲库数据）
"""
import json, os, re, sys, time, urllib.parse, urllib.request, concurrent.futures

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "audio")
os.makedirs(AUDIO_DIR, exist_ok=True)

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")

# (歌手简体, [歌手别名/繁体/英文...], [(歌名简体, 歌名繁体), ...])
CATALOG = [
    ("周杰伦", ["周杰倫", "Jay Chou"], [
        ("晴天", "晴天"), ("七里香", "七里香"), ("稻香", "稻香"), ("告白气球", "告白氣球"),
        ("青花瓷", "青花瓷"), ("简单爱", "簡單愛"), ("夜曲", "夜曲"), ("一路向北", "一路向北"),
        ("明明就", "明明就"), ("手写的从前", "手寫的從前"),
    ]),
    ("林俊杰", ["林俊傑", "JJ Lin"], [
        ("江南", "江南"), ("曹操", "曹操"), ("小酒窝", "小酒窩"), ("修炼爱情", "修煉愛情"),
        ("可惜没如果", "可惜沒如果"), ("关键词", "關鍵詞"), ("那些你很冒险的梦", "那些你很冒險的夢"),
        ("交换余生", "交換餘生"), ("醉赤壁", "醉赤壁"), ("她说", "她說"),
    ]),
    ("陈奕迅", ["陳奕迅", "Eason Chan"], [
        ("十年", "十年"), ("富士山下", "富士山下"), ("爱情转移", "愛情轉移"), ("孤勇者", "孤勇者"),
        ("K歌之王", "K歌之王"), ("淘汰", "淘汰"), ("红玫瑰", "紅玫瑰"),
    ]),
    ("五月天", ["五月天", "Mayday"], [
        ("倔强", "倔強"), ("突然好想你", "突然好想你"), ("知足", "知足"),
        ("恋爱ING", "戀愛ING"), ("伤心的人别听慢歌", "傷心的人別聽慢歌"),
    ]),
    ("邓紫棋", ["鄧紫棋", "G.E.M.", "GEM"], [
        ("光年之外", "光年之外"), ("泡沫", "泡沫"), ("倒数", "倒數"), ("来自天堂的魔鬼", "來自天堂的魔鬼"),
        ("多远都要在一起", "多遠都要在一起"), ("句号", "句號"),
    ]),
    ("薛之谦", ["薛之謙"], [
        ("演员", "演員"), ("认真的雪", "認真的雪"), ("天外来物", "天外來物"), ("刚刚好", "剛剛好"),
    ]),
    ("李荣浩", ["李榮浩", "Ronghao Li"], [
        ("年少有为", "年少有為"), ("李白", "李白"), ("模特", "模特"),
    ]),
    ("毛不易", ["毛不易"], [
        ("消愁", "消愁"), ("像我这样的人", "像我這樣的人"), ("平凡的一天", "平凡的一天"),
    ]),
    ("周深", ["周深"], [
        ("大鱼", "大魚"), ("起风了", "起風了"), ("光亮", "光亮"),
    ]),
    ("许嵩", ["許嵩", "Vae"], [
        ("有何不可", "有何不可"), ("素颜", "素顏"), ("断桥残雪", "斷橋殘雪"),
    ]),
    ("汪苏泷", ["汪蘇瀧", "Silence Wang"], [
        ("一笑倾城", "一笑傾城"), ("万有引力", "萬有引力"),
    ]),
    ("孙燕姿", ["孫燕姿", "Stefanie Sun"], [
        ("遇见", "遇見"), ("天黑黑", "天黑黑"), ("绿光", "綠光"), ("我怀念的", "我懷念的"),
    ]),
    ("蔡依林", ["蔡依林", "Jolin Tsai"], [
        ("日不落", "日不落"), ("说爱你", "說愛你"), ("倒带", "倒帶"), ("布拉格广场", "布拉格廣場"),
    ]),
    ("王力宏", ["王力宏", "Leehom Wang"], [
        ("大城小爱", "大城小愛"), ("唯一", "唯一"), ("花田错", "花田錯"),
    ]),
    ("王心凌", ["王心凌", "Cyndi Wang"], [
        ("爱你", "愛你"), ("睫毛弯弯", "睫毛彎彎"), ("彩虹的微笑", "彩虹的微笑"),
    ]),
    ("张杰", ["張杰", "Jason Zhang"], [
        ("逆战", "逆戰"), ("天下", "天下"),
    ]),
    ("田馥甄", ["田馥甄", "Hebe Tien"], [
        ("小幸运", "小幸運"), ("寂寞寂寞就好", "寂寞寂寞就好"),
    ]),
    ("张韶涵", ["張韶涵", "Angela Chang"], [
        ("隐形的翅膀", "隱形的翅膀"), ("欧若拉", "歐若拉"),
    ]),
    ("梁静茹", ["梁靜茹", "Fish Leong"], [
        ("可惜不是你", "可惜不是你"), ("勇气", "勇氣"), ("宁夏", "寧夏"),
    ]),
    ("林宥嘉", ["林宥嘉", "Yoga Lin"], [
        ("说谎", "說謊"), ("残酷月光", "殘酷月光"),
    ]),
    ("苏打绿", ["蘇打綠", "sodagreen"], [
        ("小情歌", "小情歌"), ("我好想你", "我好想你"),
    ]),
    ("朴树", ["朴樹"], [
        ("平凡之路", "平凡之路"), ("那些花儿", "那些花兒"),
    ]),
    ("赵雷", ["趙雷"], [("成都", "成都")]),
    ("逃跑计划", ["逃跑計劃"], [("夜空中最亮的星", "夜空中最亮的星")]),
    ("告五人", ["告五人", "Accusefive"], [("爱人错过", "愛人錯過")]),
    ("华晨宇", ["華晨宇"], [("烟火里的尘埃", "煙火裡的塵埃"), ("好想爱这个世界啊", "好想愛這個世界啊")]),
    ("蔡健雅", ["蔡健雅", "Tanya Chua"], [("红色高跟鞋", "紅色高跟鞋"), ("达尔文", "達爾文")]),
    ("张碧晨", ["張碧晨"], [("凉凉", "涼涼")]),
    ("陶喆", ["陶喆", "David Tao"], [("爱很简单", "愛很簡單"), ("小镇姑娘", "小鎮姑娘")]),
    ("王菲", ["王菲", "Faye Wong"], [("红豆", "紅豆"), ("匆匆那年", "匆匆那年")]),
]

BAD_WORDS = ["live", "演唱會", "演唱会", "現場", "现场", "精選", "精选", "karaoke", "卡拉",
             "伴奏", "翻唱", "cover", "鋼琴", "钢琴", "演奏", "純音樂", "纯音乐", "remix",
             "dj", "混音", "串燒", "串烧", "組曲", "组曲", "合輯", "合辑", "金曲", "懷念", "怀念",
             "經典", "经典", "老歌", "抖音", "熱門", "热门", "網絡", "网络", "鈴聲", "铃声", "片段"]
TRACK_BAD = ["版", "live", "伴奏", "演奏", "karaoke", "卡拉", "instrumental", "remix", "dj",
             "翻唱", "cover", "demo", "純音樂", "钢琴", "鋼琴", "鈴聲", "片段", "現場", "现场", "改編", "改编"]


def norm(s):
    return re.sub(r"[\s\-_.·—,，。！!？?（）()\[\]【】《》'\"’“”/&+]", "", s or "").lower()


def get(url, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read()
        except Exception as e:
            if i == retries - 1:
                raise
            time.sleep(1.2 * (i + 1))


def search(term, country="tw", limit=25):
    q = urllib.parse.urlencode({"term": term, "media": "music", "entity": "song",
                                "limit": limit, "country": country})
    data = json.loads(get("https://itunes.apple.com/search?" + q).decode("utf-8"))
    return data.get("results", [])


def artist_ok(res_artist, aliases):
    a = norm(res_artist)
    return any(norm(x) in a for x in aliases)


def pick(title_trad, artist_trad, aliases):
    nt = norm(title_trad)
    cands = []
    for term in (f"{title_trad} {artist_trad}", title_trad):
        try:
            rs = search(term)
        except Exception:
            rs = []
        for r in rs:
            if not artist_ok(r.get("artistName", ""), aliases):
                continue
            tn = norm(r.get("trackName", ""))
            if not (tn == nt or tn.startswith(nt)):
                continue
            cands.append(r)
        if any(
            not any(b in (x.get("trackName", "") + " " + x.get("collectionName", "")).lower() for b in TRACK_BAD)
            and not any(b in x.get("collectionName", "").lower() for b in BAD_WORDS)
            for x in cands
        ):
            break
        time.sleep(0.3)

    def strict(r):
        blob = (r.get("trackName", "") + " " + r.get("collectionName", "")).lower()
        return not any(b in blob for b in TRACK_BAD) and not any(b in r.get("collectionName", "").lower() for b in BAD_WORDS)

    good = [c for c in cands if strict(c)]
    pool = good or cands
    if not pool:
        return None
    # 最早发行的正规录音室版本最可能是原版
    pool.sort(key=lambda r: r.get("releaseDate", "9999"))
    return pool[0]


def main():
    tasks = []
    for artist_s, aliases, songs in CATALOG:
        for title_s, title_t in songs:
            tasks.append((artist_s, aliases, title_s, title_t))

    def work(t):
        artist_s, aliases, title_s, title_t = t
        try:
            return t, pick(title_t, aliases[0], aliases)
        except Exception as e:
            return t, {"__error": str(e)}

    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        for t, r in ex.map(work, tasks):
            results.append((t, r))

    out = []
    idx = 0
    for (artist_s, aliases, title_s, title_t), r in results:
        if not r or r.get("__error") or not r.get("previewUrl"):
            print("MISS", artist_s, title_s, (r or {}).get("__error", "no match"))
            continue
        idx += 1
        sid = f"s{idx:03d}"
        ext = ".m4a" if ".m4a" in r["previewUrl"] else ".mp3"
        fname = sid + ext
        path = os.path.join(AUDIO_DIR, fname)
        if not os.path.exists(path):
            try:
                with open(path, "wb") as f:
                    f.write(get(r["previewUrl"]))
            except Exception as e:
                print("DLFAIL", artist_s, title_s, e)
                continue
        year = (r.get("releaseDate") or "")[:4]
        out.append({
            "id": sid,
            "title": title_s,
            "aliases": sorted({title_t, title_s, r.get("trackName", "").strip()} - {title_s}),
            "artist": artist_s,
            "album": r.get("collectionName", ""),
            "year": year,
            "file": "audio/" + fname,
            "bytes": os.path.getsize(path),
            "matched": f'{r.get("artistName")} / {r.get("trackName")} / {r.get("collectionName")}',
            "ms": r.get("trackTimeMillis"),
        })
        print(f'OK  {sid} {artist_s} - {title_s} <= {r.get("artistName")} / {r.get("trackName")} / {r.get("collectionName")} ({year})')
        time.sleep(0.15)

    with open(os.path.join(ROOT, "tools", "songs_raw.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"\nTOTAL {len(out)} / {len(tasks)}  files={len(os.listdir(AUDIO_DIR))}")

if __name__ == "__main__":
    main()
