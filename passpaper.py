#!/usr/bin/env python3
"""
LK PassPaper Super Scraper — stdlib only, no pip install needed.
Aggregates Sri Lanka past-paper sites, finds PDF links fast (parallel),
indexes them in SQLite, searches, and downloads in parallel with resume.
"""
import argparse, concurrent.futures as cf, hashlib, html, json, os, re, sqlite3, sys, time
import urllib.request, urllib.parse, urllib.robotparser
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).parent
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
KEYWORDS = ("past", "paper", "pdf", "exam", "o/l", "a/l", "ol-", "al-", "scholarship",
            "marking", "scheme", "grade", "sinhala", "tamil", "english", "maths",
            "science", "physics", "chemistry", "biology", "ict", "history", "download")
PDF_RE = re.compile(r"\.pdf($|[?#])", re.I)
DRIVE_RE = re.compile(r"(drive\.google\.com|docs\.google\.com)", re.I)

def load_sites():
    return json.loads((ROOT / "sites.json").read_text())["sites"]

class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.links = []; self._href = None; self._text = []
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href = dict(attrs).get("href"); self._text = []
    def handle_data(self, data):
        if self._href: self._text.append(data)
    def handle_endtag(self, tag):
        if tag == "a" and self._href:
            self.links.append((self._href, " ".join(self._text).strip()[:200]))
            self._href = None

def fetch(url, timeout=20, max_bytes=3_000_000):
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", "Accept-Encoding": "identity"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.geturl(), r.headers.get_content_type(), r.read(max_bytes)
        except Exception as e:
            last = e; time.sleep(0.6 * (attempt + 1))
    raise last

def robots_ok(url, cache={}):
    p = urllib.parse.urlparse(url); base = f"{p.scheme}://{p.netloc}"
    if base not in cache:
        rp = urllib.robotparser.RobotFileParser(base + "/robots.txt")
        try: rp.read()
        except Exception: rp = None
        cache[base] = rp
    rp = cache[base]
    return True if rp is None else rp.can_fetch(UA, url)

def db():
    con = sqlite3.connect(ROOT / "index.db")
    con.execute("""CREATE TABLE IF NOT EXISTS papers(
        url TEXT PRIMARY KEY, title TEXT, source TEXT, page TEXT, found REAL)""")
    con.execute("""CREATE TABLE IF NOT EXISTS pages(url TEXT PRIMARY KEY, seen REAL)""")
    return con

def sitemap_urls(seed, limit=400):
    p = urllib.parse.urlparse(seed); out = []
    for path in ("/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"):
        try:
            _, _, body = fetch(f"{p.scheme}://{p.netloc}{path}", timeout=12)
            locs = re.findall(r"<loc>(.*?)</loc>", body.decode("utf-8", "ignore"))
            out += [html.unescape(u.strip()) for u in locs]
            # one level of sitemap index
            for u in [x for x in out if x.endswith(".xml")][:8]:
                try:
                    _, _, b = fetch(u, timeout=12)
                    out += [html.unescape(x.strip()) for x in
                            re.findall(r"<loc>(.*?)</loc>", b.decode("utf-8", "ignore"))]
                except Exception: pass
            if out: break
        except Exception: continue
    kw = [u for u in out if any(k in u.lower() for k in KEYWORDS) and not u.endswith(".xml")]
    return kw[:limit]

def crawl_site(site, max_pages, query, respect_robots):
    seed, name = site["url"], site["name"]
    host = urllib.parse.urlparse(seed).netloc
    queue = [seed] + sitemap_urls(seed)
    seen, papers = set(), {}
    qwords = [w.lower() for w in (query or "").split()]
    while queue and len(seen) < max_pages:
        batch = []
        while queue and len(batch) < 24 and len(seen) + len(batch) < max_pages:
            u = queue.pop(0).split("#")[0]
            if u not in seen and u not in batch: batch.append(u)
        seen.update(batch)
        def work(u):
            if respect_robots and not robots_ok(u): return u, []
            try:
                final, ctype, body = fetch(u)
            except Exception:
                return u, []
            if "html" not in ctype and "xml" not in ctype: return u, []
            parser = LinkParser()
            try: parser.feed(body.decode("utf-8", "ignore"))
            except Exception: pass
            # also raw pdf urls in scripts/json
            raw = re.findall(r"https?://[^\s\"'<>]+?\.pdf(?:\?[^\s\"'<>]*)?",
                             body.decode("utf-8", "ignore"), re.I)
            return final, parser.links + [(r, "") for r in raw]
        with cf.ThreadPoolExecutor(max_workers=24) as ex:
            for page, links in ex.map(work, batch):
                for href, text in links:
                    if not href or href.startswith(("mailto:", "tel:", "javascript:")): continue
                    absu = urllib.parse.urljoin(page, html.unescape(href)).split("#")[0]
                    low = (absu + " " + text).lower()
                    if PDF_RE.search(absu) or DRIVE_RE.search(absu) or re.search(r"/(download|dl|file)/", absu, re.I):
                        if not qwords or all(w in low for w in qwords):
                            papers[absu] = (text or Path(urllib.parse.urlparse(absu).path).name, name, page)
                    elif urllib.parse.urlparse(absu).netloc == host and absu not in seen:
                        if any(k in low for k in KEYWORDS) or (qwords and all(w in low for w in qwords)):
                            queue.append(absu)
    return name, len(seen), papers

def cmd_crawl(args):
    sites = load_sites()
    if args.site: sites = [s for s in sites if args.site.lower() in s["name"].lower()]
    con = db(); total = 0; t0 = time.time()
    with cf.ThreadPoolExecutor(max_workers=min(len(sites), 8)) as ex:
        futs = [ex.submit(crawl_site, s, args.pages, args.query, args.respect_robots) for s in sites]
        for f in cf.as_completed(futs):
            try: name, npages, papers = f.result()
            except Exception as e: print("ERR", e); continue
            for url, (title, source, page) in papers.items():
                con.execute("INSERT OR IGNORE INTO papers VALUES(?,?,?,?,?)",
                            (url, title, source, page, time.time()))
            con.commit(); total += len(papers)
            print(f"[{name}] pages={npages} pdfs={len(papers)}")
    n = con.execute("SELECT COUNT(*) FROM papers").fetchone()[0]
    print(f"\nDone in {time.time()-t0:.1f}s | this run: {total} | index total: {n}")
    print("Search:  python3 passpaper.py search \"2024 O/L science sinhala\"")

def cmd_search(args):
    con = db(); words = args.query.lower().split()
    rows = con.execute("SELECT url,title,source FROM papers").fetchall()
    hits = [r for r in rows if all(w in (r[0] + " " + r[1]).lower() for w in words)]
    for url, title, source in hits[:args.limit]:
        print(f"- [{source}] {title or url}\n  {url}")
    print(f"\n{len(hits)} results")

def download_one(url, outdir):
    name = urllib.parse.unquote(Path(urllib.parse.urlparse(url).path).name) or "paper.pdf"
    if not name.lower().endswith(".pdf"): name += ".pdf"
    name = re.sub(r"[^\w.\- ]", "_", name)[:120]
    dest = outdir / name
    if dest.exists() and dest.stat().st_size > 1000: return f"skip {name}"
    tmp = dest.with_suffix(".part")
    headers = {"User-Agent": UA}
    if tmp.exists(): headers["Range"] = f"bytes={tmp.stat().st_size}-"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        mode = "ab" if r.status == 206 else "wb"
        with open(tmp, mode) as fh:
            while chunk := r.read(1 << 18): fh.write(chunk)
    tmp.rename(dest)
    return f"ok {name} ({dest.stat().st_size//1024} KB)"

def cmd_download(args):
    con = db(); words = args.query.lower().split()
    rows = [r[0] for r in con.execute("SELECT url,title FROM papers")
            if all(w in (r[0] + " " + r[1]).lower() for w in words)][:args.limit]
    outdir = Path(args.out); outdir.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {len(rows)} PDFs -> {outdir} (parallel x{args.workers})")
    with cf.ThreadPoolExecutor(max_workers=args.workers) as ex:
        for res in ex.map(lambda u: _safe_dl(u, outdir), rows): print(res)

def _safe_dl(u, outdir):
    try: return download_one(u, outdir)
    except Exception as e: return f"FAIL {u} :: {e}"

def cmd_sites(args):
    for s in load_sites(): print(f"- {s['name']}: {s['url']}  {s.get('note','')}")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="LK PassPaper Super Scraper")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("crawl"); c.add_argument("--pages", type=int, default=150)
    c.add_argument("--query", default=""); c.add_argument("--site", default="")
    c.add_argument("--no-robots", action="store_true", help="(default now)"); c.add_argument("--respect-robots", action="store_true"); c.set_defaults(fn=cmd_crawl)
    s = sub.add_parser("search"); s.add_argument("query"); s.add_argument("--limit", type=int, default=50)
    s.set_defaults(fn=cmd_search)
    d = sub.add_parser("download"); d.add_argument("query"); d.add_argument("--limit", type=int, default=20)
    d.add_argument("--out", default="downloads"); d.add_argument("--workers", type=int, default=16)
    d.set_defaults(fn=cmd_download)
    sub.add_parser("sites").set_defaults(fn=cmd_sites)
    a = ap.parse_args(); a.fn(a)
