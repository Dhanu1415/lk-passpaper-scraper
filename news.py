#!/usr/bin/env python3
"""LK News scraper — single file. All Sri Lanka news sites, parallel + cache.
Endpoint data: title, description, original image, source, time (no link needed)."""
import concurrent.futures as cf, html, re, threading, time, urllib.request, urllib.parse
from html.parser import HTMLParser

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
SITES = [
    ("Newsfirst Sinhala", "https://sinhala.newsfirst.lk/"),
    ("Ada Derana Sinhala", "https://sinhala.adaderana.lk/"),
    ("Hiru News", "https://www.hirunews.lk/"),
    ("Lankadeepa", "https://www.lankadeepa.lk/"), ("Ada", "https://www.ada.lk/"),
    ("Divaina", "https://www.divaina.lk/"), ("Aruna", "https://www.aruna.lk/"),
    ("Sri Lanka Mirror Sinhala", "https://sinhala.srilankamirror.com/"),
    ("BBC Sinhala", "https://www.bbc.com/sinhala"),
    ("Ada Derana", "https://www.adaderana.lk/"), ("Hiru News", "https://www.hirunews.lk/"),
    ("Newsfirst", "https://www.newsfirst.lk/"), ("Ada", "https://www.ada.lk/"),
    ("Lankadeepa", "https://www.lankadeepa.lk/"), ("Divaina", "https://www.divaina.lk/"),
    ("Mawbima", "https://mawbima.lk/"), ("Aruna", "https://www.aruna.lk/"),
    ("Dinamina", "https://www.dinamina.lk/"), ("Daily Mirror", "https://www.dailymirror.lk/"),
    ("Daily News", "https://www.dailynews.lk/"), ("Sunday Observer", "https://www.sundayobserver.lk/"),
    ("The Island", "https://island.lk/"), ("Ceylon Today", "https://ceylontoday.lk/"),
    ("EconomyNext", "https://economynext.com/"), ("Newswire", "https://www.newswire.lk/"),
    ("ColomboPage", "https://www.colombopage.com/"), ("LankaTruth", "https://www.lankatruth.com/"),
    ("Virakesari", "https://www.virakesari.lk/"), ("Thinakkural", "https://thinakkural.lk/"),
    ("Sri Lanka Mirror", "https://srilankamirror.com/"), ("LankaCNews", "https://lankacnews.com/"),
    ("Neth News", "https://nethnews.lk/"), ("Gossip Lanka", "https://www.gossiplanka.com/"),
]
_cache = {"at": 0, "data": []}
TTL = 300  # 5 min cache; stale data is served instantly while a refresh runs behind it
_refresh_lock = threading.Lock()

def _trim_body(text, limit=3500):
    if len(text) <= limit: return text
    cut = text[:limit]
    para = cut.rfind("\n\n")
    if para > limit * 0.5: return cut[:para].rstrip()
    return cut.rsplit(" ", 1)[0].rstrip() + "…"

def fetch(url, timeout=10, max_bytes=1_500_000):
    url = urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "si,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.geturl(), r.read(max_bytes).decode("utf-8", "ignore")

class Meta(HTMLParser):
    def __init__(self):
        super().__init__(); self.m = {}; self.links = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            k = a.get("property") or a.get("name") or ""
            if k and a.get("content"): self.m[k.lower()] = html.unescape(a["content"]).strip()
        elif tag == "a" and a.get("href"):
            self.links.append(a["href"])
        elif tag == "title":
            self.m["_title_tag"] = True
        elif tag == "h1" and "h1" not in self.m:
            self.m["_h1"] = True
        elif tag == "img" and "img" not in self.m:
            src = a.get("src") or a.get("data-src") or ""
            if src and not re.search(r"(logo|icon|sprite|avatar|banner|ads?)", src, re.I):
                self.m["img"] = src
    def handle_data(self, data):
        if self.m.get("_title_tag") and data.strip():
            self.m["title"] = html.unescape(data).strip(); self.m["_title_tag"] = False
        if self.m.get("_h1") and data.strip():
            self.m["h1"] = html.unescape(data).strip(); self.m["_h1"] = False

def article_links(base, body):
    p = Meta(); p.feed(body)
    host = urllib.parse.urlparse(base).netloc
    out, seen = [], set()
    for href in p.links + re.findall(r'/(?:news)/\d{4,}', body):
        u = urllib.parse.urljoin(base, html.unescape(href)).split("#")[0]
        if urllib.parse.urlparse(u).netloc != host: continue
        path = urllib.parse.urlparse(u).path
        # article-like: long slug or numeric id, skip category/tag pages
        if re.search(r"/(category|tag|author|page|about|contact|privacy|cartoons|ruusara)/", path): continue
        if (len(path) > 25 and (path.count("-") >= 2 or re.search(r"/\d{4,}", path))) or re.fullmatch(r"/news/\d+", path):
            if u not in seen: seen.add(u); out.append(u)
    return out

def scrape_article(url, source):
    try:
        _, body = fetch(url, timeout=10)
    except Exception:
        return None
    p = Meta(); p.feed(body); m = p.m
    title = m.get("og:title") or m.get("twitter:title") or m.get("h1") or m.get("title") or ""
    desc = m.get("og:description") or m.get("description") or m.get("twitter:description") or ""
    img = m.get("og:image") or m.get("twitter:image") or m.get("img") or ""
    if img: img = urllib.parse.urljoin(url, img)
    title = re.sub(r"\s+", " ", title).strip()
    desc = re.sub(r"\s+", " ", desc).strip()[:600]
    if len(title) < 15: return None
    if re.search(r"(breaking news|online news|home page|24 hours online)", title, re.I): return None
    clean_body = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", body, flags=re.S | re.I)
    paras = re.findall(r"<p[^>]*>(.*?)</p>", clean_body, re.S | re.I)
    clean = []
    for para in paras:
        t = re.sub(r"<[^>]+>", " ", para)
        t = re.sub(r"\s+", " ", html.unescape(t)).strip()
        if (len(t) > 60 and t not in clean and t.count("·") < 3
                and len(re.findall(r"[\u0D80-\u0DFF]", t)) > len(t) * 0.25
                and "external website" not in t and t.count("News /") < 2
                and "ජනප්‍රිය පුවත්" not in t and "නවතම" not in t[:20]
                and not re.search(r"(Contact Us|About Us|Archive|Copyright|Follow .* on:|Tel \+94|@derana|Macroentertainment|All rights reserved|Home උණුසුම්|position:|snow-container|function\s*\(|document\.|-->|Search -->|Obituaries)", t)
                and t.count("{") == 0 and t.count(";") < 4 and "All rights" not in t and "©" not in t):
            clean.append(t)
    kept = []
    for para in clean:
        if "|" in para[-30:] or re.search(r"(අදාළ පුවත්|Related|තවත් පුවත්|වැඩිදුර කියවන්න)", para): break
        if kept and len(para) < 90 and not para.rstrip().endswith((".", "!", "?", "ය", "ි", "ේ")): break
        if kept and len(para) < 140 and "." not in para: break
        kept.append(para)
    full = _trim_body("\n\n".join(kept))
    if len(full) < 120:  # body in divs (e.g. Hiru): take longest Sinhala text blocks
        text = re.sub(r"<[^>]+>", "\n", clean_body)
        blocks = [re.sub(r"\s+", " ", html.unescape(b)).strip() for b in text.split("\n")]
        blocks = [b for b in blocks if len(b) > 80 and re.search(r"[\u0D80-\u0DFF]", b)
                  and not re.search(r"(Contact|Copyright|All rights|Search|Home Local|Obituaries|Number One News Portal)", b)]
        if blocks:
            kept2 = []
            for b in dict.fromkeys(blocks):
                if "|" in b[-30:]: break
                if kept2 and len(b) < 140 and "." not in b: break
                kept2.append(b)
            full = _trim_body("\n\n".join(kept2))

    # keep only paragraphs related to this article (title/description anchor)
    def _words(t): return set(re.findall(r"[\u0D80-\u0DFF]{3,}|[A-Za-z]{4,}", t))
    anchor_words = _words(title + " " + desc)
    if anchor_words and full:
        paras2 = full.split("\n\n")
        scored = [(len(_words(x) & anchor_words), x) for x in paras2]
        start = next((i for i, (sc, _) in enumerate(scored) if sc >= 2), 0)
        kept3 = []
        for sc, x in scored[start:]:
            if kept3 and sc == 0 and len(x) < 160: break
            if re.search(r'"[^"]{10,}"\s*-\s*ඇමති', x) and sc < 2: break
            kept3.append(x)
        if kept3: full = "\n\n".join(dict.fromkeys(kept3))[:3500]
    when = m.get("article:published_time", "") or m.get("datepublished", "")
    if not when:
        dm = re.search(r"(20\d{2})[-/](\d{1,2})[-/](\d{1,2})", body)
        if dm: when = f"{dm.group(1)}-{int(dm.group(2)):02d}-{int(dm.group(3)):02d}"
    return {"title": title, "description": desc, "body": full or desc, "image": img, "cover": img,
            "source": source, "time": when, "date": when[:10] or __import__("datetime").date.today().isoformat()}

def scrape_hiru(per_site=6):
    try:
        _, idx = fetch("https://www.hirunews.lk/sitemap.xml", timeout=12, max_bytes=400_000)
        chunks = re.findall(r"sinhala-(\d+)\.xml", idx)
        if not chunks: return []
        _, body = fetch(f"https://www.hirunews.lk/sitemaps/sinhala-{max(map(int,chunks))}.xml", timeout=12, max_bytes=2_000_000)
        urls = [u for u in re.findall(r"<loc>([^<]+)</loc>", body) if re.search(r"/\d{5,}/", u)][-per_site*2:]
        out = []
        with cf.ThreadPoolExecutor(max_workers=8) as ex:
            for item in ex.map(lambda u: scrape_article(u, "Hiru News"), reversed(urls)):
                if item and item["image"] and re.search(r"[\u0D80-\u0DFF]", item["title"]):
                    item["description"] = item["description"].replace(". Most visited website in Sri Lanka.", "")
                    out.append(item)
                    if len(out) >= per_site: break
        return out
    except Exception:
        return []

def scrape_site(name, base, per_site=6):
    if "hirunews" in base: return scrape_hiru(per_site)
    try:
        final, body = fetch(base, timeout=12)
    except Exception:
        return []
    links = article_links(final, body)[:per_site * 2]
    out = []
    with cf.ThreadPoolExecutor(max_workers=8) as ex:
        for item in ex.map(lambda u: scrape_article(u, name), links):
            if item and item["image"]:
                out.append(item)
                if len(out) >= per_site: break
    return out

def _refresh():
    if not _refresh_lock.acquire(blocking=False): return
    try:
        items, seen, seen_urls = [], set(), set()
        sites = [(n, u) for n, u in SITES if not (u in seen_urls or seen_urls.add(u))]
        with cf.ThreadPoolExecutor(max_workers=24) as ex:
            futs = [ex.submit(scrape_site, n, u) for n, u in sites]
            for f in cf.as_completed(futs):
                try:
                    for it in f.result():
                        key = it["title"].lower()[:80]
                        if key not in seen: seen.add(key); items.append(it)
                except Exception: pass
        items.sort(key=lambda x: x["time"], reverse=True)
        if items: _cache.update(at=time.time(), data=items)
    finally:
        _refresh_lock.release()


LK_DOMAINS = ["hirunews.lk","adaderana.lk","newsfirst.lk","lankadeepa.lk","ada.lk","divaina.lk",
              "aruna.lk","srilankamirror.com","lankacnews.com","gossiplanka.com","mawbima.lk","dinamina.lk"]
def search_news(query, limit=20):
    q = query.lower().replace("resalt", "results")
    url = "https://news.google.com/rss/search?q=" + urllib.parse.quote(q + " Sri Lanka") + "&hl=en&gl=LK&ceid=LK:en"
    try:
        _, body = fetch(url, timeout=12, max_bytes=2_000_000)
    except Exception:
        return []
    out = []
    for it in re.findall(r"<item>(.*?)</item>", body, re.S)[:limit]:
        title = html.unescape(re.search(r"<title>([^<]+)</title>", it).group(1))
        source = html.unescape(re.search(r'<source[^>]*>([^<]+)</source>', it).group(1)) if "<source" in it else "LK News"
        title = re.sub(r"\s*-\s*" + re.escape(source) + r"$", "", title)
        pub = re.search(r"<pubDate>([^<]+)</pubDate>", it)
        date = ""
        if pub:
            try:
                from email.utils import parsedate_to_datetime
                date = parsedate_to_datetime(pub.group(1)).date().isoformat()
            except Exception: pass
        cover = "https://lk-passpaper-54fd036610a7.herokuapp.com/api/cover?title=" + urllib.parse.quote(title) + "&source=" + urllib.parse.quote(source)
        out.append({"title": title, "description": title, "body": title, "image": cover,
                    "cover": cover, "source": source, "time": date, "date": date})
    return out

def get_news(limit=50, query="", force=False, lang="si"):
    stale = time.time() - _cache["at"] > TTL
    if force or not _cache["data"]:
        _refresh()  # nothing to serve yet, so this first call waits
    elif stale:
        # Serve the cached news instantly; refresh behind it so no bot user
        # waits ~14s for a cold scrape every time the 5-minute cache expires.
        threading.Thread(target=_refresh, daemon=True).start()
    data = _cache["data"]
    if lang == "si":
        data = [d for d in data if re.search(r"[\u0D80-\u0DFF]", d["title"])]
    elif lang == "en":
        data = [d for d in data if not re.search(r"[\u0D80-\u0DFF]", d["title"])]
    if query:
        words = query.lower().split()
        by_source = [d for d in data if query in d["source"].lower()]
        hits = by_source or [d for d in data if all(w in (d["title"] + " " + d["description"] + " " + d["source"]).lower() for w in words)]
        if not by_source:
            found = search_news(query, limit)
            data = found or hits or data
        else:
            data = hits
    return data[:limit]

if __name__ == "__main__":
    import json, sys
    t0 = time.time(); news = get_news(20, " ".join(sys.argv[1:]))
    print(json.dumps({"count": len(news), "seconds": round(time.time() - t0, 1), "result": news},
                     ensure_ascii=False, indent=1))
