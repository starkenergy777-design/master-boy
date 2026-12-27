import {validSources} from './personas.js';

// Operator approval selects a literal endpoint, never an arbitrary URL or a model-supplied link.
const feeds = {
  nasa: {url:'https://www.nasa.gov/news-release/feed/', hosts:['www.nasa.gov','science.nasa.gov'], name:'NASA'},
  esa: {url:'https://www.esa.int/rss/science.rss', hosts:['www.esa.int'], name:'ESA'},
};
type Publisher = keyof typeof feeds;
export function approvedFeeds() {
  const names = (process.env.MB_JARVIS_WORLD_APPROVED_FEEDS ?? '').split(',').map(s=>s.trim());
  return (Object.keys(feeds) as Publisher[]).filter(k=>names.includes(k));
}
export function readHeadlines(xml:string, id:Publisher, now=Date.now()) {
  const feed=feeds[id];
  // Never parse embedded HTML documents (including HTML doctypes in RSS descriptions).
  if (/<!DOCTYPE|<!ENTITY/i.test(xml.split('<item>',1)[0])) return [];
  return xml.split(/<item\s*>/i).slice(1,31).flatMap(block=>{
    const item=block.split('</item>')[0].replace(/<(description|content:encoded)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
    const title=item.match(/<title>\s*(?:<!\[CDATA\[)?([^<>]{1,200}?)\s*(?:\]\]>)?\s*<\/title>/i)?.[1]?.trim();
    const uri=item.match(/<link>\s*(https:\/\/[^<>\s]{1,500})\s*<\/link>/i)?.[1];
    const date=Date.parse(item.match(/<pubDate>([^<>]{1,60})<\/pubDate>/i)?.[1]??'');
    if(!title||!uri||!Number.isFinite(date)||date>now||now-date>7*86400000)return [];
    const [source]=validSources([{web:{uri,title:feed.name}}]);
    if(!source)return [];
    const link=new URL(source.url);
    if(!feed.hosts.includes(link.hostname)||link.port||link.search||link.hash)return [];
    return [{text:JSON.stringify({publisher:feed.name,date:new Date(date).toISOString(),headline:title}),sources:[source]}];
  });
}

export async function approvedNews(signal:AbortSignal, slot=0) {
  const allowed=approvedFeeds();
  if(!allowed.length||signal.aborted)throw Error('No approved feed');
  const id=allowed[slot%allowed.length];
  const response=await fetch(feeds[id].url,{signal,redirect:'error',credentials:'omit',cache:'no-store'});
  if(!response.ok||!response.body){await response.body?.cancel();throw Error('Feed unavailable');}
  const reader=response.body.getReader(),chunks:Buffer[]=[];
  let length=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.length;
      if(length>1024*1024)throw Error('Feed too large');
      chunks.push(Buffer.from(value));
    }
  }finally{await reader.cancel();}
  const news=readHeadlines(Buffer.concat(chunks).toString('utf8'),id);
  if(!news.length)throw Error('No fresh headlines');
  return news[Math.floor(slot/allowed.length)%news.length];
}
