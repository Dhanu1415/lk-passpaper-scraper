# LK PassPaper Super Scraper 🇱🇰⚡

ලංකාවේ pass paper sites ඔක්කොම එකතු කරලා, PDF links speed එකට හොයලා,
index කරලා, search කරලා, parallel download කරන scraper එක.
**pip install මුකුත් ඕනේ නෑ** — Python 3 විතරයි (stdlib only).

## Sites (sites.json එකෙන් තව add කරන්න පුළුවන්)
GovDoc · Exam1st · PACE Institute · Notes.lk · pastpapersLK ·
PastPapersClub · PaperMaster · Learnster · StudyBank (public pages only)

## Use කරන විදිය
```bash
# 1) Sites ඔක්කොම crawl කරලා PDF index එක හදන්න (parallel, sitemap-first = speed)
python3 passpaper.py crawl --pages 300

# එක site එකක් විතරක් / query එකක් එක්ක
python3 passpaper.py crawl --site govdoc --pages 500 --query "science"

# 2) Index එකේ search
python3 passpaper.py search "2024 science sinhala"

# 3) PDF parallel download (resume support ඇතුව)
python3 passpaper.py download "2024 science" --limit 20 --workers 16

python3 passpaper.py sites
```

## Speed tricks
- Sitemap-first discovery (page-by-page යන්නෙ නැතුව කෙලින්ම paper pages)
- Sites 8ක් එකවර + site එක ඇතුළේ pages 24ක් එකවර (ThreadPool)
- SQLite index — ආයෙ crawl නොකර search/download
- Download: 16 parallel + `.part` resume + already-downloaded skip
- Google Drive PDF linksත් අල්ලනවා

## Notes
- robots.txt respect කරනවා (අවශ්‍ය නම් `--no-robots`)
- Paid/login පිටු scrape කරන්නේ නෑ, public PDF links විතරයි
- Papers වල copyright අයිතිකරුවන්ටයි — personal study වලට use කරන්න
