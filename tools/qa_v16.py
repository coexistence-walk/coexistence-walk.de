from pathlib import Path
from playwright.sync_api import sync_playwright
import json
ns={'__file__':str(Path(__file__).with_name('qa_lightbox.py').resolve())};exec(Path(ns['__file__']).read_text().split('results=[];errors=[];downloads=[]')[0],ns); content=ns['content']; out=Path(__file__).resolve().parents[1]/'docs/qa-v1.6';out.mkdir(exist_ok=True)
results=[]; errors=[]; dl=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 for name in ['spenden.html','index.html','teilnahme-2027.html','kunstausstellung-2027.html']:
  for w in [320,390,768,1440]:
   page=ctx.new_page();page.set_viewport_size({'width':w,'height':900});page.on('pageerror',lambda e:errors.append(str(e)));page.on('download',lambda d:dl.append(d.suggested_filename));page.set_content(content(name),wait_until='domcontentloaded');page.evaluate('document.fonts.ready');page.wait_for_timeout(120)
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(name,w,page.evaluate('document.documentElement.scrollWidth'))
   assert 'DE83 5739 1800 0011 5018 00' in page.locator('footer').inner_text()
   assert page.locator('a[href*="downloads.html"]').count()==0
   if name=='spenden.html':
    p=page.locator('.donation-card'); p.scroll_into_view_if_needed(); assert p.locator('[data-copy-iban]').is_visible()
    assert p.locator('.donation-iban').evaluate('(e)=>Array.from(e.getClientRects()).every(r=>r.right<=innerWidth+1)')
    page.evaluate('''() => Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedIban=text}}})''');p.locator('button').click();assert page.locator('.copy-feedback').inner_text()=='IBAN kopiert.';assert page.evaluate('window.copiedIban')=='DE83573918000011501800'
    page.evaluate('''() => Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('test')}}})''');p.locator('button').click();assert page.locator('.copy-feedback').inner_text()=='Bitte die IBAN manuell kopieren.'
    page.evaluate("document.querySelector('.copy-feedback').textContent='';window.getSelection().removeAllRanges()")
    if w in [390,1440]:p.screenshot(path=str(out/f'spenden-{w}.png'))
   if name=='teilnahme-2027.html':
    a=page.locator('main a.btn').first; assert a.evaluate('(e)=>getComputedStyle(e).color')=='rgb(255, 255, 255)'
   if name in ['index.html','kunstausstellung-2027.html']:
    a=page.locator('a[data-image-open]').first;a.evaluate('(e)=>e.click()');assert page.locator('#image-dialog').is_visible();page.wait_for_function("document.querySelector('#image-dialog img').naturalWidth > 0",timeout=5000);page.keyboard.press('Escape');assert not page.locator('#image-dialog').is_visible()
   results.append({'page':name,'width':w,'result':'passed'}); print(name,w,flush=True);page.close()
 b.close()
assert not errors,errors;assert not dl,dl
(out/'results.json').write_text(json.dumps({'mode':'Embedded Chromium with local assets; clipboard mocked for success and failure','checks':results,'errors':errors,'unexpected_downloads':dl},indent=2));print('Passed',len(results),'checks')
