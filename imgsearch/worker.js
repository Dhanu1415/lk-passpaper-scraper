// LK Image Search API v4 — Bing + Yandex + Brave + DuckDuckGo + Openverse +
// Wikimedia Commons + Wallhaven + Qwant/Ecosia/Yahoo/Mojeek (best-effort).
// Google Custom Search JSON API is closed to new customers (403) — not used.
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const API_UA='LKImageSearch/4.0 (https://lk-img.devofc.workers.dev)';
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','access-control-allow-origin':'*','cache-control':'public,max-age=300'}});
const TIMEOUT=7000;
function f(url,opts={}){
  return fetch(url,{...opts,headers:{'user-agent':UA,'accept-language':'en-US',...(opts.headers||{})},signal:AbortSignal.timeout(TIMEOUT)});
}
const cleanTitle=(t,q)=>String(t||q).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g,' ').trim()||q;
const fileTitle=(u,q)=>{try{return decodeURIComponent(String(u).split('?')[0].split('/').pop()||q).replace(/\.(jpe?g|png|webp|gif|avif)$/i,'').replace(/[-_+]+/g,' ');}catch(e){return q;}};

async function bing(q,limit,safe,first=1){
  const adlt=safe==='off'?'off':safe==='strict'?'strict':'moderate';
  const r=await f(`https://www.bing.com/images/search?q=${encodeURIComponent(q)}&form=HDRSC2&first=${first}&adlt=${adlt}`);
  const h=await r.text();const out=[];
  const re=/class="iusc"[^>]*m="([^"]+)"/g;let m;
  while((m=re.exec(h))&&out.length<limit){
    try{const d=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&'));
      if(d.murl)out.push({title:cleanTitle(d.t,q),image:d.murl,thumbnail:d.turl||d.murl,source:'bing',page:d.purl||null,width:null,height:null,_md5:d.md5||null});}catch(e){}
  }
  return out;
}
async function yandex(q,limit,safe,page=0){
  const fam=safe==='off'?'no':'yes';
  const r=await f(`https://yandex.com/images/search?text=${encodeURIComponent(q)}&family=${fam}&p=${page}`);
  const h=(await r.text()).replace(/&quot;/g,'"').replace(/\\u002F/g,'/').replace(/&amp;/g,'&');
  const out=[];
  // Rich items: thumb, alt, origWidth/Height, origUrl, snippet{title,url}
  const re=/"image":"(\/\/avatars\.mds\.yandex\.net[^"]*)"[^}]*?"alt":"([^"]*)","width":\d+,"height":\d+,"origWidth":(\d+),"origHeight":(\d+),"origUrl":"([^"]+)","snippet":\{"title":"([^"]*)","domain":"[^"]*","url":"([^"]*)"/g;
  let m;
  while((m=re.exec(h))&&out.length<limit){
    const img=m[5];if(!img.startsWith('http'))continue;
    out.push({title:cleanTitle(m[6]||m[2],q),image:img,thumbnail:'https:'+m[1],source:'yandex',page:m[7]||null,width:+m[3]||null,height:+m[4]||null});
  }
  if(!out.length){
    const re2=/"img_href":"([^"]+)"/g;
    while((m=re2.exec(h))&&out.length<limit){const u=m[1];if(u.startsWith('http'))out.push({title:fileTitle(u,q),image:u,thumbnail:u,source:'yandex',page:null,width:null,height:null});}
  }
  return out;
}
async function brave(q,limit,safe){
  const r=await f(`https://search.brave.com/images?q=${encodeURIComponent(q)}&safesearch=${safe==='off'?'off':safe}`);
  const h=await r.text();const out=[];const re=/https:\/\/imgs\.search\.brave\.com\/[^"'\s]+\/([A-Za-z0-9+/=_-]{20,})/g;let m;
  while((m=re.exec(h))&&out.length<limit){
    try{let b=m[1].replace(/-/g,'+').replace(/_/g,'/');while(b.length%4)b+='=';const orig=atob(b);
      if(orig.startsWith('http'))out.push({title:fileTitle(orig,q),image:orig,thumbnail:m[0],source:'brave',page:null,width:null,height:null});}catch(e){}
  }
  return out;
}
async function ddg(q,limit,safe){
  const kp=safe==='off'?'-2':safe==='strict'?'1':'-1';
  const r=await f(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images&kp=${kp}`);
  const h=await r.text();const vm=h.match(/vqd="([^"]+)"/)||h.match(/vqd=([\d-]+)/);
  if(!vm)return[];
  const r2=await f(`https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(q)}&vqd=${vm[1]}&f=,,,&p=1`,{headers:{referer:'https://duckduckgo.com/'}});
  const d=await r2.json();
  return (d.results||[]).slice(0,limit).map(x=>({title:cleanTitle(x.title,q),image:x.image,thumbnail:x.thumbnail||x.image,source:'duckduckgo',page:x.url||null,width:x.width||null,height:x.height||null}));
}
async function openverse(q,limit,safe){
  const r=await f(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${Math.min(limit,20)}&mature=${safe==='off'?'true':'false'}`,{headers:{'user-agent':API_UA}});
  if(!r.ok)return[];
  const d=await r.json();
  return (d.results||[]).map(x=>({title:cleanTitle(x.title,q),image:x.url,thumbnail:x.thumbnail||x.url,source:'openverse',page:x.foreign_landing_url||null,width:x.width||null,height:x.height||null}));
}
async function wikimedia(q,limit){
  const url=`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q+' filetype:bitmap')}&gsrnamespace=6&gsrlimit=${Math.min(limit,20)}&prop=imageinfo&iiprop=url%7Csize&iiurlwidth=400&format=json`;
  const r=await f(url,{headers:{'user-agent':API_UA}});
  if(!r.ok)return[];
  const d=await r.json();const pages=Object.values(d.query?.pages||{}).sort((a,b)=>(a.index||99)-(b.index||99));
  const out=[];
  for(const p of pages){const ii=p.imageinfo?.[0];if(!ii?.url)continue;
    out.push({title:cleanTitle(String(p.title||'').replace(/^File:/,'').replace(/\.[a-z0-9]+$/i,'').replace(/_/g,' '),q),image:ii.url,thumbnail:ii.thumburl||ii.url,source:'wikimedia',page:ii.descriptionurl||null,width:ii.width||null,height:ii.height||null});}
  return out;
}
async function wallhaven(q,limit,safe){
  const purity=safe==='off'?'111':'100'; // sfw only unless safe=off
  const r=await f(`https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&purity=${purity}&sorting=relevance`,{headers:{'user-agent':API_UA}});
  if(!r.ok)return[];
  const d=await r.json();
  return (d.data||[]).slice(0,limit).map(x=>({title:q+' wallpaper',image:x.path,thumbnail:x.thumbs?.large||x.path,source:'wallhaven',page:x.url||null,width:x.dimension_x||null,height:x.dimension_y||null,_base:4}));
}
async function qwant(q,limit,safe){
  const r=await f(`https://api.qwant.com/v3/search/images?t=images&q=${encodeURIComponent(q)}&count=${Math.min(limit,20)}&locale=en_US&offset=0&device=desktop&safesearch=${safe==='off'?0:1}`);
  if(!r.ok)return[];
  const d=await r.json();const items=d.data?.result?.items||[];
  return items.map(x=>({title:cleanTitle(x.title,q),image:x.media,thumbnail:x.thumbnail||x.media,source:'qwant',page:x.url||null,width:x.width||null,height:x.height||null})).filter(x=>x.image);
}
function genericImages(h,q,limit,source){
  const out=[];const seen=new Set();
  const re=/(?:src|data-src|href)=["'](https?:\/\/[^"'\s]+\.(?:jpe?g|png|webp)(?:\?[^"'\s]*)?)["']/gi;let m;
  while((m=re.exec(h))&&out.length<limit){
    const u=m[1].replace(/&amp;/g,'&');
    if(seen.has(u)||/logo|icon|sprite|avatar|favicon/i.test(u))continue;seen.add(u);
    out.push({title:fileTitle(u,q),image:u,thumbnail:u,source,page:null,width:null,height:null});
  }
  return out;
}
async function ecosia(q,limit,safe){
  const r=await f(`https://www.ecosia.org/images?q=${encodeURIComponent(q)}`);
  if(!r.ok)return[];
  return genericImages(await r.text(),q,limit,'ecosia');
}
async function yahoo(q,limit,safe){
  const r=await f(`https://images.search.yahoo.com/search/images?p=${encodeURIComponent(q)}`);
  if(!r.ok)return[];
  const h=await r.text();const out=[];const re=/"iurl":"([^"]+)"/g;let m;
  while((m=re.exec(h))&&out.length<limit){const u=m[1].replace(/\\\//g,'/');if(u.startsWith('http'))out.push({title:fileTitle(u,q),image:u,thumbnail:u,source:'yahoo',page:null,width:null,height:null});}
  return out.length?out:genericImages(h,q,limit,'yahoo');
}
async function mojeek(q,limit){
  const r=await f(`https://www.mojeek.com/search?q=${encodeURIComponent(q)}&fmt=images`);
  if(!r.ok)return[];
  return genericImages(await r.text(),q,limit,'mojeek');
}

const STOP=new Set(['the','and','for','with','image','images','photo','photos','picture','pictures','wallpaper','wallpapers','eka','one','oni']);
function norm(t){return String(t||'').toLowerCase().replace(/[^a-z0-9\u0D80-\u0DFF]+/g,' ').trim();}
function scoreResult(x,q,words){
  const title=norm(x.title),page=norm(x.page),img=norm(x.image),phrase=norm(q);
  let sc=x._base||0;
  if(phrase&&title.includes(phrase))sc+=100;
  if(phrase&&page.includes(phrase))sc+=60;
  let hits=0;
  for(const w of words){
    let hit=false;
    if(title.includes(w)||title.includes(w+'s')){sc+=20;hit=true;}
    if(page.includes(w)){sc+=8;hit=true;}
    if(img.includes(w)){sc+=3;hit=true;}
    if(hit)hits++;
  }
  if(words.length>1&&hits===words.length)sc+=30; // all words present
  if(x.width&&x.height){const px=x.width*x.height;if(px>=1600*1200)sc+=6;else if(px>=800*600)sc+=4;else if(px<200*200)sc-=6;}
  return sc;
}
function dedupeKey(x){
  if(x._md5)return 'md5:'+x._md5;
  try{const u=new URL(x.image);u.hash='';
    for(const p of[...u.searchParams.keys()])if(/^(utm_|fbclid|gclid|ref|source|w|h|width|height|resize|quality|q|auto|fit|crop)/i.test(p))u.searchParams.delete(p);
    return (u.hostname.toLowerCase()+u.pathname).replace(/\/$/,'')+(u.search?'?'+u.searchParams.toString():'');
  }catch(e){return x.image;}
}
const SOURCE_TRUST={bing:6,yandex:5,brave:3,duckduckgo:3,qwant:3,ecosia:2,yahoo:2,mojeek:2,openverse:1,wikimedia:1,wallhaven:0};

async function searchPool(env,q,safe){
  const key='img:v5:'+safe+':'+q.toLowerCase();
  if(env.CACHE){const c=await env.CACHE.get(key,'json');if(c)return{...c,cached:true};}
  const t0=Date.now();
  const jobs=[
    ['bing',bing('"'+q+'"',40,safe)],['bing',bing(q,40,safe)],['bing',bing(q,40,safe,36)],
    ['yandex',yandex(q,40,safe)],['yandex',yandex(q,40,safe,1)],
    ['duckduckgo',ddg(q,40,safe)],
    ['wikimedia',wikimedia(q,20)],['wallhaven',wallhaven(q,20,safe)],
    // Tested from Workers 2026-12-18, all returned 0/blocked: brave, openverse, qwant, ecosia, yahoo, mojeek, startpage, pexels, pixabay, unsplash
  ];
  const settled=await Promise.allSettled(jobs.map(j=>j[1]));
  const sources={};
  const words=norm(q).split(' ').filter(w=>w.length>=3&&!STOP.has(w));
  const byKey=new Map();
  settled.forEach((s,li)=>{
    const name=jobs[li][0];const list=s.status==='fulfilled'?(s.value||[]):[];
    sources[name]=(sources[name]||0)+list.length;
    list.forEach((x,i)=>{
      if(!x||!x.image||!String(x.image).startsWith('http'))return;
      const sc=(words.length?scoreResult(x,q,words):10)+(SOURCE_TRUST[x.source]||0)-Math.min(i,40)*0.15;
      if(sc<=0)return;
      const k=dedupeKey(x);const prev=byKey.get(k);
      if(prev){if(!prev.srcs.has(x.source)){prev.srcs.add(x.source);prev.sc+=8;prev.x.sources_found=prev.srcs.size;} // same image in multiple sources = stronger
        if(!prev.x.width&&x.width){prev.x.width=x.width;prev.x.height=x.height;}
        if((x.title||'').length>(prev.x.title||'').length)prev.x.title=x.title;
        return;}
      byKey.set(k,{x,sc,ord:li*1000+i,srcs:new Set([x.source])});
    });
  });
  const scored=[...byKey.values()].sort((a,b)=>b.sc-a.sc||a.ord-b.ord).slice(0,50);
  const results=scored.map(o=>{const{ _md5,_base,...rest}=o.x;
    let domain=null;try{domain=new URL(rest.page||rest.image).hostname;}catch(e){}
    return{...rest,domain,score:Math.round(o.sc)};});
  const out={status:true,query:q,safe,count:results.length,sources,took_ms:Date.now()-t0,results};
  if(!results.length)out.message='No relevant images found for "'+q+'" — අදාළ images හම්බවුණේ නෑ';
  if(env.CACHE)await env.CACHE.put(key,JSON.stringify(out),{expirationTtl:results.length?3600:300});
  return out;
}
const HOME=`<!doctype html><html lang="si"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LK Image Search API</title><style>body{font-family:system-ui;background:#0f172a;color:#e2e8f0;margin:0;padding:24px}h1{color:#facc15}a{color:#93c5fd}input{padding:12px;width:70%;border-radius:10px;border:0;font-size:16px}button{padding:12px 20px;border-radius:10px;border:0;background:#facc15;font-weight:bold;cursor:pointer}.grid{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:14px 2px 10px;margin-top:6px;-webkit-overflow-scrolling:touch;scrollbar-width:thin}.grid a{flex:0 0 240px;scroll-snap-align:start;background:#1e293b;border:1px solid #334155;border-radius:16px;overflow:hidden;text-decoration:none;color:#e2e8f0}.grid a:first-child{flex-basis:300px;border:2px solid #facc15}.grid img{width:100%;height:180px;object-fit:cover;display:block;background:#0b1220}.grid a:first-child img{height:220px}.grid .t{padding:10px 12px;font-size:13px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.grid .rank{color:#facc15;font-weight:800}.card{background:#1e293b;padding:14px;border-radius:12px;margin:10px 0;display:block;text-decoration:none;color:#e2e8f0}</style></head><body>
<h1>🖼️ LK Image Search API</h1><p>ඕනෑම දෙයක් search කරලා images ගන්න — ultra fast ⚡</p>
<h2>Endpoints (ඔබන්න)</h2>
<a class=card href="/api/img?q=Sri%20Lanka&limit=20">🖼️ /api/img?q=Sri Lanka&limit=20 — Image search JSON</a>
<a class=card href="/api/img?q=cat&limit=10">🐱 /api/img?q=cat&limit=10</a>
<a class=card href="/api/img?q=Maligavila&limit=10">🛕 /api/img?q=Maligavila</a>
<a class=card href="/api/img/random?q=nature">🎲 /api/img/random?q=nature — Random image එකක්</a>
<a class=card href="/api/status">🛠️ /api/status</a>
<h2>🖼️ Image Search</h2>
<input id=q placeholder="Search images... e.g. Sri Lanka" value="Sri Lanka"><button onclick="go()">Search</button>
<div id=grid class=grid></div>
<script>async function go(){const q=document.getElementById('q').value;grid.innerHTML='Loading...';const d=await(await fetch('/api/img?q='+encodeURIComponent(q)+'&limit=24')).json();grid.innerHTML=d.results.length?d.results.map((x,i)=>'<a href="'+x.image+'" target="_blank"><img loading="lazy" src="'+x.thumbnail+'"><div class=t><span class=rank>#'+(i+1)+'</span> '+String(x.title||'').replace(/[<>&]/g,'')+'</div></a>').join(''):'<p>'+(d.message||'No results')+'</p>';}go();</script></body></html>`;
export default{async fetch(req,env,ctx){
  const u=new URL(req.url);
  try{
    if(u.pathname==='/')return new Response(HOME,{headers:{'content-type':'text/html;charset=utf-8'}});
    if(u.pathname==='/api/status')return json({status:true,service:'lk-img',version:4,runtime:'cloudflare-workers',sources:['bing','yandex','duckduckgo','wikimedia','wallhaven'],params:{q:'search text',limit:'1-50 (default 20)',safe:'strict|moderate|off (default moderate)'}});
    if(u.pathname==='/api/img'||u.pathname==='/api/img/random'){
      const q=(u.searchParams.get('q')||'Sri Lanka').trim()||'Sri Lanka';
      const limit=Math.max(1,Math.min(parseInt(u.searchParams.get('limit')||'20')||20,50));
      let safe=(u.searchParams.get('safe')||'moderate').toLowerCase();
      if(safe==='1'||safe==='on'||safe==='true')safe='strict';
      if(safe==='0'||safe==='false')safe='off';
      if(!['strict','moderate','off'].includes(safe))safe='moderate';
      const pool=await searchPool(env,q,safe);
      if(u.pathname.endsWith('random')){
        const x=pool.results[Math.floor(Math.random()*pool.results.length)];
        return json({status:true,query:q,safe,result:x||null});
      }
      const results=pool.results.slice(0,limit);
      return json({...pool,count:results.length,results});
    }
    return json({status:false,error:'not found'},404);
  }catch(e){return json({status:false,error:String(e)},500);}
}};
