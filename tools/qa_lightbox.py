"""Lightbox test in embedded Chromium (local navigation blocked in test environment)."""
from pathlib import Path
from urllib.parse import unquote
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
import base64, mimetypes, json, re
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/qa-v1.6/lightbox';OUT.mkdir(parents=True,exist_ok=True)
def uri(p):return 'data:'+(mimetypes.guess_type(str(p))[0] or 'application/octet-stream')+';base64,'+base64.b64encode(p.read_bytes()).decode()
def content(fn):
 s=BeautifulSoup((ROOT/fn).read_text(),'html.parser')
 for l in s.select('link[rel=stylesheet]'):
  p=ROOT/l['href'];css=p.read_text()
  def url(m):
   v=m.group(1).strip('\"\'');q=ROOT/v.lstrip('/') if v.startswith('/') else p.parent/v
   return 'url("'+uri(q)+'")' if q.is_file() else m.group(0)
  t=s.new_tag('style');t.string=re.sub(r'url\(([^)]+)\)',url,css);l.replace_with(t)
 for t in s.select('script[src]'):
  p=ROOT/t['src'];t.string=p.read_text();del t['src']
 for t,attr in [(t,'src') for t in s.select('img[src]')]+[(t,'poster') for t in s.select('video[poster]')]+[(t,'href') for t in s.select('a[data-image-open]')]:
  p=ROOT/unquote(t[attr].lstrip('/'))
  if p.is_file():t[attr]=uri(p)
 for t in s.select('source[src],source[srcset],img[srcset]'):
  for attr in ['src','srcset']:
   if t.has_attr(attr):del t[attr]
 t=s.new_tag('script');t.string="Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>JSON.stringify({necessary:true,marketing:false}),setItem:()=>{}}});";s.head.insert(0,t)
 return str(s)
results=[];errors=[];downloads=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 for fn in ['index.html','kunstausstellung-2027.html']:
  page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('download',lambda d:downloads.append(d.suggested_filename));page.set_content(content(fn),wait_until='domcontentloaded');dialog=page.locator('#image-dialog');pic=dialog.locator('img');links=page.locator('a[data-image-open]');count=links.count();assert count>0,fn
  print(fn,count,flush=True)
  for w in [390,1440]:
   page.set_viewport_size({'width':w,'height':844 if w==390 else 900})
   for i in range(count if fn!='blog.html' else min(count,2)):
    a=links.nth(i);print(w,i,flush=True);a.evaluate('(e)=>e.click()');assert dialog.is_visible();page.wait_for_function("document.querySelector('#image-dialog img').naturalWidth > 0",timeout=5000);assert pic.get_attribute('src')==a.get_attribute('href');r=pic.bounding_box();assert r['x']>=-1 and r['y']>=-1 and r['x']+r['width']<=w+1 and r['y']+r['height']<=page.viewport_size['height']+1,(fn,w,r)
    if fn=='index.html' and i==0:page.screenshot(path=str(OUT/f'lightbox-{w}.png'))
    if i%3==0:page.keyboard.press('Escape')
    elif i%3==1:dialog.locator('button').click()
    else:page.mouse.click(1,1)
    assert not dialog.is_visible();page.wait_for_function("!document.body.classList.contains('image-dialog-open')",timeout=5000);assert a.evaluate('(e)=>document.activeElement===e');results.append({'page':fn,'width':w,'image':i,'result':'passed','image_size':r})
  page.close()
 b.close()
assert not errors,errors
assert not downloads,downloads
(OUT/'results.json').write_text(json.dumps({'mode':'embedded Chromium; image URLs converted to local data URIs','checks':results,'javascript_errors':errors,'unexpected_downloads':downloads},indent=2))
print(f'{len(results)} image-opening checks passed; no JS errors or unexpected downloads.')
