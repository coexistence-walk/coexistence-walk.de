"""V1.3 header/footer QA in embedded Chromium."""
from pathlib import Path
from urllib.parse import unquote
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
import base64, mimetypes, json, re
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/qa-v1.3';OUT.mkdir(parents=True,exist_ok=True)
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
files=sorted(p.name for p in ROOT.glob('*.html') if '<footer class="footer heritage-footer">' in p.read_text())
widths=[320,360,390,430,768,1024,1101,1280,1440,1920,2560]; checks=[]; errors=[]; broken=[]; interactions=[]
for fn in files:
 s=BeautifulSoup((ROOT/fn).read_text(),'html.parser');assert len(s.select('#navbar .nav-links > li'))==7;assert len(s.select('.heritage-footer .footer-top > div'))==3
 for a in s.select('#navbar a[href],.heritage-footer a[href]'):
  if ':' not in a['href'] and not (ROOT/a['href']).is_file():broken.append([fn,a['href']])
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce');ctx.route('**/*',lambda r:r.abort())
 rendered=['index.html','kunstausstellung-2027.html','blog.html','datenschutz.html','programm-2027.html']
 for fn in rendered:
  page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));print('render',fn,flush=True);page.set_content(content(fn),wait_until='domcontentloaded');page.evaluate('Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1000))])')
  for w in widths:
   page.set_viewport_size({'width':w,'height':900});v=page.evaluate('''()=>{const nav=document.querySelector('.nav-links'),f=document.querySelector('.heritage-footer'),h=document.querySelector('#navbar'),logo=h.querySelector('.brand').getBoundingClientRect(),r=nav.getBoundingClientRect();return {overflow:document.documentElement.scrollWidth-innerWidth,footer:f.scrollWidth-f.clientWidth,header:h.scrollWidth-h.clientWidth,navOverlap:innerWidth>1100&&r.left<logo.right-1}}''');checks.append({'page':fn,'width':w,**v})
  if fn in ['index.html','kunstausstellung-2027.html']:
   for w in [390,1440]:
    page.set_viewport_size({'width':w,'height':900 if w==1440 else 844});page.evaluate('window.scrollTo(0,0)');page.screenshot(path=str(OUT/f'{fn[:-5]}-header-{w}.png'));page.locator('.heritage-footer').screenshot(path=str(OUT/f'{fn[:-5]}-footer-{w}.png'))
  page.close()
 page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.set_viewport_size({'width':390,'height':844});html=content('index.html').replace('getItem:k=>JSON.stringify({necessary:true,marketing:false}),setItem:()=>{}','getItem:k=>window._stored??null,setItem:(k,v)=>window._stored=v');page.set_content(html,wait_until='domcontentloaded');assert page.locator('#cookie-banner').is_visible();page.locator('#cb-reject-btn').click();assert not page.locator('#cookie-banner').is_visible();page.locator('.menu').click();assert page.locator('.nav').is_visible();page.keyboard.press('Escape');assert not page.locator('.nav').is_visible();interactions.append('First-visit cookie banner and mobile menu open/Escape passed')
 page.set_viewport_size({'width':1440,'height':900});page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(100);assert not page.locator('#navbar').evaluate("e=>e.classList.contains('scrolled')");page.evaluate('window.scrollTo(0,500)');page.wait_for_timeout(100);assert page.locator('#navbar').evaluate("e=>e.classList.contains('scrolled')");assert page.locator('#progressBar').evaluate('e=>parseFloat(e.style.width)>0');interactions.append('Transparent header, scroll colour and reading progress passed')
 page.locator('#footer-cookie-settings').click();assert page.locator('#cookie-banner').is_visible();page.locator('#cb-accept-btn').click();assert page.evaluate('JSON.parse(window._stored).marketing');page.locator('#footer-cookie-settings').click();page.locator('#cb-reject-btn').click();assert not page.evaluate('JSON.parse(window._stored).marketing');interactions.append('Footer cookie settings, accept and withdrawal passed')
 page.locator('a[data-image-open]').first.evaluate('(e)=>e.click()');assert page.locator('#image-dialog').is_visible();page.wait_for_function("document.querySelector('#image-dialog img').naturalWidth>0");page.keyboard.press('Escape');assert not page.locator('#image-dialog').is_visible();interactions.append('Lightbox still opens and closes')
 b.close()
failures=[c for c in checks if any(c[k]>1 for k in ['overflow','footer','header']) or c['navOverlap']]
report={'mode':'Embedded Chromium with local resources, simulated localStorage; direct HTTP URL navigation blocked by administrator','static_pages':len(files),'rendered_pages':rendered,'viewports':widths,'checks':checks,'failures':failures,'errors':errors,'broken_header_footer_links':broken,'interactions':interactions};(OUT/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k!='checks'},indent=2));assert not failures and not errors and not broken
