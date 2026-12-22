"""Create a fresh Cloudflare Pages static output; does not deploy."""
from pathlib import Path
import subprocess,sys,shutil,xml.etree.ElementTree as ET
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parents[1]; out=ROOT/'_site'
subprocess.run([sys.executable,str(ROOT/'tools/build.py')],check=True)
if out.exists():shutil.rmtree(out)
out.mkdir()
raw_paths=[urlsplit(n.text).path.lstrip('/') or 'index.html' for n in ET.parse(ROOT/'sitemap.xml').getroot().findall('.//{*}loc')]
paths=[]
for p in raw_paths:
    if (ROOT/p).is_file():paths.append(p)
    elif (ROOT/(p+'.html')).is_file():paths.append(p+'.html')
paths+=['anmeldung-2027.html','newsletter.html','admin-teilnehmer-2027.html','partner-2027.html','index_2026_backup.html','robots.txt','sitemap.xml','site.webmanifest','_headers','_redirects','favicon.ico','favicon-16x16.png','favicon-32x32.png','apple-touch-icon.png','android-chrome-192x192.png','android-chrome-512x512.png','wolf_druck.png','NI-Logo_weissraum_4k_rgb.png']
for p in sorted(set(paths)):
    shutil.copy2(ROOT/p,out/p)
for name in ['assets','fonts','images','videos','admin','anmeldung-2027','newsletter','admin-teilnehmer-2027']:
    shutil.copytree(ROOT/name,out/name)
print('Static output:',out,'– Cloudflare Pages Functions remain in repository root.')
