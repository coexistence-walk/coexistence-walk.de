"""Render all public pages and inspect word-level line boxes in Chromium."""
from pathlib import Path
from urllib.parse import unquote,urlsplit
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
from functools import lru_cache,partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import base64,mimetypes,json,re,threading,urllib.request,sys,os
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'docs/qa-v1.4';OUT.mkdir(parents=True,exist_ok=True)
widths=[320,360,390,430,768,1024,1101,1249,1250,1280,1398,1440,1920,2560]; files=sorted(p.name for p in ROOT.glob('*.html') if p.name!='index_2026_backup.html'); errors=[];blocked=set();checks=[];broken=[];interactions=[]
@lru_cache(maxsize=None)
def uri(p):return 'data:'+(mimetypes.guess_type(str(p))[0] or 'application/octet-stream')+';base64,'+base64.b64encode(p.read_bytes()).decode()
def local(s):
 if not s or urlsplit(s).scheme or s.startswith('//'):return None
 p=ROOT/unquote(urlsplit(s).path.lstrip('/'));return p if p.is_file() else None
def content(fn):
 s=BeautifulSoup((ROOT/fn).read_text(),'html.parser')
 def css_urls(css,base):
  def url(m):
   v=m.group(1).strip('\"\'');q=ROOT/v.lstrip('/') if v.startswith('/') else base/v
   if v.startswith(('http:','https:','//')):blocked.add(v)
   return 'url("'+uri(q)+'")' if q.is_file() else m.group(0)
  return re.sub(r'url\(([^)]+)\)',url,css)
 for l in s.select('link[rel=stylesheet]'):
  p=local(l['href'])
  if p:
   t=s.new_tag('style');t.string=css_urls(p.read_text(),p.parent);l.replace_with(t)
 for t in s.select('style'):
  if t.string and 'base64,' not in t.string:t.string=css_urls(t.string,ROOT)
 for t in s.select('script[src]'):
  p=local(t['src'])
  if p:t.string=p.read_text();del t['src']
  else:blocked.add(t['src']);t.decompose()
 for t,attr in [(t,'src') for t in s.select('img[src]')]+[(t,'poster') for t in s.select('video[poster]')]+[(t,'href') for t in s.select('a[data-image-open]')]:
  p=local(t[attr])
  if p:t[attr]=uri(p)
  elif t[attr].startswith(('http:','https:','//')):blocked.add(t[attr]);del t[attr]
 for t in s.select('source[srcset],img[srcset]'):
  candidates=[]
  for item in t['srcset'].split(','):
   x=item.strip().split();p=local(x[0]) if x else None
   if p:candidates.append(uri(p)+' '+(' '.join(x[1:]) or '1x'))
  if candidates:t['srcset']=', '.join(candidates)
  else:del t['srcset']
 for t in s.select('source[src]'):del t['src']
 if fn!='coexistence-walk-2026.html':
  for t in s.select('img[loading=lazy]'):t['loading']='eager'
 t=s.new_tag('script');t.string="Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>JSON.stringify({necessary:true,marketing:false}),setItem:()=>{}}});";s.head.insert(0,t)
 return str(s)
JS=r'''()=>{
 const issues=[],places=[],format=[];
 const rects=(node,a,b)=>{let r=document.createRange();r.setStart(node,a);r.setEnd(node,b);return [...r.getClientRects()].filter(x=>x.width>.3&&x.height>.3)};
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('dialog:not([open])');
 const loc=e=>e.tagName+'.'+[...e.classList].slice(0,2).join('.')+': '+e.textContent.trim().slice(0,70);
 for(const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,.fact b,.hero-meta-value,.btn,.format-grid .card,main p,main li,main address,main dd,main pre,main blockquote')){
   if(!visible(el)||el.closest('.skip'))continue;
   if(el.scrollWidth>el.clientWidth+2&&el.clientWidth>0)issues.push({type:'element-overflow',el:loc(el),px:el.scrollWidth-el.clientWidth});
   if(!el.matches('h1,h2,h3,h4,h5,h6,.fact b,.hero-meta-value'))continue;
   const tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;
   while(n=tw.nextNode()){
    if(!visible(n.parentElement))continue;
    for(const m of n.data.matchAll(/[\p{L}\p{M}\u00ad]{4,}/gu)){
     const rr=rects(n,m.index,m.index+m[0].length);const lines=new Set(rr.map(x=>Math.round(x.top)));
     if(lines.size>1&&!m[0].includes('\u00ad'))issues.push({type:'word-break',el:loc(el),word:m[0],lines:lines.size});
    }
   }
 }
 for(const el of document.querySelectorAll('.place-name'))if(visible(el)){
   const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();const rr=rects(el.firstChild,0,el.textContent.length);places.push({text:el.textContent,lines:new Set(rr.map(x=>Math.round(x.top))).size,fits:r.right<=p.right+2&&r.left>=p.left-2});
 }
 for(const el of document.querySelectorAll('.format-grid h3')){const r=el.getBoundingClientRect();const range=document.createRange();range.selectNodeContents(el);const rr=[...range.getClientRects()].filter(x=>x.width>0);format.push({text:el.textContent,lines:new Set(rr.map(x=>Math.round(x.top))).size,fits:rr.every(x=>x.left>=r.left-2&&x.right<=r.right+2)});}
 return {overflow:document.documentElement.scrollWidth-innerWidth,issues,places,format};
}'''
soups={fn:BeautifulSoup((ROOT/fn).read_text(),'html.parser') for fn in files}
for fn,s in soups.items():
 for el in s.select('a[href],img[src],source[src],script[src],link[href]'):
  ref=el.get('href') or el.get('src');u=urlsplit(ref)
  if u.scheme or u.netloc:continue
  p=ROOT/unquote(u.path.lstrip('/')) if u.path else ROOT/fn
  if p.is_dir():p=p/'index.html'
  if not p.exists():broken.append([fn,ref,'missing'])
  elif u.fragment and p.name in soups and not soups[p.name].find(id=unquote(u.fragment)):broken.append([fn,ref,'missing anchor'])
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 for fn in (sys.argv[1:] or files):
  print('Render',fn,flush=True);page=ctx.new_page();page.on('pageerror',lambda e,fn=fn:errors.append([fn,str(e)]));http=urllib.request.urlopen(base+fn).status
  page.set_content(content(fn),wait_until='domcontentloaded');page.evaluate('Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))])' if fn=='coexistence-walk-2026.html' else 'Promise.race([Promise.all([document.fonts.ready,...Array.from(document.images,i=>i.decode().catch(()=>{}))]),new Promise(r=>setTimeout(r,2500))])')
  if page.locator('#cb-reject-btn').count() and page.locator('#cb-reject-btn').is_visible():page.locator('#cb-reject-btn').evaluate('(e)=>e.click()')
  for w in widths:
   page.set_viewport_size({'width':w,'height':900});page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');v=page.evaluate(JS);checks.append({'page':fn,'width':w,'http':http,**v})
  for w in [390,1440]:
   page.set_viewport_size({'width':w,'height':900});page.evaluate('window.scrollTo(0,0)');shot=OUT/f'{fn[:-5]}-{w}.png';
   if not shot.exists() or os.environ.get('CW_QA_REUSE')!='1':page.screenshot(path=str(shot),full_page=fn!='coexistence-walk-2026.html',timeout=20000)
  if fn=='index.html':
   for w in [320,390,768,1024,1250,1398,1440]:
    page.set_viewport_size({'width':w,'height':900});page.locator('.format-grid').screenshot(path=str(OUT/f'formate-{w}.png'));page.locator('.facts').screenshot(path=str(OUT/f'orte-{w}.png'))
  page.close()
  (OUT/('progress-'+(sys.argv[1] if len(sys.argv)>1 else 'all')+'.json')).write_text(json.dumps({'checks':checks,'errors':errors},ensure_ascii=False))
 b.close()
server.shutdown()
failures=[c for c in checks if c['overflow']>1 or c['issues'] or any(x['lines']!=1 or not x['fits'] for x in c['places']+c['format'])]
report={'mode':'HTTP checked separately; embedded Chromium local assets; external resources blocked; direct URL navigation prohibited by browser policy','pages':len(set(c['page'] for c in checks)),'viewports':widths,'checks':checks,'failures':failures,'errors':errors,'broken_links':broken,'interactions':interactions,'external_blocked':sorted(blocked)};(OUT/('report-'+(sys.argv[1] if len(sys.argv)>1 else 'all')+'.json')).write_text(json.dumps(report,indent=2,ensure_ascii=False));print(json.dumps({k:v for k,v in report.items() if k not in ('checks','external_blocked')},indent=2,ensure_ascii=False))
