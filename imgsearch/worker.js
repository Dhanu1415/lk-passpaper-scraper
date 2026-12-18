const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','access-control-allow-origin':'*','cache-control':'public,max-age=300'}});
async function bing(q,limit){
  const r=await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(q)}&form=HDRSC2&first=1`,{headers:{'user-agent':UA,'accept-language':'en-US'}});
  const h=await r.text(); const out=[];
  const re=/class="iusc"[^>]*m="([^"]+)"/g; let m;
  while((m=re.exec(h))&&out.length<limit){
    try{const d=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&'));
      if(d.murl)out.push({title:d.t||q,image:d.murl,thumbnail:d.turl||d.murl,source:'bing',page:d.purl||null,width:null,height:null});}catch(e){}
  }
  if(!out.length){const re2=/murl&quot;:&quot;(https?:[^&"]+)/g;while((m=re2.exec(h))&&out.length<limit){const u=m[1];out.push({title:q,image:u,thumbnail:u,source:'bing',page:null,width:null,height:null});}}
  return out;
}
async function ddg(q,limit){
  const r=await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`,{headers:{'user-agent':UA}});
  const h=await r.text(); const vm=h.match(/vqd="([^"]+)"/)||h.match(/vqd=([\d-]+)/);
  if(!vm)return[];
  const r2=await fetch(`https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(q)}&vqd=${vm[1]}&f=,,,&p=1`,{headers:{'user-agent':UA,'referer':'https://duckduckgo.com/'}});
  const d=await r2.json();
  return (d.results||[]).slice(0,limit).map(x=>({title:x.title||q,image:x.image,thumbnail:x.thumbnail||x.image,source:'duckduckgo',page:x.url||null,width:x.width||null,height:x.height||null}));
}
async function openverse(q,limit){
  const r=await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${Math.min(limit,20)}`);
  const d=await r.json();
  return (d.results||[]).map(x=>({title:x.title||q,image:x.url,thumbnail:x.thumbnail||x.url,source:'openverse',page:x.foreign_landing_url||null,width:x.width||null,height:x.height||null}));
}

async function yandex(q,limit){
  const r=await fetch(`https://yandex.com/images/search?text=${encodeURIComponent(q)}`,{headers:{'user-agent':UA,'accept-language':'en-US'}});
  const h=(await r.text()).replace(/&quot;/g,'"').replace(/\\u002F/g,'/');
  const out=[];const re=/"img_href":"([^"]+)"/g;let m;
  while((m=re.exec(h))&&out.length<limit){const u=m[1];if(u.startsWith('http'))out.push({title:decodeURIComponent(u.split('/').pop()||q).replace(/[-_]+/g,' '),image:u,thumbnail:u,source:'yandex',page:null,width:null,height:null});}
  return out;
}
async function brave(q,limit){
  const r=await fetch(`https://search.brave.com/images?q=${encodeURIComponent(q)}`,{headers:{'user-agent':UA,'accept-language':'en-US'}});
  const h=await r.text();const out=[];const re=/https:\/\/imgs\.search\.brave\.com\/[^"'\s]+\/([A-Za-z0-9+/=_-]{20,})/g;let m;
  while((m=re.exec(h))&&out.length<limit){
    try{let b=m[1].replace(/-/g,'+').replace(/_/g,'/');while(b.length%4)b+='=';const orig=atob(b);
      if(orig.startsWith('http'))out.push({title:decodeURIComponent(orig.split('/').pop()||q).replace(/[-_]+/g,' '),image:orig,thumbnail:m[0],source:'brave',page:null,width:null,height:null});}catch(e){}
  }
  return out;
}
const STOP=new Set(['the','and','for','with','image','images','photo','photos','picture','pictures','wallpaper','wallpapers']);
function norm(t){return String(t||'').toLowerCase().replace(/[^a-z0-9\u0D80-\u0DFF]+/g,' ').trim();}
function scoreResult(x,q,words){
  const title=norm(x.title),page=norm(x.page),img=norm(x.image),phrase=norm(q);
  let sc=0;
  if(phrase&&title.includes(phrase))sc+=100;
  if(phrase&&page.includes(phrase))sc+=60;
  for(const w of words){
    if(title.includes(w)||title.includes(w+'s'))sc+=20;
    if(page.includes(w))sc+=8;
    if(img.includes(w))sc+=3;
  }
  return sc;
}
async function search(env,q,limit){
  const key='img:v3:'+q.toLowerCase()+':'+limit;
  if(env.CACHE){const c=await env.CACHE.get(key,'json');if(c)return{...c,cached:true};}
  const fetchN=Math.min(limit*3,60);
  const settled=await Promise.allSettled([bing('"'+q+'"',fetchN),bing(q,fetchN),yandex(q,fetchN),brave(q,fetchN),ddg(q,fetchN),openverse(q,Math.min(fetchN,20))]);
  const lists=settled.map(s=>s.status==='fulfilled'?s.value:[]);
  const sources={bing:lists[0].length+lists[1].length,yandex:lists[2].length,brave:lists[3].length,duckduckgo:lists[4].length,openverse:lists[5].length};
  const words=norm(q).split(' ').filter(w=>w.length>=3&&!STOP.has(w));
  const seen=new Set(),scored=[];
  lists.forEach((l,li)=>l.forEach((x,i)=>{
    if(!x||!x.image||seen.has(x.image))return;seen.add(x.image);
    const sc=words.length?scoreResult(x,q,words):1;
    if(sc>0)scored.push({x,sc,ord:li*1000+i});
  }));
  scored.sort((a,b)=>b.sc-a.sc||a.ord-b.ord);
  const results=scored.slice(0,limit).map(o=>o.x);
  const out={status:true,query:q,count:results.length,sources,results};
  if(!results.length)out.message='No relevant images found for "'+q+'" — අදාළ images හම්බවුණේ නෑ';
  if(env.CACHE)await env.CACHE.put(key,JSON.stringify(out),{expirationTtl:results.length?3600:300});
  return out;
}
const HOME=`<!doctype html><html lang="si"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LK Image Search API</title><style>body{font-family:system-ui;background:#0f172a;color:#e2e8f0;margin:0;padding:24px}h1{color:#facc15}a{color:#93c5fd}input{padding:12px;width:70%;border-radius:10px;border:0;font-size:16px}button{padding:12px 20px;border-radius:10px;border:0;background:#facc15;font-weight:bold;cursor:pointer}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-top:20px}.grid img{width:100%;height:140px;object-fit:cover;border-radius:10px}.card{background:#1e293b;padding:14px;border-radius:12px;margin:10px 0;display:block;text-decoration:none;color:#e2e8f0}</style></head><body>
<h1>🖼️ LK Image Search API</h1><p>ඕනෑම දෙයක් search කරලා images ගන්න — ultra fast ⚡</p>
<input id=q placeholder="Search images... e.g. Sri Lanka" value="Sri Lanka"><button onclick="go()">Search</button>
<div id=grid class=grid></div>
<h2>Endpoints (ඔබන්න)</h2>
<a class=card href="/api/img?q=Sri%20Lanka&limit=20">🖼️ /api/img?q=Sri Lanka&limit=20 — Image search JSON</a>
<a class=card href="/api/img?q=cat&limit=10">🐱 /api/img?q=cat&limit=10</a>
<a class=card href="/api/img?q=Maligavila&limit=10">🛕 /api/img?q=Maligavila</a>
<a class=card href="/api/img/random?q=nature">🎲 /api/img/random?q=nature — Random image එකක්</a>
<a class=card href="/api/status">🛠️ /api/status</a>
<script>async function go(){const q=document.getElementById('q').value;grid.innerHTML='Loading...';const d=await(await fetch('/api/img?q='+encodeURIComponent(q)+'&limit=24')).json();grid.innerHTML=d.results.length?d.results.map(x=>'<a href="'+x.image+'" target="_blank"><img loading="lazy" src="'+x.thumbnail+'"></a>').join(''):'<p>'+(d.message||'No results')+'</p>';}go();</script></body></html>`;
export default{async fetch(req,env,ctx){
  const u=new URL(req.url);
  try{
    if(u.pathname==='/')return new Response(HOME,{headers:{'content-type':'text/html;charset=utf-8'}});
    if(u.pathname==='/api/status')return json({status:true,service:'lk-img',runtime:'cloudflare-workers',sources:['bing','yandex','brave','duckduckgo','openverse']});
    if(u.pathname==='/api/img'||u.pathname==='/api/img/random'){
      const q=u.searchParams.get('q')||'Sri Lanka';
      const limit=Math.min(parseInt(u.searchParams.get('limit')||'20')||20,50);
      const out=await search(env,q,limit);
      if(u.pathname.endsWith('random')){
        const x=out.results[Math.floor(Math.random()*out.results.length)];
        return json({status:true,query:q,result:x||null});
      }
      return json(out);
    }
    return json({status:false,error:'not found'},404);
  }catch(e){return json({status:false,error:String(e)},500);}
}};
