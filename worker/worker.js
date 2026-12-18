// LK API Worker — News + PassPaper, fully native on Cloudflare Workers
import INDEX from './index.json';
const UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
const SITES_SI=[["Newsfirst Sinhala","https://sinhala.newsfirst.lk/"],["Ada Derana Sinhala","https://sinhala.adaderana.lk/"],["Hiru News","https://www.hirunews.lk/"],["Lankadeepa","https://www.lankadeepa.lk/"],["Ada","https://www.ada.lk/"],["Sri Lanka Mirror Sinhala","https://sinhala.srilankamirror.com/"],["LankaCNews","https://lankacnews.com/"],["Gossip Lanka","https://www.gossiplanka.com/"]];
const SITES_EN=[["Newsfirst","https://www.newsfirst.lk/"],["Ada Derana","https://www.adaderana.lk/"],["The Island","https://island.lk/"],["Newswire","https://www.newswire.lk/"],["Sri Lanka Mirror","https://srilankamirror.com/"],["Daily Mirror","https://www.dailymirror.lk/"]];
const SITES=[...SITES_SI,...SITES_EN];
const SOURCE_NAMES={"newsfirst.lk":"Newsfirst","sinhala.newsfirst.lk":"Newsfirst Sinhala","english.newsfirst.lk":"Newsfirst","adaderana.lk":"Ada Derana","sinhala.adaderana.lk":"Ada Derana Sinhala","hirunews.lk":"Hiru News","srilankamirror.com":"Sri Lanka Mirror","sinhala.srilankamirror.com":"Sri Lanka Mirror Sinhala","lankadeepa.lk":"Lankadeepa","ada.lk":"Ada","divaina.lk":"Divaina","aruna.lk":"Aruna","lankacnews.com":"LankaCNews","gossiplanka.com":"Gossip Lanka","newswire.lk":"Newswire","mawbima.lk":"Mawbima","dinamina.lk":"Dinamina"};
const SI=/[\u0D80-\u0DFF]/;
function unesc(s){return (s||"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&nbsp;/g," ").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n));}
async function fetchText(url,timeout=10000){
  const c=new AbortController();const t=setTimeout(()=>c.abort(),timeout);
  try{const r=await fetch(url,{headers:{"User-Agent":UA,"Accept-Language":"si,en;q=0.8"},signal:c.signal,redirect:"follow"});
  const txt=(await r.text()).slice(0,1500000);return{r,txt};}finally{clearTimeout(t);}
}
function meta(body){
  const m={};
  for(const tag of body.match(/<meta[^>]+>/gi)||[]){
    const k=(tag.match(/(?:property|name)=["']([^"']+)["']/i)||[])[1];
    const v=(tag.match(/content=["']([^"']*)["']/i)||[])[1];
    if(k&&v&&!m[k.toLowerCase()])m[k.toLowerCase()]=unesc(v).trim();
  }
  const t=body.match(/<title[^>]*>([^<]+)<\/title>/i); if(t)m.title=unesc(t[1]).trim();
  const h=body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i); if(h)m.h1=unesc(h[1].replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();
  return m;
}
function trimBody(text,limit=3500){if(text.length<=limit)return text;const cut=text.slice(0,limit);const p=cut.lastIndexOf("\n\n");return p>limit*0.5?cut.slice(0,p).trimEnd():cut.slice(0,cut.lastIndexOf(" ")).trimEnd()+"…";}
async function scrapeArticle(url,source){
  let body;try{body=(await fetchText(url)).txt;}catch{return null;}
  const m=meta(body);
  let title=(m["og:title"]||m["twitter:title"]||m.h1||m.title||"").replace(/\s+/g," ").trim();
  let desc=(m["og:description"]||m.description||m["twitter:description"]||"").replace(/\s+/g," ").trim().slice(0,600);
  let img=m["og:image"]||m["twitter:image"]||"";
  if(img)try{img=new URL(img,url).href;}catch{}
  if(title.length<15||/breaking news|online news|home page|24 hours online/i.test(title))return null;
  const cleanBody=body.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi," ");
  const paras=[...cleanBody.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(x=>unesc(x[1].replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim());
  const clean=[];
  for(const t of paras){
    const si=(t.match(/[\u0D80-\u0DFF]/g)||[]).length, en=(t.match(/[A-Za-z]/g)||[]).length;
    if(t.length>60&&!clean.includes(t)&&(t.match(/·/g)||[]).length<3&&(si>t.length*0.25||en>t.length*0.6)
      &&!t.includes("external website")&&(t.match(/News \//g)||[]).length<2
      &&!t.includes("ජනප්‍රිය පුවත්")&&!t.slice(0,20).includes("නවතම")
      &&!/(Contact Us|About Us|Archive|Copyright|Follow .* on:|Tel \+94|@derana|Macroentertainment|All rights reserved|Home උණුසුම්|position:|snow-container|function\s*\(|document\.|-->|Search -->|Obituaries)/.test(t)
      &&!t.includes("{")&&(t.match(/;/g)||[]).length<4&&!t.includes("All rights")&&!t.includes("©"))clean.push(t);
  }
  const kept=[];
  for(const para of clean){
    if(para.slice(-30).includes("|")||/(අදාළ පුවත්|Related|තවත් පුවත්|වැඩිදුර කියවන්න)/.test(para))break;
    if(kept.length&&para.length<90&&!/[.!?යීේ]$/.test(para.trimEnd()))break;
    if(kept.length&&para.length<140&&!para.includes("."))break;
    kept.push(para);
  }
  let full=trimBody(kept.join("\n\n"));
  if(full.length<120){
    const blocks=cleanBody.replace(/<[^>]+>/g,"\n").split("\n").map(b=>unesc(b).replace(/\s+/g," ").trim())
      .filter(b=>b.length>80&&SI.test(b)&&!/(Contact|Copyright|All rights|Search|Home Local|Obituaries|Number One News Portal)/.test(b));
    if(blocks.length){const k2=[];for(const b of [...new Set(blocks)]){if(b.slice(-30).includes("|"))break;if(k2.length&&b.length<140&&!b.includes("."))break;k2.push(b);}full=trimBody(k2.join("\n\n"));}
  }
  full=full.replace(/Search This Blog[\s\S]*?across the island\./,"").replace(/Get the latest breaking news[\s\S]*?news network\./,"").replace(/Most visited website in Sri Lanka\.?/,"");
  full=full.split("\n\n").filter(x=>!/(මුල් පිටුව|Add on Google|Share කරන්න|මෙම ශ්‍රව්‍යයට සවන්)/.test(x)).join("\n\n");
  const words=t=>new Set(t.match(/[\u0D80-\u0DFF]{3,}|[A-Za-z]{4,}/g)||[]);
  const anchor=words(title+" "+desc);
  if(anchor.size&&full){
    const ps=full.split("\n\n");
    const scored=ps.map(x=>[[...words(x)].filter(w=>anchor.has(w)).length,x]);
    let start=scored.findIndex(([sc])=>sc>=2); if(start<0)start=0;
    const k3=[];
    for(const[sc,x]of scored.slice(start)){
      if(k3.length&&sc===0&&x.length<160)break;
      if(/"[^"]{10,}"\s*-\s*ඇමති/.test(x)&&sc<2)break;
      k3.push(x);
    }
    if(k3.length)full=[...new Set(k3)].join("\n\n").slice(0,3500);
  }
  let when=m["article:published_time"]||m.datepublished||"";
  if(!when){const dm=body.match(/(20\d{2})[-/](\d{1,2})[-/](\d{1,2})/);
    if(dm&&+dm[2]>=1&&+dm[2]<=12&&+dm[3]>=1&&+dm[3]<=31)when=`${dm[1]}-${dm[2].padStart(2,"0")}-${dm[3].padStart(2,"0")}`;}
  desc=desc.replace(/\s*-?\s*Get the latest breaking news[\s\S]*?news network\./,"");
  const today=new Date().toISOString().slice(0,10);
  const validDate=when.length>=10&&+when.slice(5,7)>=1&&+when.slice(5,7)<=12&&+when.slice(8,10)>=1&&+when.slice(8,10)<=31;
  return{title,description:desc,body:full||desc,image:img,cover:img,source,time:when,date:validDate?when.slice(0,10):today};
}
function articleLinks(base,body){
  const host=new URL(base).host,out=[],seen=new Set();
  const hrefs=[...body.matchAll(/<a[^>]+href=["']([^"']+)["']/gi)].map(x=>x[1])
    .concat([...body.matchAll(/\/(?:news)\/\d{4,}/g)].map(x=>x[0]));
  for(const href of hrefs){
    let u;try{u=new URL(unesc(href),base);}catch{continue;}
    if(u.host!==host)continue;
    const path=u.pathname;
    if(/\/(category|tag|author|page|about|contact|privacy|cartoons|ruusara)\//.test(path))continue;
    if((path.length>25&&((path.match(/-/g)||[]).length>=2||/\/\d{4,}/.test(path)))||/^\/news\/\d+$/.test(path)){
      u.hash="";const s=u.href;
      if(!seen.has(s)){seen.add(s);out.push(s);}
    }
  }
  return out;
}
async function scrapeHiru(per=5){
  try{
    const idx=(await fetchText("https://www.hirunews.lk/sitemap.xml",12000)).txt;
    const chunks=[...idx.matchAll(/sinhala-(\d+)\.xml/g)].map(x=>+x[1]);
    if(!chunks.length)return[];
    const body=(await fetchText(`https://www.hirunews.lk/sitemaps/sinhala-${Math.max(...chunks)}.xml`,12000)).txt;
    const urls=[...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(x=>x[1]).filter(u=>/\/\d{5,}\//.test(u)).slice(-per*2).reverse();
    const items=await Promise.all(urls.map(u=>scrapeArticle(u,"Hiru News").catch(()=>null)));
    return items.filter(i=>i&&i.image&&SI.test(i.title)).slice(0,per)
      .map(i=>({...i,description:i.description.replace(". Most visited website in Sri Lanka.","")}));
  }catch{return[];}
}
async function scrapeSite(name,base,per=4){
  if(base.includes("hirunews"))return scrapeHiru(per);
  let final,body;try{const r=await fetchText(base,7000);final=r.r.url||base;body=r.txt;}catch{return[];}
  const links=articleLinks(final,body).slice(0,per+1);
  const items=await Promise.all(links.map(u=>scrapeArticle(u,name).catch(()=>null)));
  return items.filter(i=>i&&i.image).slice(0,per);
}
async function refreshNews(lang="si"){
  const seen=new Set(),items=[];
  const results=await Promise.all((lang==="en"?SITES_EN:SITES_SI).map(([n,u])=>scrapeSite(n,u).catch(()=>[])));
  for(const list of results)for(const it of list){
    const key=it.title.toLowerCase().slice(0,80);
    if(!seen.has(key)){seen.add(key);items.push(it);}
  }
  items.sort((a,b)=>(b.time||"").localeCompare(a.time||""));
  return items;
}
async function gnewsDecode(aid){
  try{
    const page=(await fetchText(`https://news.google.com/rss/articles/${aid}?oc=5`,12000)).txt;
    const sg=page.match(/data-n-a-sg="([^"]+)"/)[1];
    const ts=+page.match(/data-n-a-ts="([^"]+)"/)[1];
    const inner=["garturlreq",[["en-US","US",["FINANCE_TOP_INDICES","WEB_TEST_1_0_0"],null,null,1,1,"US:en",null,180,null,null,null,null,null,0,null,null,[1608992183,723341000]],"en-US","US",1,[2,3,4,8],1,0,"655000234",0,0,null,0],aid,ts,sg];
    const payload=JSON.stringify([[["Fbv4je",JSON.stringify(inner),null,"generic"]]]);
    const r=await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je",{
      method:"POST",headers:{"User-Agent":UA,"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"},
      body:new URLSearchParams({"f.req":payload})});
    const resp=await r.text();
    const m=resp.match(/garturlres\\",\\"(https?:\/\/[^\\"]+)/);
    return m?m[1]:null;
  }catch{return null;}
}
async function translateSi(text){
  const out=[];
  for(let i=0;i<text.length;i+=1500){
    const chunk=text.slice(i,i+1500);
    try{
      const r=await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=si&dt=t&q="+encodeURIComponent(chunk),{headers:{"User-Agent":UA}});
      const data=await r.json();
      out.push(data[0].map(seg=>seg[0]||"").join(""));
    }catch{out.push(chunk);}
  }
  return out.join("");
}
async function searchNews(query,limit=20,lang="si"){
  const q=query.toLowerCase().replace("resalt","results");
  const aids=[];
  const grab=async(url,max)=>{try{const body=(await fetchText(url,12000)).txt;
    for(const it of [...body.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0,max)){
      const m=it[1].match(/\/articles\/([^?<]+)/);
      if(m&&!aids.includes(m[1]))aids.push(m[1]);
    }}catch{}};
  await Promise.all([
    grab("https://news.google.com/rss/search?q="+encodeURIComponent(q+" Sri Lanka")+"&hl=en&gl=LK&ceid=LK:en",limit*2),
    ...["hirunews.lk","adaderana.lk","newsfirst.lk","lankadeepa.lk","ada.lk"].map(site=>
      grab("https://news.google.com/rss/search?q="+encodeURIComponent(q+` site:${site}`)+"&hl=en&gl=LK&ceid=LK:en",8))
  ]);
  const one=async aid=>{
    const orig=await gnewsDecode(aid); if(!orig)return null;
    const variants=[orig];
    if(orig.includes("hirunews.lk"))variants.unshift(orig.replace(/hirunews\.lk\/(english|en|goldfmnews)\//,"hirunews.lk/"));
    for(const v of variants){
      const host=new URL(v).host.replace("www.","");
      const item=await scrapeArticle(v,SOURCE_NAMES[host]||host).catch(()=>null);
      if(item&&item.image&&item.body.length>150&&!item.title.includes("Sri Lanka News |")){
        if(lang==="si"&&!SI.test(item.title)){
          item.title=await translateSi(item.title);
          item.description=await translateSi(item.description);
          item.body=await translateSi(item.body);
        }
        return item;
      }
    }
    return null;
  };
  const found=await Promise.all(aids.slice(0,12).map(one));
  const out=[];
  for(const item of found)if(item&&!out.some(x=>x.title===item.title)){out.push(item);if(out.length>=limit)break;}
  out.sort((a,b)=>b.date.localeCompare(a.date));
  return out;
}
// ---- PassPaper ----
const GENERIC=new Set(["download","click here","here","pdf","view","open","get","file",""]);
function cleanTitle(title,url){
  let t=(title||"").trim();
  if(GENERIC.has(t.toLowerCase())||t.length<4||/^download( full paper| paper| now)?$/i.test(t)){
    let name=decodeURIComponent(url.replace(/\/$/,"").split("/").pop()||"");
    name=name.replace(/\.(pdf)$/i,"");
    const m=url.match(/\/papers\/([^/]+)\/download\//); if(m)name=m[1];
    t=name;
  }
  t=t.replace(/\.pdf$/i,"").replace(/[_\-]+/g," ").replace(/\s+/g," ").trim();
  t=t.replace(/\b(\d{4})\s*(al|ol)\b/gi,(_,y,e)=>`${y} ${e.toUpperCase()}`);
  t=t.replace(/\b(al|ol)\b/gi,m=>m.toUpperCase()).replace(/\bict\b/gi,"ICT");
  t=t.replace(/\w\S*/g,w=>w[0].toUpperCase()+w.slice(1).toLowerCase());
  return t.replace(/Al /g,"A/L ").replace(/Ol /g,"O/L ").replace(/Ict/g,"ICT");
}
function describe(title,source){
  const y=(title.match(/(19|20)\d{2}/)||[])[0]||"";
  const med=["Sinhala","Tamil","English"].find(m=>title.toLowerCase().includes(m.toLowerCase()))||"";
  const exam=title.includes("A/L")?"A/L":title.includes("O/L")?"O/L":"";
  const bits=[exam,y,med?med+" Medium":"","Past Paper"].filter(Boolean);
  return bits.join(" · ")+` — ${source}`;
}
function searchPapers(query,origin){
  const words=query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits=[];
  for(const[url,title,source]of INDEX){
    const hay=(url+" "+title).toLowerCase();
    if(!words.every(w=>hay.includes(w)))continue;
    const t=cleanTitle(title,url);
    const cov=`${origin}/api/cover?title=${encodeURIComponent(t)}&source=${encodeURIComponent(source)}`;
    hits.push({url,pdfUrl:url,title:t,name:t,fileName:t+".pdf",description:describe(t,source),source,cover:cov,image:cov,thumbnail:cov});
    if(hits.length>=100)break;
  }
  return hits;
}
function esc(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function coverSvg(title,source){
  const words=title.split(" "),lines=[];let cur="";
  for(const w of words){if((cur+" "+w).length>24){lines.push(cur);cur=w;}else cur=(cur+" "+w).trim();}
  if(cur)lines.push(cur);
  const tspans=lines.slice(0,5).map((l,i)=>`<tspan x="400" dy="${i?58:0}">${esc(l)}</tspan>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f172a"/><stop offset="1" stop-color="#7a172a"/></linearGradient></defs><rect width="800" height="800" fill="url(#g)"/><rect x="40" y="40" width="720" height="720" rx="24" fill="none" stroke="#facc15" stroke-width="6"/><text y="280" font-family="sans-serif" font-size="46" font-weight="bold" fill="#fff" text-anchor="middle">${tspans}</text><text x="400" y="660" font-family="sans-serif" font-size="32" fill="#facc15" text-anchor="middle">${esc(source)}</text><text x="400" y="710" font-family="sans-serif" font-size="32" fill="#e2e8f0" text-anchor="middle">LK PassPaper</text></svg>`;
}

const STAT_EPS=["/api/news","/api/search","/api/paper","/api/download","/api/cover","/api/image","/api/status","/api/sites","/api/img","/api/img/random","/api/img/status"];
const statDay=(d=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
async function bumpStats(env,path){
  if(!env.STATS||path==="/api/stats")return;
  const day=statDay(),keys=["total",`day:${day}`,`ep:${path}`,`dayep:${day}:${path}`];
  await Promise.all(keys.map(async k=>{try{const v=parseInt(await env.STATS.get(k))||0;await env.STATS.put(k,String(v+1));}catch{}}));
}
async function getStats(env){
  if(!env.STATS)return{total:0,today:0,by_endpoint:{},last_7_days:[],note:"STATS KV not bound"};
  const days=[...Array(7)].map((_,i)=>statDay(new Date(Date.now()-i*864e5))).reverse();
  const [total,today,...rest]=await Promise.all([env.STATS.get("total"),env.STATS.get(`day:${statDay()}`),
    ...STAT_EPS.map(e=>env.STATS.get(`ep:${e}`)),...days.map(d=>env.STATS.get(`day:${d}`))]);
  const by={};STAT_EPS.forEach((e,i)=>by[e]=parseInt(rest[i])||0);
  return{total:parseInt(total)||0,today:parseInt(today)||0,date:statDay(),timezone:"Asia/Colombo",
    by_endpoint:by,top_endpoints:Object.entries(by).sort((a,b)=>b[1]-a[1]).filter(x=>x[1]>0).map(([endpoint,count])=>({endpoint,count})),
    last_7_days:days.map((d,i)=>({date:d,count:parseInt(rest[STAT_EPS.length+i])||0})),
    store:"Cloudflare KV lk-api-stats",note:"KV is eventually consistent; counts may lag slightly under concurrency."};
}
const json=(obj,extra={})=>new Response(JSON.stringify(obj),{headers:{"Content-Type":"application/json","Access-Control-Allow-Origin":"*",...extra}});
export default{
  async fetch(req,env,ctx){
    const u=new URL(req.url),q=u.searchParams,origin=u.origin;
    if(u.pathname.startsWith("/api/"))ctx.waitUntil(bumpStats(env,u.pathname));
    try{
      if(u.pathname==="/"){
        return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LK API - NIPUN OFC</title><style>
*{box-sizing:border-box}html,body{overflow-x:hidden}body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:clamp(14px,4vw,24px) clamp(10px,4vw,16px) 40px}
.wrap{max-width:720px;width:100%;margin:0 auto;min-width:0}h1{color:#facc15;margin:0 0 4px;font-size:clamp(24px,7vw,34px);line-height:1.15;overflow-wrap:break-word}.sub{color:#94a3b8;margin:0 0 24px;font-size:clamp(13px,3.8vw,16px);line-height:1.5}
h2{color:#facc15;font-size:18px;margin:28px 0 10px}
a.card{display:block;background:#1e293b;border:1px solid #334155;border-radius:14px;padding:14px 16px;margin:0 0 10px;text-decoration:none;color:#e2e8f0}
a.card:active,a.card:hover{background:#273549;border-color:#facc15}
.path{color:#93c5fd;font-family:ui-monospace,monospace;font-size:clamp(13px,4vw,15px);font-weight:700;overflow-wrap:anywhere}
.desc{color:#cbd5e1;font-size:14px;margin-top:4px;line-height:1.5}
@keyframes fadeUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes shine{from{background-position:0% 50%}to{background-position:200% 50%}}
@keyframes pulseDot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.7)}}
@keyframes spin{to{transform:rotate(360deg)}}
.analysis{background:linear-gradient(145deg,#1e293b,#16233d);border:1px solid #334155;border-radius:16px;padding:12px 14px;margin:-8px 0 20px;animation:fadeUp .6s ease both;box-shadow:0 8px 24px rgba(0,0,0,.3)}
.analysis-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.analysis h3{margin:0;color:#facc15;font-size:15px;flex:1;min-width:160px}
.refreshbtn{display:inline-flex;align-items:center;gap:6px;border:1px solid #475569;background:#0f172a;color:#facc15;border-radius:99px;padding:6px 12px;font-size:12px;font-weight:800;cursor:pointer;transition:transform .15s,border-color .15s}
.refreshbtn:active{transform:scale(.95)}.refreshbtn:hover{border-color:#facc15}
.refreshbtn .ric{display:inline-block;font-size:14px;line-height:1}
.refreshbtn.spinning .ric{animation:spin .7s linear infinite}
.refreshbtn:disabled{opacity:.7;cursor:wait}
.analysis .live{color:#94a3b8;font-size:11px;margin:4px 0 10px}
.live-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#4ade80;margin-right:5px;animation:pulseDot 1.6s infinite}
.statgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
.statbox{background:#0f172a;border:1px solid #334155;border-radius:12px;padding:8px 6px;text-align:center;animation:fadeUp .6s ease both}
.statbox:nth-child(2){animation-delay:.1s}
.statnum{font-size:24px;font-weight:900;line-height:1.1;background:linear-gradient(90deg,#facc15,#f97316,#facc15);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shine 3s linear infinite}
.statlabel{color:#cbd5e1;font-size:11px;margin-top:2px;line-height:1.35}
.charts{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;align-items:start}.charts>div{min-width:0}
.charttitle{color:#e2e8f0;font-weight:700;font-size:12px;margin:0 0 7px;line-height:1.35}
.ep-row{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(24px,1fr) 24px;gap:6px;align-items:center;margin:4px 0;font-size:10.5px}
.ep-name{color:#93c5fd;font-family:ui-monospace,monospace;overflow-wrap:anywhere;line-height:1.3;min-width:0}
.ep-track{background:#0f172a;border-radius:99px;height:8px;overflow:hidden}
.ep-fill{height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#38bdf8,#facc15);transition:width .9s cubic-bezier(.22,1,.36,1)}
.ep-count{color:#facc15;font-weight:800;text-align:right}
.week{display:flex;align-items:flex-end;gap:4px;height:118px;padding-top:4px}
.day{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;height:100%;justify-content:flex-end;min-width:0}
.day-bar{width:100%;max-width:26px;min-height:3px;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#facc15,#f97316);height:3px;transition:height .9s cubic-bezier(.22,1,.36,1)}
.day-count{color:#facc15;font-weight:800;font-size:10px}
.day-label{color:#94a3b8;font-size:9.5px;text-align:center;line-height:1.25}
.analysis a{color:#93c5fd;text-decoration:none;font-size:11px}
@media(max-width:560px){.charts{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:10px}.ep-row{grid-template-columns:minmax(0,1.2fr) minmax(18px,.8fr) 18px;font-size:9.5px}.week{height:104px;gap:3px}.statnum{font-size:21px}.analysis{padding:10px}.searchrow button{padding:14px 14px}}
@media(max-width:380px){.charts{gap:8px}.week{height:92px}.day-label{font-size:8.5px}.analysis h3{font-size:13px}}
.foot{color:#94a3b8;font-size:13px;line-height:1.7;margin-top:32px;padding-top:18px;border-top:1px solid #334155;text-align:center}.foot b{color:#facc15}.foot a{color:#93c5fd;text-decoration:none}
.imgsec{margin-top:36px}.searchrow{display:flex;gap:8px}.searchrow input{flex:1;min-width:0;padding:14px 16px;border-radius:14px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:16px;outline:none}.searchrow input:focus{border-color:#facc15}.searchrow button{padding:14px 20px;border:0;border-radius:14px;background:#facc15;color:#0f172a;font-size:16px;font-weight:800;cursor:pointer}
.imgrow{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:14px 2px 10px;-webkit-overflow-scrolling:touch;scrollbar-width:thin}
.imgcard{flex:0 0 min(240px,78vw);scroll-snap-align:start;background:#1e293b;border:1px solid #334155;border-radius:16px;overflow:hidden;text-decoration:none;color:#e2e8f0}
.imgcard:first-child{flex-basis:min(300px,86vw);border-color:#facc15}
.imgcard img{width:100%;height:180px;object-fit:cover;display:block;background:#0b1220}
.imgcard:first-child img{height:220px}
.imgcard .t{padding:10px 12px;font-size:13px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.imgcard .rank{color:#facc15;font-weight:800}
.imgmsg{color:#94a3b8;padding:16px 4px;font-size:15px}
</style></head><body><div class="wrap">
<h1>🇱🇰 LK API - NIPUN OFC</h1><p class="sub">News + Pass Papers + Image Search API — Cloudflare Workers<br>Tap an endpoint to open it</p>
<section class="analysis" aria-label="API analysis">
<div class="analysis-head"><h3>📊 API Analysis</h3><button class="refreshbtn" id="stats-refresh" type="button" aria-label="Refresh stats"><span class="ric">↻</span>Refresh</button></div>
<div class="live"><span class="live-dot"></span><span id="stats-updated">Live · Updates every 30 seconds</span> · <a href="/api/stats">/api/stats</a></div>
<div class="statgrid">
<div class="statbox"><div class="statnum" id="stat-total">0</div><div class="statlabel">Total Requests</div></div>
<div class="statbox"><div class="statnum" id="stat-today">0</div><div class="statlabel">Requests Today</div></div>
</div>
<div class="charts">
<div><div class="charttitle">🔥 By Endpoint</div><div id="ep-chart"><div class="live">Loading…</div></div></div>
<div><div class="charttitle">📅 Last 7 Days</div><div class="week" id="week-chart"></div></div>
</div>
</section>

<h2>📰 News</h2>
<a class="card" href="/api/news"><div class="path">/api/news</div><div class="desc">Latest 20 Sinhala news items — title, description, body, image, source and date</div></a>
<a class="card" href="/api/news?lang=en"><div class="path">/api/news?lang=en</div><div class="desc">English news — latest Sri Lanka news in English</div></a>
<a class="card" href="/api/news?q=hiru"><div class="path">/api/news?q=hiru</div><div class="desc">Search news by keyword or source — e.g. hiru, derana, cricket</div></a>

<h2>📄 Pass Papers</h2>
<a class="card" href="/api/search?q=2025%20AL%20ICT"><div class="path">/api/search?q=2025 AL ICT</div><div class="desc">Search past papers — results with title, description and cover image</div></a>
<a class="card" href="/api/paper?q=2025%20AL%20ICT"><div class="path">/api/paper?q=2025 AL ICT</div><div class="desc">Download the best-matching paper PDF directly</div></a>
<a class="card" href="/api/download?q=2025%20AL%20ICT"><div class="path">/api/download?q=2025 AL ICT</div><div class="desc">PDF download — by ?q= search or a direct ?url= link</div></a>
<a class="card" href="/api/cover?title=2025%20A%2FL%20ICT&source=PACE%20Institute"><div class="path">/api/cover?title=2025 A/L ICT</div><div class="desc">Paper cover image — pass ?title= and ?source=</div></a>

<h2>🛠️ Other</h2>
<a class="card" href="/api/image?url=https%3A%2F%2Fwww.hirunews.lk%2Ffavicon.ico"><div class="path">/api/image?url=...</div><div class="desc">Image proxy — pass an image link as ?url= to load it</div></a>
<a class="card" href="/api/status"><div class="path">/api/status</div><div class="desc">API status — indexed paper count and runtime</div></a>
<a class="card" href="/api/sites"><div class="path">/api/sites</div><div class="desc">List of news and paper source sites</div></a>


<h2>🖼️ Image Search</h2>
<div class="imgsec">
<div class="searchrow"><input id="imgq" type="search" placeholder="e.g. Sri Lanka, cat, Maligavila" enterkeyhint="search"><button id="imgbtn" type="button">Search</button></div>
<div id="imgmsg" class="imgmsg">Type what you want and tap Search 👆 Best matches come first — scroll sideways 👉</div>
<div id="imgrow" class="imgrow"></div>
</div>

<h2>🖼️ Image API Endpoints</h2>
<a class="card" href="/api/img?q=Sri%20Lanka&limit=20"><div class="path">/api/img?q=Sri Lanka&limit=20</div><div class="desc">Image search — search anything and get images, best matches first (limit up to 50, safe=strict|moderate|off)</div></a>
<a class="card" href="/api/img?q=cat&limit=10"><div class="path">/api/img?q=cat&limit=10</div><div class="desc">Example — put your search term in ?q=</div></a>
<a class="card" href="/api/img/random?q=nature"><div class="path">/api/img/random?q=nature</div><div class="desc">One random image — set the topic with ?q=</div></a>
<a class="card" href="/api/img/status"><div class="path">/api/img/status</div><div class="desc">Image API status</div></a>
<footer class="foot">⚡ Powered by <b>NIPUN OFC</b> · N TECH PRO<br>Built by Nipun Dhanujaya · <a href="https://devofc.top">devofc.top</a><br>© NIPUN OFC — LK API</footer>
</div><script>
var q=document.getElementById('imgq'),btn=document.getElementById('imgbtn'),row=document.getElementById('imgrow'),msg=document.getElementById('imgmsg');
function esc(t){return String(t||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function run(){
 var v=q.value.trim(); if(!v){msg.textContent='Type something to search first 🙄';return}
 btn.disabled=true; msg.textContent='⏳ Searching...'; row.innerHTML='';
 fetch('/api/img?q='+encodeURIComponent(v)+'&limit=20')
 .then(function(r){return r.json()})
 .then(function(d){
   btn.disabled=false;
   var res=(d&&d.results)||[];
   if(!res.length){msg.textContent='No results found 🙄 Try another word.';return}
   msg.textContent='✅ '+res.length+' results — best match first ⭐ Scroll sideways 👉';
   row.innerHTML=res.map(function(x,i){
     var img=x.thumbnail||x.image;
     return '<a class="imgcard" href="'+esc(x.image)+'" target="_blank" rel="noopener"><img loading="lazy" src="'+esc(img)+'" alt="'+esc(x.title)+'"><div class="t"><span class="rank">#'+(i+1)+'</span> '+esc(x.title)+'</div></a>';
   }).join('');
   row.scrollLeft=0;
 })
 .catch(function(){btn.disabled=false;msg.textContent='⚠️ Something went wrong, please try again.'});
}
function countUp(el,to){var from=parseInt(el.dataset.v||'0',10)||0,start=null;el.dataset.v=to;function step(t){if(!start)start=t;var p=Math.min(1,(t-start)/1100);p=1-Math.pow(1-p,3);el.textContent=Math.round(from+(to-from)*p).toLocaleString();if(p<1)requestAnimationFrame(step)}requestAnimationFrame(step)}
var statsBtn=document.getElementById('stats-refresh');
function loadStats(manual){
 if(statsBtn){statsBtn.disabled=true;statsBtn.classList.add('spinning')}
 return fetch('/api/stats').then(function(r){return r.json()}).then(function(d){
  countUp(document.getElementById('stat-total'),d.total||0);
  countUp(document.getElementById('stat-today'),d.today||0);
  var eps=Object.keys(d.by_endpoint||{}).map(function(k){return{endpoint:k,count:d.by_endpoint[k]}}).sort(function(a,b){return b.count-a.count});
  var max=Math.max.apply(null,eps.map(function(x){return x.count}).concat([1]));
  document.getElementById('ep-chart').innerHTML=eps.map(function(x){
    return '<div class="ep-row"><div class="ep-name">'+esc(x.endpoint)+'</div><div class="ep-track"><div class="ep-fill" data-w="'+Math.round(x.count/max*100)+'"></div></div><div class="ep-count">'+x.count+'</div></div>';
  }).join('')||'<div class="live">No requests yet</div>';
  var days=d.last_7_days||[],dmax=Math.max.apply(null,days.map(function(x){return x.count}).concat([1]));
  var names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  document.getElementById('week-chart').innerHTML=days.map(function(x){
    var dt=new Date(x.date+'T00:00:00');
    return '<div class="day"><div class="day-count">'+x.count+'</div><div class="day-bar" data-h="'+Math.max(4,Math.round(x.count/dmax*58))+'"></div><div class="day-label">'+names[dt.getDay()]+'<br>'+x.date.slice(8)+'</div></div>';
  }).join('');
  requestAnimationFrame(function(){requestAnimationFrame(function(){
    document.querySelectorAll('.ep-fill').forEach(function(el){el.style.width=el.dataset.w+'%'});
    document.querySelectorAll('.day-bar').forEach(function(el){el.style.height=el.dataset.h+'px'});
  })});
  document.getElementById('stats-updated').textContent='Live · Updated '+new Date().toLocaleTimeString()+' · every 30 seconds';
 }).catch(function(){}).then(function(){if(statsBtn){statsBtn.disabled=false;statsBtn.classList.remove('spinning')}});
}
loadStats();setInterval(function(){loadStats()},30000);
if(statsBtn)statsBtn.addEventListener('click',function(){loadStats(true)});
btn.addEventListener('click',run);
q.addEventListener('keydown',function(e){if(e.key==='Enter')run()});
</script>
</body></html>`,{headers:{"Content-Type":"text/html; charset=utf-8"}});
      }
      if(u.pathname==="/api/img"||u.pathname==="/api/img/random"||u.pathname==="/api/img/status"){
        const target="https://lk-img.devofc.workers.dev"+(u.pathname==="/api/img/status"?"/api/status":u.pathname)+u.search;
        const r=await (env.IMG?env.IMG.fetch(target,{headers:{"User-Agent":UA}}):fetch(target,{headers:{"User-Agent":UA}}));
        return new Response(r.body,{status:r.status,headers:{"Content-Type":r.headers.get("Content-Type")||"application/json","Access-Control-Allow-Origin":"*","Cache-Control":"public, max-age=300"}});
      }
      if(u.pathname==="/api/stats")return json(await getStats(env));
      if(u.pathname==="/api/status")return json({indexed:INDEX.length,crawling:false,log:["cloudflare workers native"],runtime:"cloudflare-workers"});
      if(u.pathname==="/api/search"){
        const hits=searchPapers(q.get("q")||"",origin);
        return json({status:!!hits.length,count:hits.length,result:hits,results:hits},{"Cache-Control":"public, max-age=3600"});
      }
      if(u.pathname==="/api/cover"){
        const title=(q.get("title")||"Past Paper").slice(0,90),source=(q.get("source")||"LK PassPaper").slice(0,40);
        return new Response(coverSvg(title,source),{headers:{"Content-Type":"image/svg+xml","Cache-Control":"public, max-age=86400"}});
      }
      if(u.pathname==="/api/download"||u.pathname==="/api/paper"){
        let url=q.get("url")||"";
        if(!url){
          const words=(q.get("q")||"").toLowerCase().split(/\s+/).filter(Boolean);
          const hits=INDEX.filter(([a,t])=>words.every(w=>(a+" "+t).toLowerCase().includes(w)));
          hits.sort((a,b)=>words.filter(w=>b[1].toLowerCase().includes(w)).length-words.filter(w=>a[1].toLowerCase().includes(w)).length);
          if(!hits.length)return json({error:"no paper found",q:q.get("q")||""});
          url=hits[0][0];
        }
        if(!/^https?:\/\//.test(url))return json({error:"bad url"});
        const r=await fetch(url,{headers:{"User-Agent":UA}});
        if(!r.ok)return json({error:"fetch failed "+r.status,url});
        let name=decodeURIComponent(url.replace(/\/$/,"").split("/").pop()||"paper.pdf");
        if(!/\.pdf$/i.test(name))name+=".pdf";
        return new Response(r.body,{headers:{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${name.replace(/"/g,"")}"`}});
      }
      if(u.pathname==="/api/image"){
        const url=q.get("url")||"";
        if(!/^https?:\/\//.test(url))return json({error:"bad url"});
        const r=await fetch(url,{headers:{"User-Agent":UA}});
        if(!r.ok)return json({error:"fetch failed "+r.status});
        return new Response(r.body,{headers:{"Content-Type":r.headers.get("content-type")||"image/jpeg","Cache-Control":"public, max-age=86400"}});
      }
      if(u.pathname==="/api/news"){
        const limit=Math.min(parseInt(q.get("limit")||"20")||20,100);
        const query=q.get("q")||"",lang=q.get("lang")||"si";
        let data=null;
        try{
          const cached=env.CACHE?await env.CACHE.get(`news_${lang}`,"json"):null;
          if(cached){data=cached.data;
            if(Date.now()-cached.at>600000)ctx.waitUntil((async()=>{const fresh=await refreshNews(lang);
              if(fresh.length>=10)await env.CACHE.put(`news_${lang}`,JSON.stringify({at:Date.now(),data:fresh}));})());
          }
        }catch{}
        if(!data||data.length<10){
          const fresh=await refreshNews(lang);
          if(fresh.length>=(data?data.length:0))data=fresh;
          if(data&&data.length>=10&&env.CACHE)ctx.waitUntil(env.CACHE.put(`news_${lang}`,JSON.stringify({at:Date.now(),data})));
        }
        let out=data;
        if(lang==="si")out=out.filter(d=>SI.test(d.title));
        else if(lang==="en")out=out.filter(d=>!SI.test(d.title));
        if(query){
          const words=query.toLowerCase().split(/\s+/);
          const bySource=out.filter(d=>d.source.toLowerCase().includes(query.toLowerCase()));
          const hits=bySource.length?bySource:out.filter(d=>words.every(w=>(d.title+" "+d.description+" "+d.source).toLowerCase().includes(w)));
          if(!bySource.length){
            const found=await searchNews(query,limit,lang);
            out=found.length?found:(hits.length?hits:out);
          }else out=hits;
        }
        out=out.slice(0,limit).map(d=>({...d,imageProxy:d.image?`${origin}/api/image?url=${encodeURIComponent(d.image)}`:d.image}));
        return json({status:!!out.length,count:out.length,result:out,results:out});
      }
      if(u.pathname==="/api/sites")return json({sites:SITES.map(([name,url])=>({name,url}))});
      return new Response("not found",{status:404});
    }catch(e){return json({error:String(e&&e.message||e)},{status:500});}
  }
};
