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

// --- Pinterest image search (Pinterest.com only, strict relevance) ---
const pinKey=u=>{const m=String(u||'').match(/pinimg\.com\/(?:originals|\d+x(?:\d+)?)\/(.+)$/);return m?m[1].split('?')[0]:String(u||'');};
const pinOrig=u=>String(u||'').replace(/i\.pinimg\.com\/(?:\d+x\d*|564x|736x|474x|236x)\//,'i.pinimg.com/originals/');
const pinNorm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/w/g,'v').replace(/rajamaha/g,'raja maha').replace(/viharaya/g,'vihara').replace(/[^a-z0-9\u0D80-\u0DFF]+/g,' ').replace(/\s+/g,' ').trim();
const PIN_STOP=new Set(['the','and','for','with','from','this','that','image','images','photo','photos','picture','pictures','pin','pins','pinterest','sri','lanka']);
function pinWords(q){return [...new Set(pinNorm(q).split(' ').filter(w=>w.length>=3&&!PIN_STOP.has(w)))];}
function pinWordHit(word,hay){
  if(hay.includes(word))return true;
  const stem=word.replace(/(ies|es|s)$/,'');
  if(stem.length>=3&&hay.includes(stem))return true;
  // compound/hashtag forms e.g. goofycat, aestheticwallpaper
  return word.length>=3&&hay.replace(/ /g,'').includes(word);
}
function pinScore(q,item){
  const words=pinWords(q); if(!words.length)return 0;
  const title=pinNorm(item._title), all=pinNorm(item._all);
  const matched=words.filter(w=>pinWordHit(w,all));
  const titleMatched=words.filter(w=>pinWordHit(w,title));
  // Distinctive word = longest query word (e.g. maligavila). It MUST match,
  // so "Muthiyangana Rajamaha Viharaya" can never pass for maligavila query.
  const distinctive=[...words].sort((a,b)=>b.length-a.length)[0];
  if(!pinWordHit(distinctive,all))return -1;
  const need=words.length===1?1:words.length===2?2:Math.ceil(words.length*0.66);
  if(matched.length<need&&!pinWordHit(distinctive,title))return -1;
  let score=matched.length*30+titleMatched.length*25;
  if(title.includes(pinNorm(q)))score+=120;
  else if(all.includes(pinNorm(q)))score+=70;
  if(matched.length===words.length)score+=40;
  score-=item._pos*0.15;
  if(item.width&&item.height&&item.width>=700)score+=5;
  return score;
}
async function pinterestPage(q,bookmark){
  const out=[];
  try{
    const data=JSON.stringify({options:{query:q,scope:"pins",bookmarks:[bookmark||""],page_size:50,redux_normalize_feed:true},context:{}});
    const url="https://www.pinterest.com/resource/BaseSearchResource/get/?source_url="+encodeURIComponent("/search/pins/?q="+q)+"&data="+encodeURIComponent(data);
    const c=new AbortController();const t=setTimeout(()=>c.abort(),9000);
    let root=null;
    try{const r=await fetch(url,{headers:{"User-Agent":UA,"Accept":"application/json","X-Requested-With":"XMLHttpRequest","X-Pinterest-PWS-Handler":"www/search/[scope].js","X-Pinterest-Source-Url":"/search/pins/?q="+encodeURIComponent(q)},signal:c.signal});root=await r.json();}finally{clearTimeout(t);}
    const rr=(root&&root.resource_response)||{};
    const results=(rr.data&&rr.data.results)||[];
    results.forEach((o,i)=>{
      const orig=o.images&&o.images.orig;
      if(!orig||!orig.url||!/pinimg\.com/.test(orig.url))return;
      const board=(o.board&&o.board.name)||"";
      const rich=(o.rich_summary&&o.rich_summary.display_name)||"";
      const title=unesc(o.grid_title||o.title||rich||"").replace(/\s+/g," ").trim();
      const desc=unesc(o.description||o.alt_text||o.seo_alt_text||o.auto_alt_text||"").replace(/\s+/g," ").trim();
      out.push({
        title:(title||desc||board||q).slice(0,120),
        image:pinOrig(orig.url),
        thumbnail:orig.url.replace("/originals/","/736x/"),
        source:"pinterest",
        page:"https://www.pinterest.com/search/pins/?q="+encodeURIComponent(q),
        width:orig.width||null,height:orig.height||null,
        _title:title,_all:[title,desc,board,rich,o.link||"",o.domain||""].join(" "),_pos:i
      });
    });
    return{items:out,bookmark:rr.bookmark||null};
  }catch{return{items:out,bookmark:null};}
}
async function pinterestSearch(q,limit,env){
  const cacheKey="pin:v7strict:"+q.toLowerCase();
  if(env.CACHE){try{const c=await env.CACHE.get(cacheKey,"json");if(c&&c.length)return{results:c.slice(0,limit),cached:true,sources:{pinterest:c.length}};}catch{}}
  const words=pinWords(q);
  const distinctive=[...words].sort((a,b)=>b.length-a.length)[0];
  // Pinterest.com only. Pool: exact phrase, original, distinctive word, page 2.
  const queries=[...new Set(['"'+q+'"',q,distinctive,distinctive&&distinctive.replace(/v/g,'w'),q.replace(/v/g,'w')].filter(Boolean))];
  const pages=await Promise.all(queries.map(x=>pinterestPage(x,"")));
  let pool=pages.flatMap(p=>p.items);
  const bm=pages[1]&&pages[1].bookmark;
  if(bm){const p2=await pinterestPage(q,bm);pool=pool.concat(p2.items.map((x,i)=>({...x,_pos:50+i})));}
  const seen=new Set(),scored=[];
  for(const item of pool){
    const k=pinKey(item.image);if(seen.has(k))continue;seen.add(k);
    const score=pinScore(q,item);
    if(score<0)continue; // strict: drop unrelated, fewer/empty is fine
    const{_title,_all,_pos,...pub}=item;
    scored.push({...pub,score:Math.round(score)});
  }
  scored.sort((a,b)=>b.score-a.score);
  const merged=scored.slice(0,50);
  if(merged.length&&env.CACHE){try{await env.CACHE.put(cacheKey,JSON.stringify(merged),{expirationTtl:3600});}catch{}}
  return{results:merged.slice(0,limit),cached:false,sources:{pinterest:pool.length,matched:merged.length}};
}


// --- Wallpaper search (Pinterest.com only, strict relevance, largest first) ---
function wpQuality(w,h){
  const long=Math.max(w||0,h||0);
  if(long>=7680)return"8K";
  if(long>=3840)return"4K";
  if(long>=2560)return"2K";
  if(long>=1920)return"Full HD";
  if(long>=1280)return"HD";
  return"SD";
}
async function wallpaperSearch(q,limit,env){
  const cacheKey="wp:v1:"+q.toLowerCase();
  if(env.CACHE){try{const c=await env.CACHE.get(cacheKey,"json");if(c&&c.length)return{results:c.slice(0,limit),cached:true,sources:{pinterest:c.length}};}catch{}}
  const clean=q.replace(/\b(8k|4k|wallpapers?|backgrounds?)\b/gi," ").replace(/\s+/g," ").trim()||q;
  const queries=[...new Set([clean+" wallpaper",clean+" 8k wallpaper",clean+" 4k wallpaper",'"'+clean+'" wallpaper',clean].filter(Boolean))];
  const pages=await Promise.all(queries.map(x=>pinterestPage(x,"")));
  let pool=pages.flatMap(p=>p.items);
  const bm=pages[0]&&pages[0].bookmark;
  if(bm){const p2=await pinterestPage(clean+" wallpaper",bm);pool=pool.concat(p2.items.map((x,i)=>({...x,_pos:50+i})));}
  const seen=new Set(),scored=[];
  for(const item of pool){
    const k=pinKey(item.image);if(seen.has(k))continue;seen.add(k);
    // Strict relevance against the user's words (without wallpaper/8k filler)
    let score=pinScore(clean,item);
    if(score<0)continue;
    const hay=pinNorm(item._all);
    if(hay.includes("wallpaper"))score+=35;
    if(/\b8k\b/.test(hay))score+=25; else if(/\b4k\b/.test(hay))score+=15;
    const w=item.width||0,h=item.height||0,px=w*h;
    // Prefer largest originals: resolution is a strong ranking signal
    if(px)score+=Math.min(60,Math.log10(px)*10-50);
    if(w&&h&&h>w)score+=4; // phone-wallpaper friendly, small nudge only
    const{_title,_all,_pos,...pub}=item;
    const quality=wpQuality(w,h);
    scored.push({...pub,score:Math.round(score),quality,is_8k:Math.max(w,h)>=7680,
      megapixels:px?Math.round(px/1e5)/10:null,
      upscale_note:Math.max(w,h)>=7680?"Original is true 8K ("+w+"x"+h+")":"Original is "+(w&&h?w+"x"+h:quality)+" — upscale to 7680px on the long side for 8K"});
  }
  scored.sort((a,b)=>b.score-a.score);
  const merged=scored.slice(0,50);
  if(merged.length&&env.CACHE){try{await env.CACHE.put(cacheKey,JSON.stringify(merged),{expirationTtl:3600});}catch{}}
  return{results:merged.slice(0,limit),cached:false,sources:{pinterest:pool.length,matched:merged.length}};
}

const STAT_EPS=["/api/news","/api/search","/api/paper","/api/download","/api/cover","/api/image","/api/status","/api/sites","/api/img","/api/img/random","/api/img/status","/api/pinterest","/api/wallpaper"];
const statDay=(d=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
async function bumpStats(env,path){
  if(!env.STATS||path==="/api/stats"||path==="/api/public-stats")return;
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

// --- Token auth (admin password + API tokens, hashed in KV TOKENS) ---
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function sha256(s){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))}
async function pbkdf(pw,salt){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},k,256));}
const randHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const bearer=req=>{const a=req.headers.get('Authorization')||'';return a.startsWith('Bearer ')?a.slice(7).trim():'';};
async function makeSession(env){const s=randHex(32);await env.TOKENS.put('sess:'+await sha256(s),'1',{expirationTtl:86400});return s;}
async function isAdmin(req,env){const s=bearer(req);if(!s||!env.TOKENS)return false;return !!(await env.TOKENS.get('sess:'+await sha256(s)));}
const cookieVal=(req,name)=>{const c=req.headers.get('Cookie')||'';for(const part of c.split(';')){const i=part.indexOf('=');if(i>0&&part.slice(0,i).trim()===name)return decodeURIComponent(part.slice(i+1).trim());}return '';};
async function tokenHashIfValid(t,env){
 if(!t)return '';
 if(env.API_TOKEN&&await sha256(t)===await sha256(env.API_TOKEN))return 'env';
 if(!env.TOKENS)return '';
 const h=await sha256(t);return (await env.TOKENS.get('tok:'+h))?h:'';}
async function validApiToken(req,env,u){
 const t=(u&&u.searchParams.get('api_key'))||bearer(req)||req.headers.get('X-API-Key')||'';
 return !!(await tokenHashIfValid(t,env));}
async function loginRate(req,env){try{const ip=req.headers.get('CF-Connecting-IP')||'unknown';
 const k='rl:'+ip+':'+new Date().toISOString().slice(0,13);const v=parseInt(await env.TOKENS.get(k))||0;
 if(v>=15)return false;await env.TOKENS.put(k,String(v+1),{expirationTtl:3600});return true;}catch{return true;}}
async function handleAuth(req,env,u){
 const p=u.pathname;
 if(!env.TOKENS)return json({error:'TOKENS KV not bound'},{status:500});
 if(p==='/auth/status')return json({setupRequired:!env.ADMIN_PASSWORD&&!(await env.TOKENS.get('admin')),adminPasswordEnv:!!env.ADMIN_PASSWORD});
 if(p==='/auth/cookie'||p==='/api/auth/cookie')return json({error:'Cookie auth removed. Use ?api_key=YOUR_API_KEY'},{status:410,'Set-Cookie':'lk_api_session=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax'});
 if(p==='/auth/setup'&&req.method==='POST'){
   if(env.ADMIN_PASSWORD||await env.TOKENS.get('admin'))return json({error:'Admin password already set'},{status:409});
   const {password}=await req.json().catch(()=>({}));
   if(!password||password.length<8)return json({error:'Password must be at least 8 characters'},{status:400});
   const salt=randHex(16);
   await env.TOKENS.put('admin',JSON.stringify({salt,hash:await pbkdf(password,salt),created:new Date().toISOString()}));
   return json({ok:true,session:await makeSession(env)});}
 if(p==='/auth/login'&&req.method==='POST'){
   if(!(await loginRate(req,env)))return json({error:'Too many attempts, try later'},{status:429});
   const {password}=await req.json().catch(()=>({}));
   if(env.ADMIN_PASSWORD){
     if(!password||await sha256(password)!==await sha256(env.ADMIN_PASSWORD))return json({error:'Wrong password'},{status:401});
     return json({ok:true,session:await makeSession(env)});}
   const admin=await env.TOKENS.get('admin','json');
   if(!admin)return json({error:'Setup required first'},{status:409});
   if(!password||await pbkdf(password,admin.salt)!==admin.hash)return json({error:'Wrong password'},{status:401});
   return json({ok:true,session:await makeSession(env)});}
 if(p==='/auth/validate'||p==='/api/auth/validate'){
   let t=u.searchParams.get('api_key')||bearer(req)||req.headers.get('X-API-Key')||'';
   if(!t&&req.method==='POST'){const b=await req.json().catch(()=>({}));t=(b.token||b.api_key||'').trim();}
   if(t&&await tokenHashIfValid(t,env))return json({status:true,valid:true,message:'✅ API key is valid. Welcome to LK API - NIPUN OFC ⚡'},{'Cache-Control':'no-store'});
   return unauthorized(req,u,true);}
 if(p==='/auth/tokens'||p.startsWith('/auth/tokens/')){
   if(!(await isAdmin(req,env)))return json({error:'Admin login required'},{status:401});
   const idx=await env.TOKENS.get('token_index','json')||[];
   if(p==='/auth/tokens'&&req.method==='GET')return json({tokens:idx});
   if(p==='/auth/tokens'&&req.method==='POST'){
     const {name,custom}=await req.json().catch(()=>({}));
     let token=(custom||'').trim();
     if(token&&!/^[A-Za-z0-9._-]{6,64}$/.test(token))return json({error:'Custom token: 6-64 letters, numbers, . _ - only'},{status:400});
     if(!token)token='lk_'+randHex(24);
     const id=await sha256(token);
     if(await env.TOKENS.get('tok:'+id))return json({error:'That token already exists'},{status:409});
     const meta={id,name:(name||'Token').slice(0,60),hint:token.slice(0,4)+'…'+token.slice(-2),created:new Date().toISOString()};
     await env.TOKENS.put('tok:'+id,JSON.stringify(meta));
     idx.unshift(meta);await env.TOKENS.put('token_index',JSON.stringify(idx.slice(0,100)));
     return json({ok:true,token,name:meta.name});}
   if(req.method==='DELETE'){
     const id=decodeURIComponent(p.slice('/auth/tokens/'.length));
     await env.TOKENS.delete('tok:'+id);
     await env.TOKENS.put('token_index',JSON.stringify(idx.filter(t=>t.id!==id)));
     return json({ok:true,deleted:id});}
 }
 return json({error:'not found'},{status:404});
}

const json=(obj,extra={})=>{const{status=200,...h}=extra;return new Response(JSON.stringify(obj),{status,headers:{"Content-Type":"application/json","Access-Control-Allow-Origin":"*",...h}});};
function unauthorized(req,u,forceJson){
 const supplied=!!((u&&u.searchParams.get('api_key'))||bearer(req)||req.headers.get('X-API-Key'));
 const invalid=supplied||forceJson;
 const path=u.pathname;
 return json({
  status:false,
  code:401,
  error:invalid?"INVALID_API_KEY":"API_KEY_REQUIRED",
  message:invalid?"🚫 Invalid API key 😼 — that token is wrong or deleted. No valid token, no entry. ⚡":"🔐 API key required 😼 — this endpoint is protected by NIPUN OFC. No token, no entry. ⚡",
  hint:"Add ?api_key=YOUR_API_KEY to the endpoint URL, or send header Authorization: Bearer YOUR_TOKEN. Generate a token from the ☰ Menu on the home page.",
  endpoint:path,
  timestamp:new Date().toISOString(),
  powered_by:"NIPUN OFC · N TECH PRO"
 },{status:401,"Cache-Control":"no-store","WWW-Authenticate":"Bearer"});
}

export default{
  async fetch(req,env,ctx){
    const u=new URL(req.url),q=u.searchParams,origin=u.origin;
    if(req.method==="OPTIONS")return new Response(null,{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization, X-API-Key, Content-Type","Access-Control-Allow-Methods":"GET, POST, DELETE, OPTIONS"}});
    if(u.pathname.startsWith("/api/")&&u.pathname!=="/api/auth/cookie"&&u.pathname!=="/api/stats"&&u.pathname!=="/api/public-stats")ctx.waitUntil(bumpStats(env,u.pathname));
    try{
      if(u.pathname.startsWith("/auth/")||u.pathname==="/api/auth/cookie"||u.pathname==="/api/auth/validate")return await handleAuth(req,env,u);
      if(u.pathname.startsWith("/api/")&&u.pathname!=="/api/stats"&&u.pathname!=="/api/public-stats"&&!(await validApiToken(req,env,u)))
        return unauthorized(req,u);
      if(u.pathname==="/"){
        return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>LK API - NIPUN OFC</title><style>
*{box-sizing:border-box}html,body{overflow-x:hidden;margin:0;padding:0}body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:radial-gradient(1000px 500px at 80% -10%,#1d3a5f,transparent),#0f172a;color:#e2e8f0;min-height:100vh}
.wrap{width:100%;max-width:1280px;margin:0 auto;padding:clamp(14px,3vw,34px) clamp(12px,3.5vw,40px) 34px}
.topbar{display:flex;gap:10px;align-items:flex-start;justify-content:space-between}.topbar>div:first-child{flex:1 1 auto;min-width:0}
h1{color:#facc15;margin:0 0 4px;font-size:clamp(16px,5.4vw,42px);line-height:1.12;white-space:nowrap;letter-spacing:-.02em}
.sub{color:#94a3b8;margin:0 0 20px;font-size:clamp(13px,2vw,16px);line-height:1.55}
.menuwrap{position:relative;flex:0 0 auto}
.menubtn{white-space:nowrap}.menubtn,.btn{border:1px solid #475569;background:#1e293b;color:#facc15;border-radius:12px;padding:10px 14px;font-weight:800;cursor:pointer;font-size:14px;text-decoration:none;display:inline-block}
.menubtn:hover,.btn:hover{border-color:#facc15}.btn.primary{background:#facc15;color:#0f172a;border-color:#facc15}.btn.danger{color:#fca5a5}.btn.small{padding:7px 11px;font-size:12.5px;border-radius:99px}
.dropdown{display:none;position:absolute;right:0;top:calc(100% + 8px);width:240px;background:#16233d;border:1px solid #334155;border-radius:16px;padding:8px;z-index:50;box-shadow:0 18px 44px rgba(0,0,0,.5)}
.dropdown.open{display:block;animation:fadeUp .25s ease both}
.dropdown button{display:block;width:100%;text-align:left;background:none;border:0;color:#e2e8f0;padding:11px 12px;border-radius:10px;cursor:pointer;font-size:14px;font-weight:650}
.dropdown button:hover{background:#1e293b;color:#facc15}
.tokenstate{font-size:12px;color:#94a3b8;padding:8px 12px;border-top:1px solid #334155;margin-top:6px;line-height:1.5}
.banner{display:none;background:linear-gradient(90deg,#713f12,#854d0e);border:1px solid #facc15;color:#fef9c3;border-radius:14px;padding:13px 15px;margin:0 0 16px;font-size:14px;line-height:1.5}
.banner.show{display:block}
h2{color:#facc15;font-size:clamp(17px,2.4vw,21px);margin:28px 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:12px}
.card{background:linear-gradient(145deg,#1e293b,#18263f);border:1px solid #334155;border-radius:16px;padding:15px 16px;cursor:pointer;transition:transform .15s,border-color .15s;display:flex;flex-direction:column;gap:6px;min-width:0}
.card:hover{border-color:#facc15;transform:translateY(-2px)}
.path{color:#93c5fd;font-family:ui-monospace,monospace;font-size:14px;font-weight:700;overflow-wrap:anywhere}
.desc{color:#cbd5e1;font-size:13.5px;line-height:1.5;flex:1}
.cardbtns{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
@keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes shine{from{background-position:0% 50%}to{background-position:200% 50%}}
@keyframes pulseDot{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes spin{to{transform:rotate(360deg)}}
.analysis{background:linear-gradient(145deg,#1e293b,#16233d);border:1px solid #334155;border-radius:18px;padding:14px 16px;margin:0 0 8px;animation:fadeUp .6s ease both;box-shadow:0 10px 28px rgba(0,0,0,.3)}
.analysis-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.analysis h3{margin:0;color:#facc15;font-size:16px;flex:1;min-width:150px}
.live{color:#94a3b8;font-size:11.5px;margin:5px 0 11px}.live-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#4ade80;margin-right:5px;animation:pulseDot 1.6s infinite}
.statgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:13px;max-width:560px}
.statbox{background:#0f172a;border:1px solid #334155;border-radius:13px;padding:10px;text-align:center}
.statnum{font-size:26px;font-weight:900;background:linear-gradient(90deg,#facc15,#f97316,#facc15);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shine 3s linear infinite}
.statlabel{color:#cbd5e1;font-size:11.5px;margin-top:2px}
.charts{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:18px;align-items:start}.charts>div{min-width:0}
.charttitle{font-weight:750;font-size:12.5px;margin:0 0 8px}
.ep-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(24px,1fr) 28px;gap:7px;align-items:center;margin:4px 0;font-size:11px}
.ep-name{color:#93c5fd;font-family:ui-monospace,monospace;overflow-wrap:anywhere;min-width:0}
.ep-track{background:#0f172a;border-radius:99px;height:8px;overflow:hidden}.ep-fill{height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#38bdf8,#facc15);transition:width .9s cubic-bezier(.22,1,.36,1)}
.ep-count{color:#facc15;font-weight:800;text-align:right}
.week{display:flex;align-items:flex-end;gap:5px;height:122px}
.day{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;height:100%;justify-content:flex-end;min-width:0}
.day-bar{width:100%;max-width:30px;min-height:3px;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#facc15,#f97316);height:3px;transition:height .9s}
.day-count{color:#facc15;font-weight:800;font-size:10.5px}.day-label{color:#94a3b8;font-size:9.5px;text-align:center;line-height:1.25}
.refreshbtn .ric{display:inline-block}.refreshbtn.spinning .ric{animation:spin .7s linear infinite}
.searchrow{display:flex;gap:9px;max-width:760px}.searchrow input{flex:1;min-width:0;padding:14px 16px;border-radius:14px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:16px;outline:none}.searchrow input:focus{border-color:#facc15}
.imgrow{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:14px 2px 10px;-webkit-overflow-scrolling:touch}
.imgcard{flex:0 0 min(250px,78vw);scroll-snap-align:start;background:#1e293b;border:1px solid #334155;border-radius:16px;overflow:hidden;color:#e2e8f0;text-decoration:none}
.imgcard:first-child{flex-basis:min(320px,86vw);border-color:#facc15}.imgcard img{width:100%;height:185px;object-fit:cover;display:block;background:#0b1220}.imgcard:first-child img{height:225px}
.imgcard .t{padding:10px 12px;font-size:13px;line-height:1.4}.rank{color:#facc15;font-weight:800}.imgmsg{color:#94a3b8;padding:14px 2px;font-size:14.5px}
.foot{color:#94a3b8;font-size:13px;line-height:1.75;margin-top:36px;padding-top:18px;border-top:1px solid #334155;text-align:center}.foot b{color:#facc15}.foot a{color:#93c5fd;text-decoration:none}
.modal{display:none;position:fixed;inset:0;background:rgba(2,6,23,.78);z-index:100;padding:14px;align-items:center;justify-content:center}
.modal.open{display:flex}
.sheet{background:#16233d;border:1px solid #475569;border-radius:20px;width:100%;max-width:760px;max-height:92vh;overflow:auto;padding:20px;animation:fadeUp .3s ease both}
.sheet h3{margin:0 0 6px;color:#facc15;font-size:19px;overflow-wrap:anywhere}.sheet p{color:#94a3b8;font-size:13.5px;line-height:1.55}
.sheet label{display:block;font-size:13px;font-weight:700;margin:14px 0 6px;color:#e2e8f0}
.sheet input{width:100%;padding:13px 14px;border-radius:12px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:15px;outline:none}.sheet input:focus{border-color:#facc15}
.sheet .row{display:flex;gap:9px;flex-wrap:wrap;margin-top:18px}
pre.json{background:#020617;border:1px solid #334155;border-radius:14px;padding:14px;overflow:auto;max-height:55vh;font-size:12.5px;line-height:1.55;color:#a5f3fc;white-space:pre-wrap;overflow-wrap:anywhere}
.viewimg{max-width:100%;border-radius:14px;display:block;margin:10px auto}
.tokrow{display:flex;gap:8px;align-items:center;justify-content:space-between;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:11px 13px;margin:8px 0;font-size:13.5px}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(80px);background:#facc15;color:#0f172a;font-weight:850;padding:12px 18px;border-radius:99px;z-index:200;transition:transform .3s;font-size:14px;max-width:92vw;text-align:center}
.toast.show{transform:translateX(-50%)}
@media(max-width:640px){.charts{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:11px}.ep-row{font-size:9.5px;grid-template-columns:minmax(0,1.25fr) minmax(16px,.75fr) 19px}.week{height:106px;gap:3px}.statnum{font-size:22px}.menubtn{padding:9px 11px}}
</style></head><body><div class="wrap">
<div class="topbar"><div><h1>🇱🇰 LK API - NIPUN OFC</h1><p class="sub">News + Pass Papers + Image Search API — Cloudflare Workers<br>🔐 API key required · Add <b>?api_key=YOUR_API_KEY</b> to any endpoint · Tap Test to view JSON here</p></div>
<div class="menuwrap"><button class="menubtn" id="menubtn" type="button">☰ Menu</button>
<div class="dropdown" id="dropdown">
<button data-act="login" id="menu-login">🔐 Login</button>
<button data-act="generate" class="admin-only" style="display:none">🔑 Generate Token</button>
<button data-act="manage" class="admin-only" style="display:none">🗂️ Manage / Delete Tokens</button>
<button data-act="settoken" class="admin-only" style="display:none">📌 Set API Token</button>
<button data-act="logout" class="admin-only" style="display:none">🚪 Logout Admin</button>
<div class="tokenstate admin-only" id="tokenstate" style="display:none">Checking…</div>
</div></div></div>
<div class="banner" id="setupbanner">⚠️ <b>First-time setup:</b> set your admin password now to protect token generation. <button class="btn small primary" id="setupbtn" type="button" style="margin-left:8px">Set Password</button></div>
<section class="analysis"><div class="analysis-head"><h3>📊 API Analysis</h3><button class="btn small refreshbtn" id="stats-refresh" type="button"><span class="ric">↻</span> Refresh</button></div>
<div class="live"><span class="live-dot"></span><span id="stats-updated">Live · Updates every 30 seconds</span></div>
<div class="statgrid"><div class="statbox"><div class="statnum" id="stat-total">0</div><div class="statlabel">Total Requests</div></div><div class="statbox"><div class="statnum" id="stat-today">0</div><div class="statlabel">Requests Today</div></div></div>
<div class="charts"><div><div class="charttitle">🔥 By Endpoint</div><div id="ep-chart"><div class="live">Loading…</div></div></div>
<div><div class="charttitle">📅 Last 7 Days</div><div class="week" id="week-chart"></div></div></div></section>
<div id="sections"></div>
<h2>🖼️ Image Search</h2>
<div class="searchrow"><input id="imgq" type="search" placeholder="e.g. Sri Lanka, cat, Maligavila" enterkeyhint="search"><button class="btn primary" id="imgbtn" type="button">Search</button></div>
<div id="imgmsg" class="imgmsg">Type what you want and tap Search 👆 Best matches first — scroll sideways 👉</div><div id="imgrow" class="imgrow"></div>
<div id="imgsection"></div>
<div id="pinsection"></div>
<div id="wpsection"></div>
<footer class="foot">⚡ Powered by <b>NIPUN OFC</b> · N TECH PRO<br>Built by Nipun Dhanujaya · <a href="https://devofc.top">devofc.top</a><br>© NIPUN OFC — LK API</footer>
</div>
<div class="modal" id="modal"><div class="sheet" id="sheet"></div></div>
<div class="toast" id="toast"></div>
<script>
var EPS=[
["📰 News",[["/api/news","Latest 20 Sinhala news items — title, description, body, image, source and date"],["/api/news?lang=en","English news — latest Sri Lanka news in English"],["/api/news?q=hiru","Search news by keyword or source — e.g. hiru, derana, cricket"]]],
["📄 Pass Papers",[["/api/search?q=2025%20AL%20ICT","Search past papers — results with title, description and cover image"],["/api/paper?q=2025%20AL%20ICT","Download the best-matching paper PDF directly"],["/api/download?q=2025%20AL%20ICT","PDF download — by ?q= search or a direct ?url= link"],["/api/cover?title=2025%20A%2FL%20ICT&source=PACE%20Institute","Paper cover image — pass ?title= and ?source="]]],
["🛠️ Other",[["/api/image?url=https%3A%2F%2Fwww.google.com%2Ffavicon.ico","Image proxy — pass an image link as ?url= to load it"],["/api/status","API status — indexed paper count and runtime"],["/api/sites","List of news and paper source sites"],["/api/stats","Request analytics — total, today, by endpoint, last 7 days"]]]];
var IMGEPS=[["🖼️ Image API Endpoints",[["/api/img?q=Sri%20Lanka&limit=20","Image search — best matches first (limit up to 50, safe=strict|moderate|off)"],["/api/img?q=cat&limit=10","Example — put your search term in ?q="],["/api/img/random?q=nature","One random image — set the topic with ?q="],["/api/img/status","Image API status"]]]];
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function card(u,d){return '<div class="card" data-url="'+esc(u)+'"><div class="path">'+esc(decodeURIComponent(u))+'</div><div class="desc">'+esc(d)+'</div><div class="cardbtns"><button class="btn small primary" data-b="test" type="button">▶ Test</button><button class="btn small" data-b="copy" type="button">🔗 Copy URL</button><button class="btn small" data-b="open" type="button">↗ Open</button></div></div>'}
function render(list){return list.map(function(s){return '<h2>'+s[0]+'</h2><div class="grid">'+s[1].map(function(e){return card(e[0],e[1])}).join('')+'</div>'}).join('')}
document.getElementById('sections').innerHTML=render(EPS);
document.getElementById('imgsection').innerHTML=render(IMGEPS);
var PINEPS=[["📌 Pinterest API Endpoints",[["/api/pinterest?q=cat&limit=20","Pinterest image search — HD pins, best matches first (limit up to 50)"],["/api/pinterest?q=Sri%20Lanka&limit=10","Example — put your search term in ?q="]]]];
document.getElementById('pinsection').innerHTML=render(PINEPS);
var WPEPS=[["🖼️ Wallpaper 8K API Endpoints",[["/api/wallpaper?q=nature&limit=20","Wallpaper search — Pinterest HD/4K/8K wallpapers, largest originals first (limit up to 50)"],["/api/wallpaper?q=anime&limit=10","Example — put your wallpaper topic in ?q="]]]];
document.getElementById('wpsection').innerHTML=render(WPEPS);
function toast(m){var t=document.getElementById('toast');t.textContent=m;t.classList.add('show');setTimeout(function(){t.classList.remove('show')},2600)}
function apiToken(){return localStorage.getItem('lk_api_token')||''}
function session(){return sessionStorage.getItem('lk_admin_session')||''}
function apiFetch(u,opts){opts=opts||{};opts.headers=opts.headers||{};if(apiToken())opts.headers['Authorization']='Bearer '+apiToken();return fetch(u,opts)}
function tokenState(){document.getElementById('tokenstate').innerHTML=apiToken()?'✅ API key saved on this device':'⚠️ No API token saved — generate or set one'}
function renderMenu(){var logged=!!session();var li=document.getElementById('menu-login');if(li)li.style.display=logged?'none':'block';document.querySelectorAll('.admin-only').forEach(function(el){el.style.display=logged?(el.id==='tokenstate'?'block':'block'):'none'});if(logged)tokenState()}
tokenState();renderMenu();
var modal=document.getElementById('modal'),sheet=document.getElementById('sheet');
function openSheet(html){sheet.innerHTML=html;modal.classList.add('open')}
function closeSheet(){modal.classList.remove('open')}
modal.addEventListener('click',function(e){if(e.target===modal)closeSheet()});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeSheet()});
function needToken(){openSheet('<h3>🔐 API Token Needed</h3><p>This API is protected. Generate a token from the ☰ Menu (admin password required), or set an existing token. It is saved on this device and added as ?api_key= when you open an endpoint.</p><div class="row"><button class="btn primary" onclick="closeSheet();startGenerate()">🔑 Generate Token</button><button class="btn" onclick="closeSheet();setTokenFlow()">📌 Set Token</button><button class="btn" onclick="closeSheet()">Close</button></div>')}
async function testEndpoint(u,openIt){
 if(!apiToken()){needToken();return}
 openSheet('<h3>'+esc(decodeURIComponent(u))+'</h3><p>⏳ Loading…</p>');
 var t0=performance.now();
 try{
  var r=await apiFetch(u);var ms=Math.round(performance.now()-t0);var ct=r.headers.get('content-type')||'';
  if(r.status===401){openSheet('<h3>🔐 Token Rejected</h3><p>Your saved token is invalid or was deleted. Generate or set a new one.</p><div class="row"><button class="btn primary" onclick="closeSheet();startGenerate()">🔑 Generate Token</button><button class="btn" onclick="closeSheet()">Close</button></div>');return}
  if(ct.indexOf('json')>-1){var d=await r.json();var full=JSON.stringify(d,null,2);var txt=full;if(txt.length>30000)txt=txt.slice(0,30000)+'\\n… (truncated in view)';
   openSheet('<h3>'+esc(decodeURIComponent(u))+'</h3><p>Status '+r.status+' · '+ms+' ms · JSON</p><pre class="json">'+esc(txt)+'</pre><div class="row"><button class="btn primary" id="cpjson">📋 Copy JSON</button><button class="btn" id="cpurl">🔗 Copy URL</button><button class="btn" id="openweb">↗ Open</button><button class="btn" onclick="closeSheet()">Close</button></div>');
   document.getElementById('cpjson').onclick=function(){copyText(full,'📋 JSON copied')};
   document.getElementById('cpurl').onclick=function(){copyEp(u)};
   document.getElementById('openweb').onclick=function(){openEndpoint(u)};}
  else{var blob=await r.blob();var url=URL.createObjectURL(blob);
   if(ct.indexOf('image')>-1&&!openIt){openSheet('<h3>'+esc(decodeURIComponent(u))+'</h3><p>Status '+r.status+' · '+ms+' ms · '+esc(ct)+'</p><img class="viewimg" src="'+url+'"><div class="row"><button class="btn primary" id="cpurl">🔗 Copy URL</button><button class="btn" id="openweb">↗ Open</button><button class="btn" onclick="closeSheet()">Close</button></div>');document.getElementById('cpurl').onclick=function(){copyEp(u)};document.getElementById('openweb').onclick=function(){openEndpoint(u)}}
   else{window.open(url,'_blank');openSheet('<h3>'+esc(decodeURIComponent(u))+'</h3><p>Status '+r.status+' · '+ms+' ms · '+esc(ct)+'<br>Opened in a new tab with ?api_key= in the link.</p><div class="row"><button class="btn primary" id="cpurl">🔗 Copy URL</button><button class="btn" id="openweb">↗ Open</button><a class="btn" href="'+url+'" download>⬇ Download</a><button class="btn" onclick="closeSheet()">Close</button></div>');document.getElementById('cpurl').onclick=function(){copyEp(u)};document.getElementById('openweb').onclick=function(){openEndpoint(u)}}}
 }catch(e){openSheet('<h3>⚠️ Failed</h3><p>'+esc(e.message)+'</p><div class="row"><button class="btn" onclick="closeSheet()">Close</button></div>')}
}
async function copyText(txt,msg){try{await navigator.clipboard.writeText(txt);toast(msg)}catch(e){var ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();try{document.execCommand('copy');toast(msg)}catch(_){prompt('Copy:',txt)}ta.remove()}}
function withKey(u,key){return location.origin+u+(u.indexOf('?')>-1?'&':'?')+'api_key='+key}
async function copyEp(u){copyText(withKey(u,'YOUR_API_KEY'),'🔗 URL copied — replace YOUR_API_KEY')}
function openEndpoint(u){
 if(!apiToken()){needToken();return}
 window.open(withKey(u,encodeURIComponent(apiToken())),'_blank');}
document.addEventListener('click',function(e){
 var b=e.target.closest('[data-b]');var c=e.target.closest('.card');
 if(b&&c){e.stopPropagation();var u=c.dataset.url;if(b.dataset.b==='test')testEndpoint(u);else if(b.dataset.b==='copy')copyEp(u);else openEndpoint(u);return}
 if(c)testEndpoint(c.dataset.url);
});
var dd=document.getElementById('dropdown');
document.getElementById('menubtn').addEventListener('click',function(e){e.stopPropagation();dd.classList.toggle('open')});
document.addEventListener('click',function(e){if(!e.target.closest('.menuwrap'))dd.classList.remove('open')});
dd.addEventListener('click',function(e){var a=e.target.dataset&&e.target.dataset.act;if(!a)return;dd.classList.remove('open');
 if(a==='login')passwordFlow(function(){renderMenu()});else if(a==='generate')startGenerate();else if(a==='manage')startManage();else if(a==='settoken')setTokenFlow();
 else if(a==='logout'){sessionStorage.removeItem('lk_admin_session');renderMenu();toast('🚪 Admin logged out')}});
async function authStatus(){try{var r=await fetch('/auth/status');return await r.json()}catch(e){return{}}}
authStatus().then(function(d){if(d.setupRequired)document.getElementById('setupbanner').classList.add('show')});
document.getElementById('setupbtn').addEventListener('click',function(){passwordFlow(function(){document.getElementById('setupbanner').classList.remove('show');startGenerate()})});
async function passwordFlow(next){
 var st=await authStatus();
 if(session()&&!st.setupRequired){next();return}
 var setup=st.setupRequired;
 openSheet('<h3>'+(setup?'🛡️ Set Admin Password':'🔐 Admin Login')+'</h3><p>'+(setup?'First-time setup: choose a strong password. It protects token generation and deletion.':'Enter your admin password to continue.')+'</p><label>Password</label><input id="pw" type="password" autocomplete="'+(setup?'new-password':'current-password')+'">'+(setup?'<label>Confirm Password</label><input id="pw2" type="password" autocomplete="new-password">':'')+'<p id="pwerr" style="color:#fca5a5"></p><div class="row"><button class="btn primary" id="pwgo">'+(setup?'Set Password':'Login')+'</button><button class="btn" onclick="closeSheet()">Cancel</button></div>');
 document.getElementById('pw').focus();
 document.getElementById('pwgo').onclick=async function(){
  var pw=document.getElementById('pw').value;
  if(setup&&pw!==document.getElementById('pw2').value){document.getElementById('pwerr').textContent='Passwords do not match';return}
  var r=await fetch(setup?'/auth/setup':'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw})});
  var d=await r.json().catch(function(){return{}});
  if(!r.ok){document.getElementById('pwerr').textContent=d.error||'Failed';return}
  sessionStorage.setItem('lk_admin_session',d.session);document.getElementById('setupbanner').classList.remove('show');renderMenu();toast('✅ Admin logged in');next();
 };
}
function startGenerate(){passwordFlow(function(){
 openSheet('<h3>🔑 Generate API Token</h3><p>Leave custom token empty for a strong random token, or type your own like <b>Nipun1415</b> (6–64 letters/numbers . _ -). Custom tokens are easier to guess — longer is safer.</p><label>Token Name</label><input id="tname" placeholder="e.g. My Bot"><label>Custom Token (optional)</label><input id="tcustom" placeholder="e.g. Nipun1415" autocomplete="off"><p id="terr" style="color:#fca5a5"></p><div class="row"><button class="btn primary" id="tgo">Generate</button><button class="btn" onclick="closeSheet()">Cancel</button></div>');
 document.getElementById('tgo').onclick=async function(){
  var r=await fetch('/auth/tokens',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session()},body:JSON.stringify({name:document.getElementById('tname').value,custom:document.getElementById('tcustom').value.trim()})});
  var d=await r.json().catch(function(){return{}});
  if(!r.ok){document.getElementById('terr').textContent=d.error||'Failed';return}
  localStorage.setItem('lk_api_token',d.token);tokenState();
  openSheet('<h3>✅ Token Generated</h3><p>Saved on this device automatically. Copy it now for your bot/app — it will not be shown again. Use header <b>Authorization: Bearer YOUR_TOKEN</b> or <b>X-API-Key</b>.</p><pre class="json">'+esc(d.token)+'</pre><div class="row"><button class="btn primary" id="tcopy">📋 Copy Token</button><button class="btn" onclick="closeSheet();loadStats()">Done</button></div>');
  document.getElementById('tcopy').onclick=function(){navigator.clipboard.writeText(d.token);toast('📋 Token copied')};
 };
})}
function startManage(){passwordFlow(async function(){
 openSheet('<h3>🗂️ Manage Tokens</h3><p>⏳ Loading…</p>');
 var r=await fetch('/auth/tokens',{headers:{'Authorization':'Bearer '+session()}});var d=await r.json().catch(function(){return{}});
 if(!r.ok){openSheet('<h3>⚠️ Failed</h3><p>'+esc(d.error||r.status)+'</p><div class="row"><button class="btn" onclick="closeSheet()">Close</button></div>');return}
 var rows=(d.tokens||[]).map(function(t){return '<div class="tokrow"><div><b>'+esc(t.name||'Token')+'</b><br><span style="color:#94a3b8;font-size:12px">'+esc(t.hint||'')+' · '+esc((t.created||'').slice(0,10))+'</span></div><button class="btn small danger" data-del="'+esc(t.id)+'">🗑 Delete</button></div>'}).join('')||'<p>No tokens yet.</p>';
 openSheet('<h3>🗂️ Manage Tokens</h3><p>Deleting a token stops it working immediately.</p>'+rows+'<div class="row"><button class="btn primary" onclick="startGenerate()">🔑 Generate New</button><button class="btn" onclick="closeSheet()">Close</button></div>');
 sheet.querySelectorAll('[data-del]').forEach(function(btn){btn.onclick=async function(){
  if(!confirm('Delete this token?'))return;
  var rr=await fetch('/auth/tokens/'+encodeURIComponent(btn.dataset.del),{method:'DELETE',headers:{'Authorization':'Bearer '+session()}});
  if(rr.ok){toast('🗑 Token deleted');startManage()}else toast('⚠️ Delete failed');
 }});
})}
function setTokenFlow(){openSheet('<h3>📌 Set API Token</h3><p>Paste an existing token. It is checked with the server first — only a valid token is saved on this device. Open adds it as ?api_key=.</p><label>API Token</label><input id="settok" autocomplete="off" placeholder="Your token"><p id="seterr" style="color:#fca5a5;font-weight:700"></p><div class="row"><button class="btn primary" id="setgo">Check & Save Token</button><button class="btn" id="setclear">Remove Saved</button><button class="btn" onclick="closeSheet()">Cancel</button></div>');
 document.getElementById('settok').focus();
 document.getElementById('setgo').onclick=async function(){
  var v=document.getElementById('settok').value.trim(),err=document.getElementById('seterr'),go=document.getElementById('setgo');
  if(!v){err.textContent='⚠️ Enter a token first';return}
  go.disabled=true;go.textContent='⏳ Checking…';err.textContent='';
  try{
   var r=await fetch('/auth/validate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:v})});
   var d=await r.json().catch(function(){return{}});
   if(!r.ok||!d.valid){err.textContent='❌ Wrong token — not saved. Check the token and try again.';toast('❌ Wrong token — not saved');go.disabled=false;go.textContent='Check & Save Token';return}
   localStorage.setItem('lk_api_token',v);tokenState();closeSheet();toast('✅ Token valid & saved');loadStats();
  }catch(e){err.textContent='⚠️ Could not check the token — not saved. Try again.';go.disabled=false;go.textContent='Check & Save Token'}
 };
 document.getElementById('setclear').onclick=function(){localStorage.removeItem('lk_api_token');tokenState();closeSheet();toast('Token removed')};}
var q=document.getElementById('imgq'),btn=document.getElementById('imgbtn'),row=document.getElementById('imgrow'),msg=document.getElementById('imgmsg');
async function run(){var v=q.value.trim();if(!v){msg.textContent='Type something to search first';return}
 if(!apiToken()){needToken();return}
 btn.disabled=true;msg.textContent='⏳ Searching...';row.innerHTML='';
 try{var r=await apiFetch('/api/img?q='+encodeURIComponent(v)+'&limit=20');var d=await r.json();btn.disabled=false;
  var res=(d&&d.results)||[];if(!res.length){msg.textContent='No results found. Try another word.';return}
  msg.textContent='✅ '+res.length+' results — best match first ⭐ Scroll sideways 👉';
  row.innerHTML=res.map(function(x,i){return '<a class="imgcard" href="'+esc(x.image)+'" target="_blank" rel="noopener"><img loading="lazy" src="'+esc(x.thumbnail||x.image)+'" alt="'+esc(x.title)+'"><div class="t"><span class="rank">#'+(i+1)+'</span> '+esc(x.title)+'</div></a>'}).join('');row.scrollLeft=0;
 }catch(e){btn.disabled=false;msg.textContent='⚠️ Something went wrong, please try again.'}}
btn.addEventListener('click',run);q.addEventListener('keydown',function(e){if(e.key==='Enter')run()});
function countUp(el,to){var from=parseInt(el.dataset.v||'0',10)||0,start=null;el.dataset.v=to;function step(t){if(!start)start=t;var p=Math.min(1,(t-start)/900);p=1-Math.pow(1-p,3);el.textContent=Math.round(from+(to-from)*p).toLocaleString();if(p<1)requestAnimationFrame(step)}requestAnimationFrame(step)}
var statsBtn=document.getElementById('stats-refresh');
async function loadStats(){
 statsBtn.disabled=true;statsBtn.classList.add('spinning');
 try{var r=await fetch('/api/public-stats',{cache:'no-store'});if(!r.ok)throw new Error(r.status);var d=await r.json();
  countUp(document.getElementById('stat-total'),d.total||0);countUp(document.getElementById('stat-today'),d.today||0);
  var eps=Object.keys(d.by_endpoint||{}).map(function(k){return{endpoint:k,count:d.by_endpoint[k]}}).sort(function(a,b){return b.count-a.count});
  var max=Math.max.apply(null,eps.map(function(x){return x.count}).concat([1]));
  document.getElementById('ep-chart').innerHTML=eps.map(function(x){return '<div class="ep-row"><div class="ep-name">'+esc(x.endpoint)+'</div><div class="ep-track"><div class="ep-fill" data-w="'+Math.round(x.count/max*100)+'"></div></div><div class="ep-count">'+x.count+'</div></div>'}).join('');
  var days=d.last_7_days||[],dmax=Math.max.apply(null,days.map(function(x){return x.count}).concat([1])),names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  document.getElementById('week-chart').innerHTML=days.map(function(x){var dt=new Date(x.date+'T00:00:00');return '<div class="day"><div class="day-count">'+x.count+'</div><div class="day-bar" data-h="'+Math.max(4,Math.round(x.count/dmax*58))+'"></div><div class="day-label">'+names[dt.getDay()]+'<br>'+x.date.slice(8)+'</div></div>'}).join('');
  requestAnimationFrame(function(){requestAnimationFrame(function(){document.querySelectorAll('.ep-fill').forEach(function(el){el.style.width=el.dataset.w+'%'});document.querySelectorAll('.day-bar').forEach(function(el){el.style.height=el.dataset.h+'px'})})});
  document.getElementById('stats-updated').textContent='Live · Updated '+new Date().toLocaleTimeString()+' · every 30 seconds';
 }catch(e){document.getElementById('stats-updated').textContent='⚠️ Stats unavailable — tap Refresh'}
 statsBtn.disabled=false;statsBtn.classList.remove('spinning')}
loadStats();setInterval(loadStats,30000);statsBtn.addEventListener('click',loadStats);
</script></body></html>
`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"lk_api_session=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax"}});
      }
      if(u.pathname==="/api/img"||u.pathname==="/api/img/random"||u.pathname==="/api/img/status"){
        const target="https://lk-img.devofc.workers.dev"+(u.pathname==="/api/img/status"?"/api/status":u.pathname)+u.search;
        const r=await (env.IMG?env.IMG.fetch(target,{headers:{"User-Agent":UA}}):fetch(target,{headers:{"User-Agent":UA}}));
        return new Response(r.body,{status:r.status,headers:{"Content-Type":r.headers.get("Content-Type")||"application/json","Access-Control-Allow-Origin":"*","Cache-Control":"public, max-age=300"}});
      }
      if(u.pathname==="/api/pinterest"){
        const query=(q.get("q")||"").trim();
        if(!query)return json({status:false,error:"q is required",hint:"/api/pinterest?q=cat&api_key=<redacted>"},{status:400});
        const limit=Math.max(1,Math.min(parseInt(q.get("limit")||"20")||20,50));
        const t0=Date.now();const {results,cached,sources}=await pinterestSearch(query,limit,env);
        return json({status:!!results.length,query,count:results.length,source:"pinterest",sources:sources||null,cached:!!cached,took_ms:Date.now()-t0,results},{"Cache-Control":"public, max-age=300"});
      }
      if(u.pathname==="/api/wallpaper"){
        const query=(q.get("q")||"").trim();
        if(!query)return json({status:false,error:"q is required",hint:"/api/wallpaper?q=nature&api_key=YOUR_API_KEY"},{status:400});
        const limit=Math.max(1,Math.min(parseInt(q.get("limit")||"20")||20,50));
        const t0=Date.now();const {results,cached,sources}=await wallpaperSearch(query,limit,env);
        return json({status:!!results.length,query,count:results.length,source:"pinterest",sources:sources||null,cached:!!cached,took_ms:Date.now()-t0,note:"quality/is_8k reflect the original size; upscale_note explains reaching 8K",results},{"Cache-Control":"public, max-age=300"});
      }
      if(u.pathname==="/api/stats"||u.pathname==="/api/public-stats")return json(await getStats(env),{"Cache-Control":"no-store"});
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
