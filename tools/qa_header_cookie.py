"""Embedded Chromium regression test; storage is simulated because URL navigation is blocked."""
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
import json,mimetypes,base64,re
from functools import lru_cache
from bs4 import BeautifulSoup
external=set()
ROOT=Path(__file__).resolve().parents[1]; out=ROOT/'docs/qa-v1.1';out.mkdir(parents=True,exist_ok=True)
widths=[320,390,768,1440,2560]; checks=[]; errors=[]; foreign=[]; steps=[]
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

def content(fn, pref=None):
 soup=BeautifulSoup(embedded(fn),'html.parser')
 setup=soup.new_tag('script');setup.string="window._stored="+json.dumps({'cmp_consent_v2':pref} if pref is not None else {})+";Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>window._stored[k]??null,setItem:(k,v)=>window._stored[k]=String(v),removeItem:k=>delete window._stored[k]}});"
 soup.head.insert(0,setup)
 return str(soup)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce')
 def route(r):
  foreign.append(r.request.url);r.abort()
 ctx.route('**/*',route)
 def load(fn,pref=None):
  p=ctx.new_page();p.on('pageerror',lambda e: errors.append(str(e)));p.set_content(content(fn,pref),wait_until='domcontentloaded');p.evaluate('Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))])');return p
 page=load('index.html');page.evaluate('Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))])');assert page.locator('#cookie-banner').is_visible();None
 for w in widths:
  page.set_viewport_size({'width':w,'height':844});checks.append({'page':'index.html','width':w,'cookie':True,'overflow':page.evaluate('document.documentElement.scrollWidth-innerWidth'),'dialog_overflow':page.locator('#cookie-banner').evaluate('(e)=>e.scrollWidth-e.clientWidth')})
 page.set_viewport_size({'width':390,'height':844});None;page.locator('#cb-reject-btn').click();assert not page.locator('#cookie-banner').is_visible();assert page.evaluate("JSON.parse(localStorage.getItem('cmp_consent_v2')).marketing") is False;print('first visit OK',flush=True);steps.append('First visit banner, reject and persisted storage passed')
 pref=page.evaluate("localStorage.getItem('cmp_consent_v2')");page.close();page=load('index.html',pref);page.set_viewport_size({'width':390,'height':844});assert not page.locator('#cookie-banner').is_visible();None;page.locator('.menu').click();assert page.locator('.nav').is_visible();page.keyboard.press('Escape');assert not page.locator('.nav').is_visible();print('mobile OK',flush=True);steps.append('Mobile navigation and reload passed')
 for w in widths:
  page.set_viewport_size({'width':w,'height':900});checks.append({'page':'index.html','width':w,'cookie':False,'overflow':page.evaluate('document.documentElement.scrollWidth-innerWidth')})
 page.set_viewport_size({'width':1440,'height':900});None;page.evaluate('window.scrollTo(0,250)');page.wait_for_timeout(100);assert page.locator('.home-header').evaluate("e=>e.classList.contains('scrolled')");print('scroll OK',flush=True);steps.append('Transparent navigation switches to light on scroll')
 page.locator('[data-cookie-settings]').evaluate('(e)=>e.click()');assert page.locator('#cookie-banner').is_visible();page.locator('#cb-accept-btn').click();assert page.evaluate("JSON.parse(localStorage.getItem('cmp_consent_v2')).marketing") is True
 pref=page.evaluate("localStorage.getItem('cmp_consent_v2')");page.close();page=load('programm-2027.html',pref);assert not page.locator('#cookie-banner').is_visible();page.locator('[data-cookie-settings]').evaluate('(e)=>e.click()');assert page.locator('#cb-marketing').is_checked();page.locator('#cb-marketing').uncheck();page.locator('#cb-save-btn').click();assert page.evaluate("JSON.parse(localStorage.getItem('cmp_consent_v2')).marketing") is False;print('footer OK',flush=True);steps.append('Footer reopening, accept, cross-page persistence, selective save and withdrawal passed')
 browser.close()
 report={'mode':'Chromium embedded local resources; direct navigation blocked by browser policy; localStorage mocked and preference transferred between fresh pages; no live deployment','checks':checks,'errors':errors,'external_blocked':foreign,'tests':steps,'overflow':[c for c in checks if c['overflow']>1 or c.get('dialog_overflow',0)>1]};(out/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k!='checks'},indent=2));assert not errors and not report['overflow']
