"""V1.7: verify partner and donation footer rendering with embedded local assets."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from bs4 import BeautifulSoup
import json, hashlib, io
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
ns={'__file__':str(Path(__file__).with_name('qa_lightbox.py').resolve())};exec(Path(ns['__file__']).read_text().split('results=[];errors=[];downloads=[]')[0],ns); content=ns['content']
out=ROOT/'docs/qa-v1.7';out.mkdir(exist_ok=True)
results=[];errors=[]; static=[]
for f in ROOT.glob('*.html'):
 s=BeautifulSoup(f.read_text(),'html.parser');footer=s.select_one('.heritage-footer .footer-donation')
 if not footer:continue
 assert footer.p.get_text(' ',strip=True)=='Naturschutzinitiative e.V. IBAN: DE83 5739 1800 0011 5018 00 Stichwort: Coexistence Walk',f.name
 assert not s.select('a[href="downloads.html"]'),f.name
 static.append(f.name)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 for name in ['index.html','spenden.html']:
  for w in [320,390,768,1024,1398,1440,1920]:
   page=ctx.new_page();page.set_viewport_size({'width':w,'height':900});page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(content(name),wait_until='domcontentloaded');page.evaluate('document.fonts.ready')
   footer=page.locator('.footer-donation');footer.scroll_into_view_if_needed();assert footer.is_visible();assert footer.locator('.donation-iban').inner_text()=='DE83 5739 1800 0011 5018 00';assert footer.evaluate('(e)=>getComputedStyle(e.querySelector("p")).color')=='rgb(244, 239, 228)'
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(name,w)
   if name!='spenden.html':
    grid=page.locator('.partner-grid-2027');grid.scroll_into_view_if_needed();assert grid.locator('li').count()==9;assert grid.locator('a').count()==8
    page.evaluate("document.querySelectorAll('.partner-grid-2027 img').forEach(i=>i.loading='eager')");page.wait_for_function("Array.from(document.querySelectorAll('.partner-grid-2027 img')).every(i=>i.complete&&i.naturalWidth>0)")
    assert grid.evaluate('e=>[...e.querySelectorAll("li")].every(x=>x.scrollWidth<=x.clientWidth+1)')
    if name=='index.html' and w in [390,1440]:
     page.evaluate('window.scrollTo(0,0)'); page.wait_for_timeout(100)
     bounds=page.locator('#partner-new').evaluate('(e)=>{let r=e.getBoundingClientRect();return [Math.round(r.left+scrollX),Math.round(r.top+scrollY),Math.round(r.right+scrollX),Math.round(r.bottom+scrollY)]}')
     Image.open(io.BytesIO(page.screenshot(full_page=True,animations='disabled'))).crop(tuple(bounds)).save(out/f'partner-{w}.png')
   if name=='index.html' and w in [390,1440]:page.locator('footer').screenshot(path=str(out/f'footer-{w}.png'))
   page.close();results.append({'page':name,'width':w,'result':'passed'});print(name,w,flush=True)
 b.close()
assert not errors,errors
(out/'results.json').write_text(json.dumps({'mode':'Embedded Chromium with local assets','static_footer_pages':static,'checks':results,'errors':errors},indent=2));print('Passed',len(results),'browser tests;',len(static),'static footers')
