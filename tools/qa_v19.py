from pathlib import Path
from playwright.sync_api import sync_playwright
import json
ROOT=Path(__file__).resolve().parents[1]
ns={'__file__':str(Path(__file__).with_name('qa_lightbox.py').resolve())};exec(Path(ns['__file__']).read_text().split('results=[];errors=[];downloads=[]')[0],ns); content=ns['content']
checks=[]; errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 for fn in ['index.html','projekt.html','programm-2027.html','unterkunft-2027.html','teilnahme-2027.html','blog.html','faq-2027.html','wissen-2027.html','eifel-2027.html','referenten-2027.html']:
  page=ctx.new_page();page.set_viewport_size({'width':390,'height':900});page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(content(fn),wait_until='domcontentloaded');page.evaluate('document.fonts.ready')
  for w in [390,768,1440]:
   page.set_viewport_size({'width':w,'height':900});page.wait_for_timeout(100);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(fn,w); checks.append({'page':fn,'width':w,'result':'passed'})
  if fn=='blog.html':
   page.locator('select[data-category]').select_option(label='COEXISTENCE WALK 2027');assert page.locator('.article-list article:visible').count()==1
   page.locator('select[data-category]').select_option('');page.locator('[data-search]').fill('zzzz12345');assert page.locator('.article-list article:visible').count()==0
  page.close();print('Browser OK',fn,flush=True)
 b.close()
assert not errors,errors
out=ROOT/'docs/qa-v1.9';out.mkdir(exist_ok=True);(out/'results.json').write_text(json.dumps({'mode':'Embedded Chromium; direct navigation blocked by administrator','checks':checks,'errors':errors,'static_pages_checked':29,'blog_filter':'passed'},indent=2));print(len(checks),'browser checks passed')
