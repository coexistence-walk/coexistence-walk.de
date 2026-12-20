from playwright.sync_api import sync_playwright
from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import urlsplit,unquote
import json,sys,base64,mimetypes,re,urllib.request
from functools import lru_cache
ROOT=Path(__file__).resolve().parents[1]; base='http://127.0.0.1:8765/'; out=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'docs/qa';out.mkdir(parents=True,exist_ok=True)
allpages=[p.name for p in ROOT.glob('*.html') if p.name!='index_2026_backup.html']; pages=sys.argv[2:] or allpages; widths=[320,360,390,430,768,1024,1280,1440,1920,2560]; checks=[]; errors=[]; broken=[]; external=set(); interactions=[]
soups={p:BeautifulSoup((ROOT/p).read_text(),'html.parser') for p in allpages}
for fn,soup in soups.items():
 for el in soup.select('a[href],img[src],source[src],script[src],link[href]'):
  ref=el.get('href') or el.get('src'); u=urlsplit(ref)
  if u.scheme or u.netloc:continue
  path=ROOT/unquote(u.path.lstrip('/')) if u.path else ROOT/fn
  if path.is_dir():path=path/'index.html'
  if not path.exists():broken.append([fn,ref,'missing'])
  elif u.fragment and path.name in soups and u.fragment!='netlify-identity' and not soups[path.name].find(id=unquote(u.fragment)):broken.append([fn,ref,'missing anchor'])
@lru_cache(maxsize=None)
def datauri(path):
 return 'data:'+(mimetypes.guess_type(str(path))[0] or 'application/octet-stream')+';base64,'+base64.b64encode(path.read_bytes()).decode()
def embedded(fn):
 soup=BeautifulSoup((ROOT/fn).read_text(),'html.parser')
 for link in soup.select('link[rel=stylesheet]'):
  path=ROOT/link['href'].lstrip('/')
  if path.is_file():
   css=path.read_text()
   def url(m):
    v=m.group(1).strip("\"'");p=ROOT/v.lstrip('/') if v.startswith('/') else path.parent/v
    return 'url("'+datauri(p)+'")' if p.is_file() else m.group(0)
   style=soup.new_tag('style');style.string=re.sub(r'url\(([^)]+)\)',url,css);link.replace_with(style)
 for script in soup.select('script[src]'):
  path=ROOT/script['src'].lstrip('/')
  if path.is_file():
   script.string=path.read_text();del script['src']
  else:external.add(script['src']);script.decompose()
 for img in soup.select('img[src],video[poster]'):
  attr='src' if img.name=='img' else 'poster';src=img[attr];path=ROOT/unquote(src.lstrip('/'))
  if path.is_file():img[attr]=datauri(path)
  elif src.startswith('http'):external.add(src);del img[attr]
 for el in soup.select('source[src],source[srcset],img[srcset]'):
  for attr in ['src','srcset']:
   if el.has_attr(attr):del el[attr]
 # Inline script originally deferred is at body end.
 return str(soup)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce')
 def route(r):
  if not r.request.url.startswith(base):external.add(r.request.url);r.abort()
  else:r.continue_()
 ctx.route('**/*',route)
 for fn in pages:
  print('Rendering',fn,flush=True)
  page=ctx.new_page();page.on('pageerror',lambda e,fn=fn: errors.append([fn,str(e)]));page.on('response',lambda r,fn=fn: errors.append([fn,r.status,r.url]) if r.status>=400 else None)
  page.set_viewport_size({'width':1440,'height':900});res=urllib.request.urlopen(base+fn,timeout=5);page.set_content(embedded(fn),wait_until='domcontentloaded');page.evaluate('Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))])');page.wait_for_timeout(30)
  for w in widths:
   page.set_viewport_size({'width':w,'height':900});vals=page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');checks.append({'page':fn,'width':w,'overflow':vals['scroll']-vals['width'],'http':res.status})
  if fn in ['index.html','kunstausstellung-2027.html','programm-2027.html','unterkunft-2027.html','kunstgalerie-2027.html','blog.html','coexistence-walk-2026.html']:
   for w in [390,768,1440]:
    page.set_viewport_size({'width':w,'height':900});page.screenshot(path=str(out/f'{fn[:-5]}-{w}.png'),full_page=False,timeout=10000)
  if fn=='index.html':
   if page.locator('#cb-reject-btn').is_visible():page.locator('#cb-reject-btn').click()
   page.set_viewport_size({'width':390,'height':844});page.locator('.menu').click();assert page.locator('.nav').is_visible();page.keyboard.press('Escape');assert not page.locator('.nav').is_visible();page.locator('.menu').click();assert page.get_by_role('link',name='Programm',exact=True).get_attribute('href')=='programm-2027.html';interactions.append('Mobile navigation open/Escape/link target passed (navigation blocked by browser policy)')
  if fn=='blog.html':
   page.locator('[data-search]').fill('2027');assert page.locator('[data-filter-item]:visible').count()>=1;page.locator('[data-search]').fill('zzzznichtvorhanden');assert page.locator('[data-filter-item]:visible').count()==0;interactions.append('Blog search passed')
  if fn=='coexistence-walk-2026.html':assert page.locator('form').count()==0;interactions.append('Archive form removal passed')
  page.close()
 browser.close()
 report={'mode':'HTTP response checked separately; Chromium set_content with embedded local CSS/fonts/images, direct navigation blocked by managed browser policy; external resources blocked','pages':len(pages),'viewports':widths,'checks':checks,'overflow':[c for c in checks if c['overflow']>1],'broken_links':broken,'errors':errors,'external_blocked':sorted(external),'interaction_tests':interactions};(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps({k:v for k,v in report.items() if k not in ['checks','external_blocked']},ensure_ascii=False,indent=2))
