# LK API on Cloudflare Workers

Live: https://lk-api.devofc.workers.dev
Endpoints: /api/news, /api/search, /api/paper, /api/download, /api/cover, /api/image, /api/status
Deploy: bundle worker.js+index.json with esbuild, upload via Workers API (KV binding CACHE for news cache).
