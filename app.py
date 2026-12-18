#!/usr/bin/env python3
"""Web UI + API for LK PassPaper (Heroku-ready, stdlib only)."""
import json, os, threading, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import passpaper as pp
import news as nw

STATE = {"crawling": False, "log": []}
INDEX = []          # in-RAM index = instant search
SEARCH_CACHE = {}   # query -> response
PDF_CACHE = {}      # url -> bytes (LRU-ish, capped)
def load_index():
    global INDEX
    try: INDEX = pp.db().execute("SELECT url,title,source FROM papers").fetchall()
    except Exception: INDEX = []
    SEARCH_CACHE.clear()
    return len(INDEX)

def run_crawl(pages):
    STATE["crawling"] = True; STATE["log"] = ["crawl started"]
    class A: pass
    a = A(); a.pages = pages; a.query = ""; a.site = ""; a.respect_robots = False
    try: pp.cmd_crawl(a); load_index(); STATE["log"].append("done")
    except Exception as e: STATE["log"].append(f"error: {e}")
    STATE["crawling"] = False


import re as _re
GENERIC = {"download","click here","here","pdf","view","open","get","file",""}
def clean_title(title, url):
    t = (title or "").strip()
    if t.lower() in GENERIC or len(t) < 4:
        name = urllib.parse.unquote(url.rstrip("/").split("/")[-1])
        name = _re.sub(r"\.(pdf|PDF)$", "", name)
        # papermaster api slug is in path segment before /download/
        m = _re.search(r"/papers/([^/]+)/download/", url)
        if m: name = m.group(1)
        t = name
    t = _re.sub(r"\.pdf$", "", t, flags=_re.I)
    t = _re.sub(r"[_\-]+", " ", t)
    t = _re.sub(r"\s+", " ", t).strip()
    t = _re.sub(r"\b(\d{4})\s*(al|ol)\b", lambda m: f"{m.group(1)} {m.group(2).upper()}", t, flags=_re.I)
    t = _re.sub(r"\b(al|ol)\b", lambda m: m.group(1).upper(), t, flags=_re.I)
    t = _re.sub(r"\bict\b", "ICT", t, flags=_re.I)
    return t.title().replace("Al ", "A/L ").replace("Ol ", "O/L ").replace("Ict", "ICT")
def describe(title, source):
    y = _re.search(r"(19|20)\d{2}", title)
    med = next((m for m in ("Sinhala","Tamil","English") if m.lower() in title.lower()), "")
    exam = "A/L" if "A/L" in title else "O/L" if "O/L" in title else ""
    bits = [b for b in [exam, y.group(0) if y else "", med + " Medium" if med else "", "Past Paper"] if b]
    return " · ".join(bits) + f" — {source}"
def cover_url(title, source):
    return "/api/cover?title=" + urllib.parse.quote(title) + "&source=" + urllib.parse.quote(source)

PAGE = """<!doctype html><html lang="si"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LK PassPaper</title><style>
body{font-family:system-ui;background:#0f172a;color:#e2e8f0;margin:0;padding:24px}
h1{color:#facc15}input,button{padding:12px;border-radius:10px;border:0;font-size:16px}
input{width:min(560px,80%)}button{background:#facc15;font-weight:700;cursor:pointer}
a{color:#93c5fd}.card{background:#1e293b;padding:14px;border-radius:12px;margin:10px 0}
small{color:#94a3b8}</style></head><body>
<h1>🇱🇰 LK PassPaper</h1><p>ශ්‍රී ලංකා pass papers — එක search එකෙන් PDF එක ගන්න.</p>
<input id=q placeholder="2024 science sinhala" onkeydown="if(event.key=='Enter')go()">
<button onclick="go()">Search</button>
<button onclick="crawl()">⟳ Crawl sites</button> <span id=st></span>
<div id=r></div><script>
async function go(){let q=document.getElementById('q').value;
 let d=await(await fetch('/api/search?q='+encodeURIComponent(q))).json();
 document.getElementById('r').innerHTML=d.results.map(x=>
 `<div class=card><b>${x.title||x.url}</b><br><small>${x.source}</small><br>
 <a href="${x.url}" target=_blank>PDF open / download</a></div>`).join('')
 ||'<p>No results — මුලින් Crawl කරන්න.</p>'}
async function crawl(){await fetch('/api/crawl?pages=200',{method:'POST'});
 document.getElementById('st').textContent='crawling… ටිකක් ඉන්න'}
</script></body></html>"""

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send_json(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == "/":
            b = PAGE.encode(); self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        elif u.path == "/api/search":
            query = q.get("q", [""])[0].lower()
            if query in SEARCH_CACHE: return self.send_json(SEARCH_CACHE[query])
            if not INDEX: load_index()
            words = query.split()
            hits = []
            for r in INDEX:
                if not all(w in (r[0] + " " + r[1]).lower() for w in words): continue
                title = clean_title(r[1], r[0])
                cov = "https://lk-passpaper-54fd036610a7.herokuapp.com" + cover_url(title, r[2])
                hits.append({"url": r[0], "pdfUrl": r[0], "title": title, "name": title,
                             "fileName": title + ".pdf", "description": describe(title, r[2]),
                             "source": r[2], "cover": cov, "image": cov, "thumbnail": cov})
                if len(hits) >= 100: break
            out = {"status": bool(hits), "count": len(hits), "result": hits, "results": hits}
            if len(SEARCH_CACHE) < 500: SEARCH_CACHE[query] = out
            self.send_json(out)
        elif u.path == "/api/status":
            con = pp.db(); n = con.execute("SELECT COUNT(*) FROM papers").fetchone()[0]
            self.send_json({"indexed": n, **STATE})
        elif u.path in ("/api/download", "/api/paper"):
            self.handle_download(u, q)
        elif u.path == "/api/cover":
            title = q.get("title", ["Past Paper"])[0][:90]
            source = q.get("source", ["LK PassPaper"])[0][:40]
            try:
                from PIL import Image, ImageDraw, ImageFont
                import io
                img = Image.new("RGB", (800, 800), (15, 23, 42))
                d = ImageDraw.Draw(img)
                for y in range(800):
                    d.line([(0, y), (800, y)], fill=(15 + y // 8, 23 + y // 20, 42))
                d.rounded_rectangle([40, 40, 760, 760], 24, outline=(250, 204, 21), width=6)
                try: big = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 46)
                except Exception: big = ImageFont.load_default()
                try: small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 32)
                except Exception: small = ImageFont.load_default()
                words, lines, cur = title.split(), [], ""
                for w in words:
                    if len(cur + " " + w) > 24: lines.append(cur); cur = w
                    else: cur = (cur + " " + w).strip()
                if cur: lines.append(cur)
                y = 280
                for l in lines[:5]:
                    d.text((400, y), l, font=big, fill=(255, 255, 255), anchor="mm"); y += 58
                d.text((400, 660), source, font=small, fill=(250, 204, 21), anchor="mm")
                d.text((400, 710), "LK PassPaper", font=small, fill=(226, 232, 240), anchor="mm")
                buf = io.BytesIO(); img.save(buf, "PNG"); b = buf.getvalue(); ctype = "image/png"
            except Exception:
                b = b""; ctype = "image/png"
            self.send_response(200); self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "public, max-age=86400")
            self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        elif u.path == "/api/news":
            limit = min(int(q.get("limit", ["20"])[0] or 20), 100)
            query = q.get("q", [""])[0]
            if not nw._cache["data"]:
                threading.Thread(target=lambda: nw.get_news(100), daemon=True).start()
                data = nw.get_news(limit, query, lang=q.get("lang", ["si"])[0])
            else:
                data = nw.get_news(limit, query, lang=q.get("lang", ["si"])[0])
            for d in data:
                if d.get("image"):
                    d["imageProxy"] = "https://lk-passpaper-54fd036610a7.herokuapp.com/api/image?url=" + urllib.parse.quote(d["image"], safe="")
            self.send_json({"status": bool(data), "count": len(data), "result": data, "results": data})
        elif u.path == "/api/image":
            url = q.get("url", [""])[0]
            try:
                req = urllib.request.Request(urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%"), headers={"User-Agent": pp.UA})
                with urllib.request.urlopen(req, timeout=20) as r: raw = r.read(8_000_000)
                from PIL import Image
                import io
                img = Image.open(io.BytesIO(raw)).convert("RGB")
                if img.width > 1280: img = img.resize((1280, int(img.height * 1280 / img.width)))
                buf = io.BytesIO(); img.save(buf, "JPEG", quality=85); b = buf.getvalue()
                self.send_response(200); self.send_header("Content-Type", "image/jpeg")
                self.send_header("Cache-Control", "public, max-age=86400")
                self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
            except Exception as e:
                self.send_json({"error": str(e)})
        elif u.path == "/api/sites":
            self.send_json({"sites": pp.load_sites()})
        else:
            self.send_response(404); self.end_headers()
    def handle_download(self, u, q):
        url = q.get("url", [""])[0]
        if not url:  # search best match
            words = q.get("q", [""])[0].lower().split()
            if not INDEX: load_index()
            rows = [(r[0], r[1]) for r in INDEX]
            hits = [r for r in rows if all(w in (r[0]+" "+r[1]).lower() for w in words)]
            hits.sort(key=lambda r: -sum(w in r[1].lower() for w in words))
            if not hits: return self.send_json({"error": "no paper found", "q": q.get("q",[""])[0]})
            url = hits[0][0]
        if not url.startswith(("http://", "https://")):
            return self.send_json({"error": "bad url"})
        try:
            if url in PDF_CACHE:
                data = PDF_CACHE[url]
            else:
                req = urllib.request.Request(urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%"), headers={"User-Agent": pp.UA})
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = r.read()
                if sum(len(v) for v in PDF_CACHE.values()) < 80_000_000:
                    PDF_CACHE[url] = data
            name = urllib.parse.unquote(url.rstrip("/").split("/")[-1]) or "paper.pdf"
            if not name.lower().endswith(".pdf"): name += ".pdf"
            self.send_response(200)
            self.send_header("Content-Type", "application/pdf")
            self.send_header("Content-Disposition", f'attachment; filename="{name}"')
            self.send_header("Content-Length", str(len(data))); self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_json({"error": str(e), "url": url})
    def do_POST(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == "/api/crawl" and not STATE["crawling"]:
            pages = min(int(q.get("pages", ["200"])[0]), 1000)
            threading.Thread(target=run_crawl, args=(pages,), daemon=True).start()
            self.send_json({"started": True, "pages_per_site": pages})
        else:
            self.send_json({"started": False, "crawling": STATE["crawling"]})

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    threading.Thread(target=lambda: nw.get_news(100), daemon=True).start()  # warm news cache
    try:
        if load_index() == 0:
            threading.Thread(target=run_crawl, args=(200,), daemon=True).start()
    except Exception: pass
    print(f"LK PassPaper on :{port}")
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
