"""Check the public partner section, preserved donation details and redirect."""
from pathlib import Path
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
from urllib.parse import unquote,urlsplit
import json, hashlib, io
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
ns={'__file__':str(Path(__file__).with_name('qa_lightbox.py').resolve())};exec(Path(ns['__file__']).read_text().split('results=[];errors=[];downloads=[]')[0],ns); content=ns['content']
out=ROOT/'docs/qa-v1.8';out.mkdir(exist_ok=True)
checks=[]; errors=[]; pages=[]
for f in sorted(ROOT.glob('*.html')):
 s=BeautifulSoup(f.read_text(),'html.parser');footer=s.select_one('.heritage-footer')
 if not footer:continue
 assert footer.select_one('.footer-donation p').get_text(' ',strip=True)=='Naturschutzinitiative e.V. IBAN: DE83 5739 1800 0011 5018 00 Stichwort: Coexistence Walk',f.name
 assert footer.select_one('a[href="index.html#partner-new"]'),f.name
 assert not s.select('a[href*="partnerlogos.webp"],a[href="partner-2027.html"],a[href="downloads.html"]'),f.name
 assert 'Originale Logozeile ansehen' not in s.get_text(),f.name
 assert len(s.select('#partner-new'))==int(f.name=='index.html'),f.name
 for a in s.select('a[href]'):
  href=a['href'];u=urlsplit(href)
  if u.scheme or u.netloc:continue
  q=ROOT/unquote(u.path) if u.path else f
  assert q.exists(),(f.name,href)
  if u.fragment and q.suffix=='.html':assert BeautifulSoup(q.read_text(),'html.parser').find(id=unquote(u.fragment)),(f.name,href)
 pages.append(f.name)
assert not (ROOT/'_site/assets/2027/partnerlogos.webp').exists()
assert (ROOT/'_site/partner-2027.html').exists()
assert 'partner-2027.html' not in (ROOT/'sitemap.xml').read_text()
assert BeautifulSoup((ROOT/'partner-2027.html').read_text(),'html.parser').select_one('meta[http-equiv=refresh]')['content']=='0;url=index.html#partner-new'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 for w in [320,360,390,430,768,1024,1398,1440,1920,2560]:
  p=ctx.new_page();p.set_viewport_size({'width':w,'height':900});p.on('pageerror',lambda e:errors.append(str(e)));p.set_content(content('index.html'),wait_until='domcontentloaded');p.evaluate('document.fonts.ready')
  sec=p.locator('#partner-new');grid=sec.locator('.partner-grid-2027');sec.scroll_into_view_if_needed();p.evaluate("document.querySelectorAll('#partner-new img').forEach(i=>i.loading='eager')");p.wait_for_function("Array.from(document.querySelectorAll('#partner-new img')).every(i=>i.complete&&i.naturalWidth>0)")
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w
  assert sec.evaluate('e=>e===document.querySelector("main").lastElementChild && document.querySelector("main").nextElementSibling.matches("footer")')
  assert grid.locator('li').count()==9 and grid.locator('a').count()==8
  assert sec.locator('.btn').count()==0
  assert grid.evaluate('e=>[...e.querySelectorAll("li")].every(x=>x.scrollWidth<=x.clientWidth+1)')
  assert grid.locator('.partner-tile').first.evaluate('e=>getComputedStyle(e).borderTopWidth')=='0px'
  if w in [390,1440]:
   p.evaluate('window.scrollTo({top:0,behavior:"instant"})');p.wait_for_timeout(100)
   full=Image.open(io.BytesIO(p.screenshot(full_page=True,animations='disabled')))
   for name,locator in [('partner',sec),('footer',p.locator('footer'))]:
    bounds=locator.evaluate('(e)=>{let r=e.getBoundingClientRect();return [Math.round(r.left+scrollX),Math.round(r.top+scrollY),Math.round(r.right+scrollX),Math.round(r.bottom+scrollY)]}')
    full.crop(tuple(bounds)).save(out/f'{name}-{w}.png')
   p.evaluate('document.querySelector("#partner-new").scrollIntoView({block:"start",behavior:"instant"})');p.wait_for_timeout(100)
   assert sec.evaluate('e=>e.getBoundingClientRect().top >= document.querySelector("#navbar").getBoundingClientRect().bottom - 1')
  if w in [390,1440]:
   a=p.locator('a[data-image-open]').first;a.evaluate('(e)=>e.click()');assert p.locator('#image-dialog').is_visible();p.wait_for_function("document.querySelector('#image-dialog img').naturalWidth>0");p.keyboard.press('Escape');assert not p.locator('#image-dialog').is_visible()
  checks.append({'width':w,'result':'passed'});p.close();print(w,'passed',flush=True)
 b.close()
assert not errors,errors
(out/'results.json').write_text(json.dumps({'mode':'Embedded Chromium, local HTTP navigation blocked by administrator','static_pages':pages,'checks':checks,'errors':errors},indent=2));print('Passed',len(pages),'static pages and',len(checks),'browser checks')
