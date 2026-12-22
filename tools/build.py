#!/usr/bin/env python3
"""Generate static public pages from approved content; run from any directory."""
from pathlib import Path
from html import escape
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from urllib.parse import quote, urlsplit
import json, re, hashlib, shutil
import mistune, bleach

ROOT=Path(__file__).resolve().parents[1]
E=json.loads((ROOT/'data/event.json').read_text()); A=E['accommodation']; X=E['exhibition']; YEAR=E['year']; BASE='https://www.coexistence-walk.de/'; MEDIA='assets/2027/'

def h(s):return escape(str(s),quote=True)
def load(p):return json.loads((ROOT/p).read_text())
def write(p,s): (ROOT/p).parent.mkdir(parents=True,exist_ok=True);(ROOT/p).write_text(s,encoding='utf-8')
def localmedia(s):
    if not isinstance(s,str) or not s.startswith(('/images/uploads/','images/uploads/','assets/2027/')):return None
    p=s.lstrip('/'); path=(ROOT/p).resolve()
    return quote(p,safe='/') if path.is_relative_to(ROOT) and path.is_file() else None

months=['','Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember']
start=date.fromisoformat(E['start']);end=date.fromisoformat(E['end']); days=(end-start).days+1
DATE=f'{start.day}.–{end.day}. {months[end.month]} {YEAR}' if start.month==end.month else f'{start.day}. {months[start.month]}–{end.day}. {months[end.month]} {YEAR}'
TZ=ZoneInfo(E['timezone']); cdstart=datetime.combine(start,datetime.min.time(),TZ).isoformat(); cdend=datetime.combine(end+timedelta(days=1),datetime.min.time(),TZ).isoformat()
PAGES=[]

def btn(url,label,style=''):return f'<a class="btn {style}" href="{h(url)}">{h(label)} <span aria-hidden="true">↗</span></a>'
def navlink(path,label,current):
    is_cur=(current==path) or (path=='/anmeldung-2027' and current=='anmeldung-2027.html')
    return f'<a href="{path}"'+(' aria-current="page"' if is_cur else '')+f'>{label}</a>'

def header(current):
    links=[
        ('projekt.html','Initiative'),
        ('unterkunft-2027.html','Unterkunft'),
        ('programm-2027.html','Programm'),
        ('kunstausstellung-2027.html','Kunstausstellung'),
        ('wissen-2027.html','Wissenswelt Wolf'),
        ('teilnahme-2027.html','Mitmachen'),
        ('/anmeldung-2027','Anmeldung'),
        ('blog.html','Blog')
    ]
    items=''.join(f'<li>{navlink(path,label,current)}</li>' for path,label in links)
    donation='<a class="nav-cta" href="spenden.html"'+(' aria-current="page"' if current=='spenden.html' else '')+'>Spenden</a>'
    return f'''<a class="skip" href="#main">Zum Inhalt springen</a><div id="progressBar" aria-hidden="true"></div><header id="navbar" class="header heritage-header{' home-header' if current=='index.html' else ' scrolled'}"><div class="container heritage-container"><div class="nav-inner header-inner"><a class="nav-logo brand" href="index.html" title="Zur Startseite" aria-label="COEXISTENCE WALK – Startseite"><img src="{MEDIA}logo.webp" width="48" height="48" alt="Coexistence Walk Logo"></a><nav class="nav" id="main-nav" aria-label="Hauptnavigation"><ul class="nav-links">{items}<li>{donation}</li></ul></nav><button type="button" class="hamburger menu" id="hambBtn" aria-label="Menü" aria-expanded="false" aria-controls="main-nav"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="3" x2="21" y1="6" y2="6"/><line x1="3" x2="21" y1="12" y2="12"/><line x1="3" x2="21" y1="18" y2="18"/></svg></button></div></div></header>'''

def cookie_banner():
    return '''<dialog id="cookie-banner" aria-labelledby="cb-title" aria-describedby="cb-description"><div class="cb-inner"><div class="cb-header"><svg class="cb-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg><h2 class="cb-title" id="cb-title">Privatsphäre &amp; Cookies</h2></div><p class="cb-text" id="cb-description">Wir speichern deine Cookie-Auswahl lokal. Externe Inhalte von YouTube und Google Maps (im Rückblick 2026) werden erst nach deiner Einwilligung geladen. Dabei können Daten an den jeweiligen Anbieter übertragen werden. Auf den neuen Seiten sind keine Analyse- oder Werbedienste eingebunden.</p><div class="cb-options"><div class="cb-option"><span class="cb-toggle cb-required" aria-hidden="true"></span><span class="cb-option-info"><strong>Notwendig</strong><span>Immer aktiv – erforderliche Funktionen (kein Tracking)</span></span></div><label class="cb-option" for="cb-marketing"><input type="checkbox" id="cb-marketing" class="cb-toggle"><span class="cb-option-info"><strong>Externe Medien</strong><span>YouTube &amp; Google Maps – Datenübertragung an Google möglich</span></span></label></div><div class="cb-actions"><button type="button" class="cb-btn" id="cb-reject-btn" autofocus>Alle ablehnen</button><button type="button" class="cb-btn cb-btn--outline" id="cb-save-btn">Auswahl speichern</button><button type="button" class="cb-btn" id="cb-accept-btn">Alle akzeptieren</button></div><div class="cb-footer-links"><a href="datenschutz.html" target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a><a href="impressum.html" target="_blank" rel="noopener noreferrer">Impressum</a></div></div></dialog>'''

def footer():
    nav=[('projekt.html','Über die Initiative'),('unterkunft-2027.html','Unterkunft & Anreise'),('programm-2027.html','Programm'),('kunstausstellung-2027.html','Kunstausstellung'),('teilnahme-2027.html','Mitmachen'),('/anmeldung-2027','Anmeldung 2027'),('blog.html','Blog'),('wissen-2027.html','Wissenswelt Wolf'),('eifel-2027.html','Die Eifel entdecken'),('faq-2027.html','Häufige Fragen'),('coexistence-walk-2026.html','Rückblick 2026')]
    support=[('spenden.html','Spenden'),('/anmeldung-2027','Anmeldung'),('/newsletter','Newsletter'),('index.html#partner-new','Unterstützer & Partner'),('kontakt.html','Kontakt'),('mailto:'+E['contact'],E['contact']),('index.html','www.coexistence-walk.de')]
    def links(entries):return ''.join(f'<li><a href="{h(path)}">{h(label)}</a></li>' for path,label in entries)
    d=E['donations']
    donation=f'{h(d["recipient"])}'
    if d.get('status')=='published' and d.get('iban'):
        donation+=f'<br>IBAN: <span class="donation-iban">{h(d["iban"])}</span>'
    else:
        donation+='<br><a href="spenden.html">Bankverbindung nach Freigabe</a>'
    donation+=f'<br>Stichwort: <em>{h(d["purpose"])}</em>'
    return f'''<footer class="footer heritage-footer"><div class="container heritage-container"><div class="footer-top"><div class="footer-brand"><a href="index.html" class="nav-logo" aria-label="COEXISTENCE WALK – Startseite"><img src="{MEDIA}logo.webp" width="152" height="152" alt="Coexistence Walk Logo" loading="lazy"></a><p>{h(E['subtitle'])}. Ein unabhängiges, ehrenamtliches Non-Profit-Bildungs- und Dialogprojekt im Nationalpark Eifel und Umgebung, {DATE}.</p><div class="footer-hashtags"><span class="hashtag">#CoexistenceWalk</span><span class="hashtag">#Wolf</span><span class="hashtag">#NationalparkEifel</span></div><div class="footer-social"><a class="hashtag" href="https://www.facebook.com/coexistencewalk/" target="_blank" rel="noopener noreferrer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z"/></svg>@coexistencewalk</a></div></div><div class="footer-links"><h2>Navigation</h2><ul>{links(nav)}</ul></div><div class="footer-links"><h2>Unterstützen</h2><ul>{links(support)}</ul><div class="footer-donation"><h2>Spendenkonto</h2><p>{donation}</p></div></div></div><div class="footer-bottom"><span>© {YEAR} COEXISTENCE WALK – Interessengemeinschaft</span><div class="footer-legal"><a href="impressum.html">Impressum</a><a href="datenschutz.html">Datenschutzerklärung</a><a href="teilnahmebedingungen.html">Teilnahmebedingungen</a><button type="button" class="cookie-settings" id="footer-cookie-settings" data-cookie-settings>Cookie-Einstellungen</button></div></div></div></footer>'''

def image_dialog():
    return '<dialog id="image-dialog" aria-labelledby="image-dialog-title"><div class="image-dialog-panel"><h2 id="image-dialog-title" class="image-dialog-sr">Bild in Großansicht</h2><button class="image-dialog-close" type="button" aria-label="Bildansicht schließen" autofocus><span aria-hidden="true">×</span></button><img class="image-dialog-picture" alt=""><p class="image-dialog-caption"></p><p class="image-dialog-error" role="status" hidden>Das Bild konnte nicht geladen werden.</p></div></dialog>'

def typography(body):
    """Keep the city intact; discretionary German compound breaks only in headings."""
    from bs4 import BeautifulSoup, NavigableString
    soup=BeautifulSoup(body,'html.parser')
    compounds={
        'Veranstaltungsanmeldung':'Veranstaltungs\u00adanmeldung',
        'Veranstaltungsprogramm':'Veranstaltungs\u00adprogramm',
        'Administrationsbereich':'Administrations\u00adbereich',
        'Naturschutzinitiative':'Naturschutz\u00adinitiative', 'Datenschutzerklärung':'Datenschutz\u00aderklärung',
        'Teilnahmebedingungen':'Teilnahme\u00adbedingungen', 'Übernachtungsbuchung':'Übernachtungs\u00adbuchung',
        'Teilnehmerverwaltung':'Teilnehmer\u00adverwaltung', 'Veranstaltungstage':'Veranstaltungs\u00adtage',
        'Ausstellungskatalog':'Ausstellungs\u00adkatalog', 'Ausstellungsleitung':'Ausstellungs\u00adleitung',
        'Fachveranstaltungen':'Fach\u00adveranstaltungen', 'Eigenverantwortung':'Eigen\u00adverantwortung',
        'Datenschutzhinweise':'Datenschutz\u00adhinweise', 'Teilnahmehinweise':'Teilnahme\u00adhinweise',
        'Haftungsausschluss':'Haftungs\u00adausschluss', 'Haftungsausschuss':'Haftungs\u00adausschuss',
        'Mitwirkungspflicht':'Mitwirkungs\u00adpflicht', 'Praxisimpressionen':'Praxis\u00adimpressionen',
        'Kapazitätsgrenzen':'Kapazitäts\u00adgrenzen', 'Fahrgemeinschaft':'Fahr\u00adgemeinschaft',
        'Organisationsteam':'Organisations\u00adteam', 'Projektionsfläche':'Projektions\u00adfläche',
        'Rahmenbedingungen':'Rahmen\u00adbedingungen', 'Kunstausstellung':'Kunst\u00adausstellung',
        'Anmeldeformular':'Anmelde\u00adformular', 'Programmplanung':'Programm\u00adplanung',
        'Programmpunkte':'Programm\u00adpunkte', 'WolfCoexistenceWalk':'Wolf\u00adCoexistence\u00adWalk',
    }
    for node in list(soup.find_all(string=True)):
        if node.parent.name in ('script','style','textarea','code','pre'):continue
        text=str(node)
        if node.find_parent(['h1','h2','h3','h4','h5','h6']):
            for word,broken in compounds.items():text=text.replace(word,broken)
        if 'Schleiden-Gemünd' in text:
            parts=text.split('Schleiden-Gemünd');new=[]
            for i,part in enumerate(parts):
                if i:
                    span=soup.new_tag('span',attrs={'class':'place-name'});span.string='Schleiden-Gemünd';new.append(span)
                if part:new.append(NavigableString(part))
            node.replace_with(*new)
        elif text!=str(node):node.replace_with(NavigableString(text))
    return str(soup)

def make_root_relative_html(html_str):
    from bs4 import BeautifulSoup
    soup=BeautifulSoup(html_str,'html.parser')
    for el in soup.select('a[href],link[href],script[src],img[src],source[src],source[srcset],video[poster]'):
        for attr in ('href','src','poster'):
            if not el.has_attr(attr):continue
            v=el[attr]
            if not v or v.startswith(('/','#','http://','https://','mailto:','tel:','data:')):continue
            el[attr]='/'+v
        if el.has_attr('srcset'):
            parts=[]
            for item in el['srcset'].split(','):
                toks=item.strip().split()
                if toks and not toks[0].startswith(('/','http://','https://','data:')):
                    toks[0]='/'+toks[0]
                if toks:parts.append(' '.join(toks))
            el['srcset']=', '.join(parts)
    return str(soup)

def asset_ver(rel_path):
    p=ROOT/rel_path
    if not p.is_file():return rel_path
    digest=hashlib.sha256(p.read_bytes()).hexdigest()[:8]
    return f'{rel_path}?v={digest}'

def page(path,title,desc,body,og='hero.webp',schema=None,canonical_path=None,include_sitemap=True,extra_head='',extra_scripts=None,clean_dir=None):
    body=typography(body)
    cpath=canonical_path if canonical_path is not None else ('' if path=='index.html' else path)
    canonical=BASE+cpath.lstrip('/')
    if include_sitemap:PAGES.append(canonical)
    title=title+' | COEXISTENCE WALK' if path!='index.html' else title
    schema_tags=f'<script type="application/ld+json">{json.dumps(schema,ensure_ascii=False).replace("<",chr(92)+"u003c")}</script>' if schema else ''
    scripts_html=''.join(f'<script src="{h(asset_ver(src))}" defer></script>' for src in ([MEDIA+'site.js']+(extra_scripts or [])))
    css_href=asset_ver(MEDIA+'site.css')
    html_out=f'''<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{h(title)}</title><meta name="description" content="{h(desc)}"><link rel="canonical" href="{canonical}"><meta property="og:type" content="website"><meta property="og:title" content="{h(title)}"><meta property="og:description" content="{h(desc)}"><meta property="og:url" content="{canonical}"><meta property="og:image" content="{BASE+MEDIA+og}"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#171d14">{extra_head}<link rel="icon" href="favicon.ico"><link rel="stylesheet" href="fonts/fonts.css"><link rel="stylesheet" href="{css_href}"><noscript><style>@media(max-width:1100px){{.nav{{display:block;position:static;max-height:none}}.header{{position:static}}.header-inner{{display:block}}.menu{{display:none}}}}</style></noscript>{schema_tags}</head><body>{header(path)}<main id="main">{body}</main>{footer()}{cookie_banner()}{image_dialog()}{scripts_html}</body></html>'''
    write(path,html_out)
    if clean_dir:
        write(f'{clean_dir}/index.html',make_root_relative_html(html_out))

def ph(title,eyebrow,desc):return f'<section class="page-hero"><div class="wrap"><p class="crumb"><a href="index.html">Startseite</a> / {h(title)}</p><p class="eyebrow">{h(eyebrow)}</p><h1>{h(title)}</h1><p class="lede">{h(desc)}</p></div></section>'
def sec(content,cls=''):return f'<section class="section {cls}"><div class="wrap">{content}</div></section>'
def poster(name,alt):
    from PIL import Image
    w,hh=Image.open(ROOT/(MEDIA+name+'.webp')).size
    return f'<figure class="poster"><a class="image-zoom" data-image-open href="{MEDIA+name}-original.webp" aria-label="{h(alt)} – vergrößern"><img src="{MEDIA+name}.webp" width="{w}" height="{hh}" loading="lazy" alt="{h(alt)}"></a></figure>'
def photo(name,alt):return f'<a class="image-zoom" data-image-open href="{MEDIA+name}" aria-label="{h(alt)} – vergrößern"><img class="photo" src="{MEDIA+name}" loading="lazy" width="1200" height="750" alt="{h(alt)}"></a>'
def status(text):return f'<p class="status">{h(text)}</p>'
def partner_grid():
    items=load('data/partners-2027.json')['items']
    cards=[]
    for item in items:
        name=h(item['name']); url=item.get('url',''); img=localmedia(item['image'])
        if not img: continue
        content=f'<span class="partner-logo-frame"><img src="{img}" width="{int(item["width"])}" height="{int(item["height"])}" alt="" loading="lazy"></span><span class="partner-name">{name}</span>'
        if url.startswith('https://'):
            content=f'<a href="{h(url)}" class="partner-tile" target="_blank" rel="noopener noreferrer" aria-label="{name} – Website (neuer Tab)">{content}</a>'
        else:
            content=f'<div class="partner-tile">{content}</div>'
        cards.append(f'<li>{content}</li>')
    return '<ul class="partner-grid-2027">'+''.join(cards)+'</ul>'

def partner_section():
    return f'<section class="section partner-section" id="partner-new" aria-labelledby="partner-heading"><div class="container heritage-container"><p class="eyebrow">Netzwerk</p><h2 id="partner-heading">Unterstützer &amp; <em>Partner</em></h2><div class="partner-divider" aria-hidden="true"></div>{partner_grid()}</div></section>'

formats=[('Vernissage / Kunstausstellung','Künstlerische Auseinandersetzung mit dem Verhältnis zwischen Menschen und Wolf.'),('Fachveranstaltungen','Wissensvermittlung und fachlicher Austausch rund um Wolf, Wildtiere und Naturschutz.'),('Dialogformate','Raum für unterschiedliche Perspektiven, Fragen und konstruktive Gespräche.')]
format_cards=''.join(f'<article class="card"><span class="number">0{i+1} /</span><h3>{t}</h3><p>{d}</p></article>' for i,(t,d) in enumerate(formats))
reg_status='Die Online-Anmeldung für die gesamte Veranstaltung oder einzelne Veranstaltungstage ist geöffnet. Eine Übernachtungsbuchung erfolgt separat.'

hero=f'''<section id="hero" class="hero heritage-hero"><picture><source media="(max-width:700px)" srcset="{MEDIA}hero-small.webp"><img class="hero-media" src="{MEDIA}hero.webp" width="1600" height="900" fetchpriority="high" alt=""></picture><div class="heritage-grain" aria-hidden="true"></div><div class="heritage-bottom" aria-hidden="true"></div><div class="container heritage-container"><div class="hero-content"><div class="hero-tag"><span class="hero-dot" aria-hidden="true"></span>{DATE} · {h(E['state'])}</div><img class="hero-logo" src="{MEDIA}logo.webp" width="160" height="160" alt="COEXISTENCE WALK Logo" fetchpriority="high"><h1 class="hero-title"><strong>Gemeinsam Gehen<br>für den Wolf</strong>Coexistence<br>Walk <span class="hero-year">{YEAR}</span></h1><p class="hero-subtitle">{h(E['edition'])}</p><div class="hero-meta"><div><span class="hero-meta-label">Region</span><span class="hero-meta-value">{h(E['region'])} · {h(E['city'])}</span></div><div><span class="hero-meta-label">Format</span><span class="hero-meta-value">Exkursionen + Fachevents + Kunst</span></div><div><span class="hero-meta-label">Träger</span><span class="hero-meta-value">Non-Profit Initiative</span></div></div><div class="actions">{btn('/anmeldung-2027','Jetzt anmelden')}{btn('#veranstaltung','Mehr erfahren','outline')}{btn('kunstausstellung-2027.html','Kunstausstellung','outline')}{btn('unterkunft-2027.html','Unterkunft','outline')}</div></div></div><a class="heritage-scroll" href="#veranstaltung" aria-label="Zu den Veranstaltungsinformationen scrollen"><span></span>Scroll</a></section>'''

facts='<div class="facts"><div class="wrap facts-inner">'+''.join(f'<div class="fact"><b>{h(a)}</b><span>{h(b)}</span></div>' for a,b in [(DATE,'Save the Date'),(f'{days} Tage','Natur & Dialog'),(E['region'],'Nord-Eifel'),(E['city'],'Nordrhein-Westfalen')])+'</div></div>'
body=hero+facts+sec(f'''<div class="split" id="veranstaltung"><div><p class="eyebrow">Neue Wege beginnen mit einem Gespräch</p><h2>Gemeinsam unterwegs.<br>Für mehr Verständnis.</h2><p class="lede">Der COEXISTENCE WALK verbindet Naturerfahrung, Wissen und Begegnung. Wir schaffen einen Raum für unterschiedliche Sichtweisen auf das Zusammenleben von Mensch und Wolf – sachlich, offen und respektvoll.</p><p>Auch {YEAR} laden wir Interessierte, Fachleute und Menschen mit unterschiedlichen Erfahrungen zum gemeinsamen Austausch ein.</p>{btn('projekt.html','Das Projekt kennenlernen','outline')}</div>{poster('save-the-date','Save the Date: COEXISTENCE WALK 2027, 11.–18. Juni, Wolfstage in der Eifel')}</div>''')+sec(f'<div class="section-head"><p class="eyebrow">Wolfstage in der Eifel</p><h2>Drei Perspektiven.<br>Ein gemeinsamer Weg.</h2><p class="lede">Veranstaltungsformate der Wolfstage in der Eifel.</p></div><div class="grid three format-grid">{format_cards}</div><div class="actions">{btn("programm-2027.html","Zum Programm")}{btn("/anmeldung-2027","Zur Anmeldung 2027","outline")}</div>','alt')+sec(f'''<div class="split"><div><p class="eyebrow">Save the Date</p><h2>Die Eifel ruft.</h2><p class="lede">{DATE} · Nationalpark Eifel und Umgebung</p><p id="countdown-status">Noch bis zum ersten Veranstaltungstag:</p><div class="countdown" data-countdown data-start="{cdstart}" data-end="{cdend}" aria-hidden="true">{''.join(f'<div><b>–</b><small>{u}</small></div>' for u in ['Tage','Stunden','Minuten','Sekunden'])}</div><p class="mini">Countdown bis zum Tagesbeginn (Europe/Berlin), keine bestätigte Startuhrzeit.</p><div class="actions">{btn('/anmeldung-2027','Jetzt anmelden','gold')}{btn('unterkunft-2027.html','Unterkunft ansehen','outline')}</div></div><div><div class="video"><video controls playsinline preload="none" poster="{MEDIA}hero.webp" width="1280" height="720"><source src="{MEDIA}intro.mp4" type="video/mp4"></video></div></div></div>''','dark')+sec(f'''<div class="split"><div><p class="eyebrow">Kunst als Raum für Dialog</p><h2>{h(X['title'])}</h2><p class="lede">{h(X['subtitle'])}</p><p>Ob Profi oder Hobbykünstler: Dein persönlicher Blick zählt. Die kuratierte Ausstellung lädt zur kreativen Mitgestaltung ein.</p><div class="actions">{btn('kunstausstellung-2027.html','Ausschreibung entdecken')}</div></div>{poster('kunstausstellung','Kunstausstellungsplakat Projektionsfläche Wolf')}</div>''','art')+sec(f'''<div class="split"><figure>{photo('archive.webp','Gruppenfoto des COEXISTENCE WALK 2026')}<figcaption>Rückblick 2026 · aus dem Projektarchiv</figcaption></figure><div><p class="eyebrow">Unsere Geschichte</p><h2>Was uns verbindet.</h2><p class="lede">Die Begegnungen und Erfahrungen der Veranstaltung 2026 bilden einen wichtigen Teil unserer Projektgeschichte.</p>{btn('coexistence-walk-2026.html','Rückblick auf den COEXISTENCE WALK 2026')}{'<div class="actions">'+btn('blog.html','Aktuelles und Blog','outline')+'</div>'}</div></div>''')+sec(f'<div class="section-head"><p class="eyebrow">Dabei sein</p><h2>Wir freuen uns auf Begegnungen.</h2>{status(reg_status)}<div class="actions">{btn("/anmeldung-2027","Zum Anmeldeformular 2027")}{btn("teilnahme-2027.html","Teilnahmeinformationen","outline")}{btn("kontakt.html","Kontakt","outline")}</div></div>','alt')

# Public blog preview: reuse the same published entries and slugs as the blog.
latest=sorted((p for p in load('blog-data.json')['items'] if p.get('status','published')=='published'),key=lambda p:p['date'],reverse=True)[:3]
news_cards=[]
for post in latest:
    slug='blog-'+hashlib.sha256((post['date']+'\0'+post['title']).encode()).hexdigest()[:12]+'.html'
    stamp=datetime.fromisoformat(post['date'].replace('Z','+00:00')).strftime('%d.%m.%Y')
    thumb=localmedia(post.get('thumbnail'))
    pic=f'<img src="{thumb}" alt="" loading="lazy" width="640" height="400">' if thumb else ''
    news_cards.append(f'<article class="card">{pic}<p class="eyebrow">{stamp}</p><h3>{h(post["title"])}</h3>{btn(slug,"Beitrag lesen","outline")}</article>')
body+=sec('<div class="section-head"><p class="eyebrow">Aktuelles</p><h2>Neuigkeiten aus dem Projekt.</h2></div><div class="grid article-list">'+''.join(news_cards)+'</div><div class="actions">'+btn('blog.html','Alle Beiträge','outline')+'</div>')
body+=sec('<div class="section-head"><p class="eyebrow">Gut vorbereitet</p><h2>Entdecken und informieren.</h2></div><div class="grid article-list">'+''.join(f'<article class="card"><h3>{h(t)}</h3><p>{h(d)}</p>{btn(url,"Mehr erfahren","outline")}</article>' for t,d,url in [('Wissenswelt Wolf','Fachinformationen und verlässliche Anlaufstellen.','wissen-2027.html'),('Die Eifel entdecken','Natur, Region und Besucherinformationen.','eifel-2027.html'),('Häufige Fragen','Antworten zur Planung, Teilnahme und Anmeldung 2027.','faq-2027.html')])+'</div>','alt')
body+=partner_section()
schema={'@context':'https://schema.org','@type':'Event','name':f'{E["name"]} {YEAR} – {E["edition"]}','startDate':E['start'],'endDate':E['end'],'eventAttendanceMode':'https://schema.org/OfflineEventAttendanceMode','location':{'@type':'Place','name':E['city'],'address':{'@type':'PostalAddress','addressLocality':E['city'],'postalCode':E['postalCode'],'addressRegion':E['state'],'addressCountry':'DE'}},'organizer':{'@type':'Organization','name':E['name'],'url':BASE},'url':BASE,'image':[BASE+MEDIA+'save-the-date-original.webp'],'description':'Bildungs- und Dialogprojekt mit angekündigten Exkursionen, Fachveranstaltungen, Dialogformaten und Kunstausstellung.'}
page('index.html',f'{E["name"]} {YEAR} – Wolfstage in der Eifel','11.–18. Juni 2027: Gemeinsam Gehen für den Wolf. Natur, Dialog und Kunst in Schleiden-Gemünd.',body,'save-the-date-original.webp',schema)

page('projekt.html','Über das Projekt','Ziele und Geschichte der ehrenamtlichen Initiative.',ph('Gemeinsam Gehen für den Wolf','Die Initiative','Dialog statt Konfrontation. Verständnis statt Polarisierung.')+sec(f'<div class="split"><div><h2>Neue Wege auf alten Pfaden.</h2><p>Unser Anliegen ist es, unterschiedliche Sichtweisen zusammenzuführen und über Ansätze für ein langfristiges, naturnahes Miteinander von Mensch und Wolf zu sprechen.</p><p>Wissenschaftliche Erkenntnisse, praktische Erfahrungen und verschiedene Perspektiven kommen zusammen. Wir wollen bestehende Konzepte reflektieren, über Wolfsmanagement sprechen und einen konstruktiven Austausch über Wildtiere in unserer Kulturlandschaft ermöglichen.</p><p>Das unabhängige, ehrenamtliche Non-Profit-Projekt verbindet Unterwegssein in der Natur mit Wissen und Begegnung. Es lebt von Neugierigen, Fachleuten, Interessierten und auch kritischen Stimmen.</p>{btn("coexistence-walk-2026.html","Unsere Geschichte: Rückblick 2026")}</div><figure>{photo("walk.webp","Wandergruppe im Wald aus dem Archiv 2026")}<figcaption>Projektarchiv 2026</figcaption></figure></div>')+sec('<div class="section-head"><p class="eyebrow">Unser Selbstverständnis</p><h2>Was uns antreibt.</h2></div><div class="grid article-list"><article class="card"><h3>Mission</h3><p>Begegnungen ermöglichen, Wissen zugänglich machen und den respektvollen Austausch über das Zusammenleben von Mensch und Wolf fördern.</p></article><article class="card"><h3>Vision</h3><p>Ein langfristiges Miteinander, das ökologische Zusammenhänge und praktische Herausforderungen berücksichtigt.</p></article><article class="card"><h3>Grundsätze</h3><p>Offenheit, sachlicher Dialog, wissenschaftliche Erkenntnisse und praktische Erfahrungen.</p></article></div>','alt')+sec(f'<div class="section-head"><p class="eyebrow">Projektgeschichte</p><h2>Von Brandenburg in die Eifel.</h2></div><div class="grid article-list"><article class="card"><p class="eyebrow">2026</p><h3>Der gemeinsame Weg</h3><p>Der COEXISTENCE WALK führte 2026 durch Brandenburg.</p>{btn("coexistence-walk-2026.html","Rückblick","outline")}</article><article class="card"><p class="eyebrow">2027</p><h3>Wolfstage in der Eifel</h3><p>{DATE} · Exkursionen, Fachveranstaltungen, Dialog und Kunst sind angekündigt.</p>{btn("programm-2027.html","Programmstatus","outline")}</article></div>')+sec(f'<div class="section-head"><p class="eyebrow">Ansprechpartner</p><h2>Das Projektteam erreichen.</h2></div><div class="grid article-list"><article class="card"><h3>Organisationsteam</h3><p>Allgemeine Projektfragen und Teilnahmeinformationen.</p>{btn("mailto:"+E["contact"],"E-Mail schreiben","outline")}</article><article class="card"><h3>{h(X["lead"])}</h3><p>Ausstellungsleitung · Projektionsfläche Wolf</p>{btn("kontakt.html","Kontaktinformationen","outline")}</article></div>','alt'))

# Chronological 2027 programme from data/program.json (single source of truth for HTML + API).
program_data=load('data/program.json')
program_categories=program_data.get('categories') or [
    {'id':'wanderung','label':'Wanderungen & Exkursionen'},
    {'id':'fachvortrag','label':'Fachvorträge'},
    {'id':'diskussion','label':'Diskussionsrunden'},
    {'id':'kunstausstellung','label':'Kunstausstellung'},
    {'id':'austausch','label':'Interdisziplinärer Austausch'},
]
cat_labels={c['id']:c['label'] for c in program_categories}
program=[p for p in program_data['items'] if p.get('year')==YEAR and p.get('status')=='published' and E['start']<=p.get('date','')<=E['end']]
program.sort(key=lambda p:p.get('date',''))

# Auto-sync Cloudflare Functions program catalog so backend validation matches data/program.json 1:1.
catalog_obj={
    'year': YEAR,
    'start': E['start'],
    'end': E['end'],
    'legalVersions': E.get('legalVersions',{'terms':'2027.1','privacy':'2027.1','orgNotes':'2027.1'}),
    'categories': program_categories,
    'days': [
        {
            'date': p['date'],
            'weekday': p.get('weekday',''),
            'dateLabel': p.get('dateLabel',p['date']),
            'title': p['title'],
            'location': p.get('location',''),
            'items': [it for it in (p.get('programItems') or []) if it.get('publicBookable')]
        }
        for p in program
    ]
}
write('functions/_lib/program-catalog.js',
      '// Auto-synchronisiert aus data/program.json & data/event.json (durch tools/build.py)\n'
      '// Keine erfundenen Programmpunkte – ausschließlich freigegebene 2027-Programmdaten.\n\n'
      f'export const PROGRAM_CATALOG = {json.dumps(catalog_obj, ensure_ascii=False, indent=2)};\n\n'
      'export const VALID_DAY_DATES = new Set(PROGRAM_CATALOG.days.map((d) => d.date));\n'
      'export const DAY_BY_DATE = new Map(PROGRAM_CATALOG.days.map((d) => [d.date, d]));\n'
      'export const BOOKABLE_ITEMS_BY_ID = new Map();\n'
      'export const BOOKABLE_ITEM_IDS_BY_DAY = new Map();\n\n'
      'for (const day of PROGRAM_CATALOG.days) {\n'
      '  const ids = [];\n'
      '  for (const item of day.items) {\n'
      '    if (!item.publicBookable) continue;\n'
      '    BOOKABLE_ITEMS_BY_ID.set(item.id, {\n'
      '      ...item,\n'
      '      dayDate: day.date,\n'
      '      weekday: day.weekday,\n'
      '      dateLabel: day.dateLabel,\n'
      '      dayTitle: day.title\n'
      '    });\n'
      '    ids.push(item.id);\n'
      '  }\n'
      '  BOOKABLE_ITEM_IDS_BY_DAY.set(day.date, ids);\n'
      '}\n')

program_cards=[]
for p in program:
    date_heading=f'{h(p["weekday"])}, {h(p["dateLabel"])}' if p.get('weekday') and p.get('dateLabel') else h(p['date'])
    access=p.get('access')
    access_cls='is-internal' if access=='Intern' else 'is-public'
    badge=f'<span class="program-badge {access_cls}">Zugang: {h(access)}</span>' if access else ''
    highlights=''.join(f'<li>{h(item)}</li>' for item in p.get('highlights') or [])
    highlights_html=f'<ul class="program-highlights">{highlights}</ul>' if highlights else ''
    focus_html=f'<p class="program-focus"><strong>Thematischer Schwerpunkt:</strong> {h(p["focus"])}</p>' if p.get('focus') else ''
    meta_rows=[]
    if p.get('organizations'):meta_rows.append(('Beteiligte Organisationen',', '.join(p['organizations'])))
    if p.get('contributors'):meta_rows.append(('Mitwirkende',', '.join(p['contributors'])))
    if p.get('speaker'):meta_rows.append(('Referent',p['speaker']))
    if p.get('location'):meta_rows.append(('Veranstaltungsort',p['location']))
    meta_html=''.join(f'<dt>{h(k)}</dt><dd>{h(v)}</dd>' for k,v in meta_rows)
    meta_block=f'<dl class="program-meta">{meta_html}</dl>' if meta_html else ''
    program_cards.append(f'<article class="card program-day"><div class="program-day-head"><p class="eyebrow program-date">{date_heading}</p>{badge}</div><h3>{h(p["title"])}</h3>{highlights_html}{focus_html}{meta_block}</article>')
program_html=f'<div class="section-head"><p class="eyebrow">11. bis 18. Juni 2027</p><h2>Tagesprogramm im Überblick</h2><p class="lede">Chronologische Übersicht der acht Veranstaltungstage in der Eifel.</p></div><div class="program-timeline">{"".join(program_cards)}</div><div class="actions">{btn("/anmeldung-2027","Jetzt für Tage & Programmpunkte anmelden")}</div>'
art_highlight=f'''<div class="split program-art-highlight" id="projektionsflaeche-wolf"><div><p class="eyebrow">Begleitende Kunstausstellung</p><h2>Projektionsfläche Wolf</h2><p class="lede">Die begleitende Kunstausstellung widmet sich der künstlerischen Auseinandersetzung mit dem Verhältnis zwischen Menschen und Wolf.</p><p><strong>Leitung:</strong> Frank Sonnemann (Kulturmanager)</p><p>Die Kunstausstellung verfügt über ein gesondertes Konzept und einen eigenen Verlaufsplan.</p><div class="actions">{btn("kunstausstellung-2027.html","Zur Ausschreibung")}</div></div>{poster("kunstausstellung","Plakat der begleitenden Kunstausstellung Projektionsfläche Wolf")}</div>'''
page('programm-2027.html','Programm 2027','Chronologisches Veranstaltungsprogramm der Wolfstage in der Eifel vom 11. bis 18. Juni 2027.',ph('Programm 2027',E['edition'],DATE+' · '+E['city'])+sec(program_html)+sec(art_highlight,'art')+sec('<h2>Veranstaltungsformate</h2><div class="grid three format-grid">'+format_cards+'</div><div class="actions">'+btn('/anmeldung-2027','Zur Anmeldung 2027')+btn('faq-2027.html','Häufige Fragen','outline')+btn('referenten-2027.html','Referenten & Mitwirkende','outline')+'</div>','alt'))

features=['Mehrbettzimmer und Ferienwohnungen','Gruppensäle und Speisesaal','Kaminzimmer','Selbstversorgerküche','Gymnastikhalle','Außenbereich mit Grill- und Bolzplatz','Parkplätze für Gäste','Direkte Lage am Nationalpark Eifel','Gäste-WLAN im Kaminzimmer und in den Sälen (laut FAQ)']
page('unterkunft-2027.html','Unterkunft und Anreise','Auszeit Eifel Gästehaus in Schleiden – vorgesehene Gruppenunterkunft.',ph('Unterkunft & Anreise','Wolfstage in der Eifel','Gemeinsam in der Eifel – die vorgesehene Gruppenunterkunft.')+sec(f'<div class="split"><div><p class="eyebrow">Vorgesehene Gruppenunterkunft</p><h2>{h(A["name"])}</h2><p>Das Gästehaus liegt oberhalb von Gemünd nahe dem Nationalpark Eifel und verfügt über Übernachtungs- und Gemeinschaftsmöglichkeiten für Gruppen.</p><ul class="feature-list">'+''.join(f'<li>{h(f)}</li>' for f in features)+f'</ul><p class="mini">Ausstattung laut <a href="{h(A["website"])}">offizieller Website</a>. Die konkrete Nutzung im Rahmen der Wolfstage ist noch nicht bestätigt.</p></div><div class="card"><p class="eyebrow">Anreise</p><h3>{h(A["name"])}</h3><address>{h(A["address"])}<br>{h(A["city"])}<br>Deutschland</address><p>Die Adresse bezeichnet die Unterkunft, nicht einen bestätigten Veranstaltungs- oder Ausstellungsort.</p><div class="actions">{btn("https://www.openstreetmap.org/search?query="+quote(A["address"]+", "+A["city"]),"Karte / Anreise planen","outline")}{btn(A["website"],"Website der Unterkunft","outline")}</div><p class="mini">Externe Links werden erst beim Anklicken aufgerufen.</p></div></div>')+sec(f'<h2>Veranstaltungsanmeldung &amp; Übernachtungsbuchung</h2>{status(reg_status)}<div class="actions">{btn("/anmeldung-2027","Zur Veranstaltungsanmeldung")}{btn("teilnahme-2027.html","Teilnahmeinformationen","outline")}</div>','alt')+sec('<div class="section-head"><p class="eyebrow">Reiseplanung</p><h2>Gut ankommen.</h2></div><div class="grid article-list"><article class="card"><h3>Bus und Bahn</h3><p>Informationen zur Anreise und Mobilität in der Region bietet die Nationalparkverwaltung. Fahrpläne bitte kurz vor der Reise prüfen.</p>'+btn('https://nationalpark-eifel.de/anreise/','Offizielle Anreiseinformationen','outline')+'</article><article class="card"><h3>Weitere Unterkünfte</h3><p>Für individuelle Übernachtungen findest du regionale Informationen beim Nationalpark. Eine Buchung ist nicht Bestandteil dieser Website.</p>'+btn('https://nationalpark-eifel.de/de/anreise-unterkunft/','Regionale Informationen','outline')+'</article><article class="card"><h3>Offene Fragen</h3><p>Preise, Verpflegung, Buchungsablauf und individuelle Anforderungen werden nach Bestätigung veröffentlicht.</p>'+btn('faq-2027.html','Häufige Fragen','outline')+'</article></div>'))

# Render all original DOCX paragraphs with semantic sections; preserve wording.
pars=load('data/ausschreibung.json'); headings={'Dein Blick zählt – ob Profi oder Hobbykünstler','Sichtbarkeit und Wertschätzung für deine Kunst','Rahmenbedingungen auf einen Blick','Mach mit und gib dem Thema dein Gesicht!'}; bullets=('Völlige Freiheit','Deine Gedanken','Idee vor','Ausstellung vor Ort','Presse &','Verkauf möglich','Zeitraum:','Ort:','Alter:','Kosten &','Per E-Mail:','Per Telefon,')
arttext=''; inlist=False
for p in pars[3:]:
    isbullet=p.startswith(bullets)
    if isbullet and not inlist:arttext+='<ul>';inlist=True
    if not isbullet and inlist:arttext+='</ul>';inlist=False
    escaped=h(p)
    for target,href in [(E['contact'],'mailto:'+E['contact']),(X['email'],'mailto:'+X['email']),('01713074051','tel:'+X['internationalPhone']),('www.coexistence-walk.de','index.html')]: escaped=escaped.replace(h(target),f'<a href="{h(href)}">{h(target)}</a>')
    if isbullet:arttext+='<li>'+escaped+'</li>'
    elif p in headings:arttext+='<h2>'+escaped+'</h2>'
    else:arttext+='<p>'+escaped+'</p>'
if inlist:arttext+='</ul>'
contact_buttons=btn('mailto:'+X['email'],'E-Mail an Frank')+btn('tel:'+X['internationalPhone'],'Anrufen','outline')+btn('https://wa.me/'+X['internationalPhone'].lstrip('+'),'WhatsApp','outline')
page('kunstausstellung-2027.html',X['title'],'Öffentliche Ausschreibung für Berufs- und Hobbykünstler – 11.–18. Juni 2027.',ph(X['title'],'Kunstausstellung · '+str(YEAR),X['subtitle']+' · '+DATE+' · '+E['city'])+sec(f'<div class="split"><div><p class="eyebrow">Einladung zur kreativen Mitgestaltung</p><h2>Dein Blick zählt.</h2><p class="lede">Eine kuratierte Ausstellung für unterschiedliche Perspektiven auf Mensch und Wolf. Offen für Berufs- und Hobbykünstler, ohne Mindestalter und ohne Teilnahmegebühr.</p><p>Ausstellungsleitung: {h(X["lead"])}</p><div class="actions">{btn("#ausschreibung","Ausschreibung lesen")}{btn("#mitwirken","Jetzt mitwirken","outline")}</div></div>{poster("kunstausstellung","Originalplakat: Projektionsfläche Wolf – Künstlerische Perspektiven auf Mensch & Wildtier")}</div>','art')+sec(f'<article class="prose" id="ausschreibung"><p class="eyebrow">Originalausschreibung</p><h2>{h(pars[0])} {h(pars[1])}</h2><p><strong>{h(pars[2])}</strong></p>{arttext}</article>')+sec(f'<div id="mitwirken"><h2>Kontakt zur Ausstellungsleitung</h2><p>{h(X["lead"])} · {h(X["phone"])} · <a href="mailto:{h(X["email"])}">{h(X["email"])}</a></p><div class="actions">{contact_buttons}</div><p class="mini">WhatsApp ist ein externer Dienst; alternativ erreichst du uns per E-Mail oder Telefon.</p></div>','alt'),'kunstausstellung-original.webp')

page('teilnahme-2027.html','Teilnahme und Anmeldung','Informationen zur Teilnahme und Anmeldung an den Wolfstagen 2027.',ph('Teilnahme & Anmeldung',E['edition'],DATE+' · '+E['city'])+sec(f'<div class="prose"><h2>Online-Anmeldung 2027</h2>{status(reg_status)}<p>Über unser Anmeldeformular kannst du dich ohne Benutzerkonto für die gesamte Veranstaltungswoche oder gezielt für einzelne Veranstaltungstage und öffentlich buchbare Programmpunkte anmelden. Nach Verifizierung deiner E-Mail-Adresse erhältst du deine Anmeldebestätigung sowie einen persönlichen Link, um deine Angaben jederzeit zu ändern oder zu stornieren.</p><div class="actions">{btn("/anmeldung-2027","Zum Anmeldeformular 2027")}{btn("programm-2027.html","Programm ansehen","outline")}</div></div>')+sec('<div class="prose" id="teilnahmehinweise"><p class="eyebrow">Wichtige Hinweise</p><h2>Organisatorische Teilnahmehinweise</h2><ul><li><strong>Eigenverantwortliche Teilnahme:</strong> Die Teilnahme an Exkursionen, Fachveranstaltungen und Dialogformaten erfolgt auf eigene Verantwortung. Für Wanderungen im Nationalpark Eifel wird witterungsangepasste Kleidung und festes Schuhwerk vorausgesetzt.</li><li><strong>Übernachtung und Anreise:</strong> Die Anmeldung über diese Website bezieht sich ausschließlich auf das Veranstaltungsprogramm. Anreise, Verpflegung und eine etwaige Übernachtung werden eigenständig organisiert.</li><li><strong>Mitgebrachte Hunde:</strong> Bitte gib im Formular verbindlich an, ob du einen Hund mitbringst (inklusive Anzahl). Es gelten Leinenpflicht, Naturschutzregeln sowie eine gültige Hundehalter-Haftpflichtversicherung.</li><li><strong>Kapazitäten und Warteliste:</strong> Ist die Kapazität für die Gesamtveranstaltung oder einzelne Tage erreicht, wirst du automatisch auf die Warteliste aufgenommen und rückst bei Stornierungen automatisch nach.</li></ul><div class="actions">'+btn('teilnahmebedingungen.html','Vollständige Teilnahmebedingungen lesen','outline')+'</div></div>','alt')+sec(f'<h2>Mitwirkung an der Kunstausstellung</h2><p>Die öffentliche Ausschreibung für Kunstschaffende ist bereits verfügbar. Eine Anfrage bei der Ausstellungsleitung ist möglich.</p>{btn("kunstausstellung-2027.html","Zur Ausschreibung")}')+sec(f'<div class="section-head"><p class="eyebrow">Mitwirken</p><h2>So kannst du dich einbringen.</h2></div><div class="grid article-list"><article class="card"><h3>Mitwandern und mitreden</h3><p>Wähle deine gewünschten Tage und Programmpunkte direkt im Anmeldeformular aus.</p>{btn("/anmeldung-2027","Jetzt anmelden","outline")}</article><article class="card"><h3>Ehrenamtlich unterstützen</h3><p>Wenn du das Projekt unterstützen möchtest, kannst du das Organisationsteam kontaktieren. Ein konkreter Einsatz wird individuell abgestimmt.</p>{btn("mailto:"+E["contact"]+"?subject="+quote("Interesse an ehrenamtlicher Unterstützung"),"Interesse mitteilen","outline")}</article><article class="card"><h3>Finanziell unterstützen</h3><p>Informationen zum vorhandenen Spendenkonto.</p>{btn("spenden.html","Spendeninformationen","outline")}</article></div>','alt')+sec(f'<div class="prose"><h2>Fragen zur Teilnahme?</h2><p>Bei Rückfragen vor oder nach deiner Anmeldung erreichst du das Organisationsteam jederzeit per E-Mail.</p><div class="actions">{btn("mailto:"+E["contact"]+"?subject="+quote("Frage zum COEXISTENCE WALK 2027"),"E-Mail an das Team")}{btn("faq-2027.html","Häufige Fragen","outline")}</div></div>'))

# ==============================================================================
# Anmeldeformular 2027 (/anmeldung-2027)
# Strikte Datensparsamkeit: ausschließlich die angeforderten Felder, keine
# vorausgewählten Einwilligungen, echte 2027-Programmpunkte aus data/program.json.
# ==============================================================================
total_bookable=sum(len([it for it in (d.get('programItems') or []) if it.get('publicBookable')]) for d in program)
cat_counts={c['id']:0 for c in program_categories}
for d in program:
    for it in (d.get('programItems') or []):
        if it.get('publicBookable') and it.get('category') in cat_counts:
            cat_counts[it['category']]+=1

filter_pills_html=(
    f'<button type="button" class="reg-filter-pill" data-format-filter="all" aria-pressed="true">Alle Formate ({total_bookable})</button>'
    + ''.join(
        f'<button type="button" class="reg-filter-pill" data-format-filter="{h(c["id"])}" aria-pressed="false">{h(c["label"])} ({cat_counts[c["id"]]})</button>'
        for c in program_categories
    )
)

day_cards_html=[]
for d in program:
    bookable_items=[it for it in (d.get('programItems') or []) if it.get('publicBookable')]
    if not bookable_items:continue
    d_date=h(d['date'])
    d_heading=f'{h(d.get("weekday",""))}, {h(d.get("dateLabel",d["date"]))}'
    d_loc=f'<span class="reg-day-loc">Ort: {h(d["location"])}</span>' if d.get('location') else ''
    items_li=[]
    for it in bookable_items:
        cat_id=it.get('category','austausch')
        cat_lbl=cat_labels.get(cat_id,cat_id)
        items_li.append(
            f'<li class="reg-item-row" data-category="{h(cat_id)}">'
            f'<label class="reg-item-label" for="item-{h(it["id"])}">'
            f'<span class="reg-item-main">'
            f'<input type="checkbox" id="item-{h(it["id"])}" name="selectedItems" value="{h(it["id"])}" data-day="{d_date}">'
            f'<span class="reg-item-title">{h(it["title"])}</span>'
            f'</span>'
            f'<span class="reg-cat-tag">{h(cat_lbl)}</span>'
            f'</label>'
            f'</li>'
        )
    day_cards_html.append(
        f'<div class="reg-day-card">'
        f'<div class="reg-day-header">'
        f'<label class="reg-day-toggle" for="day-{d_date}">'
        f'<input type="checkbox" id="day-{d_date}" name="selectedDays" value="{d_date}">'
        f'<span class="reg-day-title-group">'
        f'<span class="reg-day-date">{d_heading}</span>'
        f'<span class="reg-day-title">{h(d["title"])}</span>'
        f'{d_loc}'
        f'</span>'
        f'</label>'
        f'<div class="reg-day-right">'
        f'<span class="reg-day-count" data-day-count>0/{len(bookable_items)} Pkt.</span>'
        f'<span class="reg-cap-badge" data-day-cap="{d_date}">Buchbar</span>'
        f'<button type="button" class="reg-day-expand" data-day-expand aria-expanded="false" aria-controls="panel-{d_date}">Details</button>'
        f'</div>'
        f'</div>'
        f'<div class="reg-items-panel" id="panel-{d_date}" hidden>'
        f'<ul class="reg-items-list">{"".join(items_li)}</ul>'
        f'</div>'
        f'</div>'
    )

reg_facts=f'''<div class="facts"><div class="wrap facts-inner"><div class="fact"><b>{h(DATE)}</b><span>{days} Veranstaltungstage</span></div><div class="fact"><b><span class="place-name">{h(E['city'])}</span></b><span>{h(E['region'])}</span></div><div class="fact"><b>Ohne Konto</b><span>Änderung &amp; Storno per Link</span></div><div class="fact"><b id="reg-fact-availability">Geöffnet</b><span id="reg-fact-availability-sub">Automatische Warteliste</span></div></div></div>'''

anmeldung_body=ph('Anmeldung 2027',E['edition'],f'Gemeinsam unterwegs in {E["city"]} – melde dich ohne Benutzerkonto für die gesamte Woche oder einzelne Tage an.')+reg_facts+sec(f'''
<div id="cw2027-registration-app">
  <div id="reg-live-banner" class="reg-banner" role="status" aria-live="polite" hidden></div>
  <div id="reg-verify-view" hidden aria-live="polite"></div>
  <div id="reg-result-view" hidden aria-live="polite"></div>
  <div id="reg-manage-header" class="reg-manage-header" hidden></div>

  <div id="reg-error-summary" class="reg-error-summary" role="alert" tabindex="-1" hidden>
    <h2>Bitte überprüfe folgende Angaben:</h2>
    <ul id="reg-error-list"></ul>
  </div>

  <div class="reg-layout">
    <div class="reg-main">
      <form id="cw2027-form" novalidate>
        <div class="reg-section" id="sec-person" role="group" aria-labelledby="h-sec-person">
          <div class="reg-section-head">
            <p class="eyebrow">01 / Kontaktdaten</p>
            <h2 id="h-sec-person">Persönliche Angaben</h2>
            <p class="reg-section-intro">Nach dem Grundsatz der Datensparsamkeit erheben wir nur die für deine Anmeldung und Bestätigung notwendigen Kontaktdaten. Pflichtfelder sind mit <span class="reg-req">*</span> markiert.</p>
          </div>
          <div class="reg-grid">
            <div class="reg-field">
              <label class="reg-label" for="reg-salutation">Anrede <span class="reg-opt">(optional)</span></label>
              <select class="reg-select" id="reg-salutation" name="salutation" aria-describedby="err-salutation">
                <option value="">Keine Angabe</option>
                <option value="Frau">Frau</option>
                <option value="Herr">Herr</option>
                <option value="Divers">Divers</option>
              </select>
              <p class="reg-field-error" id="err-salutation"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-academic-title">Akademischer Titel <span class="reg-opt">(optional)</span></label>
              <input class="reg-input" type="text" id="reg-academic-title" name="academicTitle" maxlength="60" autocomplete="honorific-prefix" placeholder="z. B. Dr., Prof." aria-describedby="err-academicTitle">
              <p class="reg-field-error" id="err-academicTitle"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-first-name">Vorname <span class="reg-req" aria-hidden="true">*</span></label>
              <input class="reg-input" type="text" id="reg-first-name" name="firstName" required maxlength="100" autocomplete="given-name" aria-describedby="err-firstName">
              <p class="reg-field-error" id="err-firstName"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-last-name">Nachname <span class="reg-req" aria-hidden="true">*</span></label>
              <input class="reg-input" type="text" id="reg-last-name" name="lastName" required maxlength="100" autocomplete="family-name" aria-describedby="err-lastName">
              <p class="reg-field-error" id="err-lastName"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-email">E-Mail-Adresse <span class="reg-req" aria-hidden="true">*</span></label>
              <input class="reg-input" type="email" id="reg-email" name="email" required maxlength="254" autocomplete="email" inputmode="email" aria-describedby="hint-email err-email">
              <p class="reg-hint" id="hint-email">Für deine Bestätigung sowie deinen persönlichen Änderungs- und Stornierungslink.</p>
              <p class="reg-field-error" id="err-email"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-phone">Telefonnummer <span class="reg-opt">(optional)</span></label>
              <input class="reg-input" type="tel" id="reg-phone" name="phone" maxlength="40" autocomplete="tel" inputmode="tel" placeholder="Für kurzfristige Rückfragen vor Ort" aria-describedby="err-phone">
              <p class="reg-field-error" id="err-phone"></p>
            </div>
          </div>
        </div>

        <div class="reg-section" id="sec-program" role="group" aria-labelledby="h-sec-program">
          <div class="reg-section-head">
            <p class="eyebrow">02 / Tage &amp; Formate</p>
            <h2 id="h-sec-program">Veranstaltungsprogramm 2027</h2>
            <p class="reg-section-intro">Nimm an der gesamten Veranstaltungswoche teil oder wähle gezielt einzelne Tage und öffentlich buchbare Programmpunkte. Über „Details“ kannst du jeden Tag einzeln anpassen.</p>
          </div>

          <div class="reg-field">
            <span class="reg-label">Teilnahmeumfang <span class="reg-req" aria-hidden="true">*</span></span>
            <div class="reg-choice-grid" role="radiogroup" aria-label="Teilnahmeumfang">
              <label class="reg-choice-card" for="scope-full">
                <input type="radio" id="scope-full" name="participationScope" value="full">
                <span class="reg-choice-body">
                  <strong>Gesamte Veranstaltung</strong>
                  <span>Alle 8 Tage (11.–18. Juni 2027) mit allen öffentlich buchbaren Programmpunkten.</span>
                </span>
              </label>
              <label class="reg-choice-card" for="scope-single">
                <input type="radio" id="scope-single" name="participationScope" value="single_days">
                <span class="reg-choice-body">
                  <strong>Einzelne Veranstaltungstage</strong>
                  <span>Individuelle Mehrfachauswahl einzelner Tage, Wanderungen, Vorträge und Dialogformate.</span>
                </span>
              </label>
            </div>
            <p class="reg-field-error" id="err-participationScope"></p>
          </div>

          <div class="reg-filter-bar" role="toolbar" aria-label="Programmformate filtern">
            {filter_pills_html}
          </div>

          <div class="reg-selection-bar">
            <strong id="reg-selection-counter" aria-live="polite">Ausgewählt: 0 von 8 Veranstaltungstagen · 0 Programmpunkte</strong>
            <div class="reg-selection-actions">
              <button type="button" class="reg-link-btn" id="btn-select-visible">Angezeigte auswählen</button>
              <button type="button" class="reg-link-btn" id="btn-clear-program">Zurücksetzen</button>
            </div>
          </div>

          <p class="reg-field-error" id="err-selectedProgram"></p>
          <div class="reg-days-list">
            {''.join(day_cards_html)}
          </div>
        </div>

        <div class="reg-section" id="sec-travel" role="group" aria-labelledby="h-sec-travel">
          <div class="reg-section-head">
            <p class="eyebrow">03 / Logistik &amp; Begleitung</p>
            <h2 id="h-sec-travel">Organisation und Anreise</h2>
            <p class="reg-section-intro">Optionale Angaben zu deiner Anreise sowie die verbindliche Angabe zu mitgebrachten Hunden.</p>
          </div>

          <div class="reg-grid">
            <div class="reg-field">
              <label class="reg-label" for="reg-arrival-date">Anreisedatum <span class="reg-opt">(optional)</span></label>
              <input class="reg-input" type="date" id="reg-arrival-date" name="arrivalDate" min="2027-06-01" max="2027-06-25" aria-describedby="err-arrivalDate">
              <p class="reg-field-error" id="err-arrivalDate"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-departure-date">Abreisedatum <span class="reg-opt">(optional)</span></label>
              <input class="reg-input" type="date" id="reg-departure-date" name="departureDate" min="2027-06-01" max="2027-06-30" aria-describedby="err-departureDate">
              <p class="reg-field-error" id="err-departureDate"></p>
            </div>

            <div class="reg-field">
              <label class="reg-label" for="reg-travel-mode">Anreiseart <span class="reg-opt">(optional)</span></label>
              <select class="reg-select" id="reg-travel-mode" name="travelMode" aria-describedby="err-travelMode">
                <option value="">Keine Angabe</option>
                <option value="pkw">PKW</option>
                <option value="bahn">Bahn</option>
                <option value="fahrrad">Fahrrad</option>
                <option value="zu_fuss">Zu Fuß</option>
                <option value="sonstiges">Sonstiges</option>
              </select>
              <p class="reg-field-error" id="err-travelMode"></p>
            </div>

            <div class="reg-field" style="justify-content:flex-end">
              <div class="reg-check-row">
                <input type="checkbox" id="reg-carpool" name="carpoolInterest">
                <label for="reg-carpool"><strong>Interesse an einer Fahrgemeinschaft</strong> <span class="reg-opt">(optional)</span></label>
              </div>
            </div>

            <div class="reg-field reg-span-2">
              <span class="reg-label">Hund wird mitgebracht <span class="reg-req" aria-hidden="true">*</span></span>
              <div class="reg-inline-radios" role="radiogroup" aria-label="Hund wird mitgebracht">
                <label class="reg-choice-card" for="dog-yes">
                  <input type="radio" id="dog-yes" name="bringsDog" value="yes">
                  <span class="reg-choice-body"><strong>Ja</strong></span>
                </label>
                <label class="reg-choice-card" for="dog-no">
                  <input type="radio" id="dog-no" name="bringsDog" value="no">
                  <span class="reg-choice-body"><strong>Nein</strong></span>
                </label>
              </div>
              <p class="reg-field-error" id="err-bringsDog"></p>

              <div id="dog-count-group" class="reg-field reg-conditional" hidden>
                <label class="reg-label" for="reg-dog-count">Anzahl der Hunde <span class="reg-req" aria-hidden="true">*</span></label>
                <input class="reg-input" type="number" id="reg-dog-count" name="dogCount" min="1" max="5" step="1" inputmode="numeric" disabled aria-describedby="hint-dog-count err-dogCount">
                <p class="reg-hint" id="hint-dog-count">Bitte beachte die Leinenpflicht sowie die Hinweise zu mitgeführten Hunden in den <a href="teilnahmebedingungen.html">Teilnahmebedingungen</a>.</p>
                <p class="reg-field-error" id="err-dogCount"></p>
              </div>
            </div>
          </div>
        </div>

        <div class="reg-section" id="sec-legal" role="group" aria-labelledby="h-sec-legal">
          <div class="reg-section-head">
            <p class="eyebrow">04 / Abschluss</p>
            <h2 id="h-sec-legal">Rechtliches und Datenschutz</h2>
            <p class="reg-section-intro">Keine Einwilligung ist vorausgewählt. Freiwillige Einwilligungen sind keine Voraussetzung für die Teilnahme und jederzeit widerrufbar.</p>
          </div>

          <div id="reg-legal-mandatory-wrap" class="reg-legal-list">
            <div>
              <div class="reg-check-row">
                <input type="checkbox" id="reg-terms" name="acceptedTerms" required aria-describedby="err-acceptedTerms">
                <label for="reg-terms">Ich habe die <a href="teilnahmebedingungen.html" target="_blank" rel="noopener">Teilnahmebedingungen</a> gelesen und akzeptiere diese. <span class="reg-req" aria-hidden="true">*</span></label>
              </div>
              <p class="reg-field-error" id="err-acceptedTerms"></p>
            </div>

            <div>
              <div class="reg-check-row">
                <input type="checkbox" id="reg-privacy" name="acknowledgedPrivacy" required aria-describedby="err-acknowledgedPrivacy">
                <label for="reg-privacy">Ich habe die <a href="datenschutz.html#anmeldung-2027" target="_blank" rel="noopener">Datenschutzhinweise</a> zur Veranstaltungsanmeldung zur Kenntnis genommen. <span class="reg-req" aria-hidden="true">*</span></label>
              </div>
              <p class="reg-field-error" id="err-acknowledgedPrivacy"></p>
            </div>

            <div>
              <div class="reg-check-row">
                <input type="checkbox" id="reg-org-notes" name="acknowledgedOrgNotes" required aria-describedby="err-acknowledgedOrgNotes">
                <label for="reg-org-notes">Ich habe die <a href="teilnahmebedingungen.html#teilnahmehinweise" target="_blank" rel="noopener">organisatorischen Teilnahmehinweise</a> zur Kenntnis genommen. <span class="reg-req" aria-hidden="true">*</span></label>
              </div>
              <p class="reg-field-error" id="err-acknowledgedOrgNotes"></p>
            </div>
          </div>

          <div class="reg-legal-optional-box">
            <p class="reg-legal-optional-title">Freiwillige Einwilligung (optional)</p>
            <div class="reg-check-row is-optional">
              <input type="checkbox" id="reg-consent-media" name="consentMedia">
              <label for="reg-consent-media"><strong>Foto- und Videoeinwilligung:</strong> Ich willige ein, dass während des Coexistence Walk 2027 erstellte Fotos und Videos meiner Person für die nicht-kommerzielle Berichterstattung und Öffentlichkeitsarbeit des Projekts (Website, Presse, Archiv) verwendet werden dürfen (<a href="teilnahmebedingungen.html" target="_blank" rel="noopener">Details</a>). Jederzeit widerrufbar.</label>
            </div>
          </div>

          <div id="reg-turnstile-wrap" class="turnstile-wrap">
            <span class="reg-label">Spam-Schutz (Cloudflare Turnstile) <span class="reg-req" aria-hidden="true">*</span></span>
            <p class="reg-hint">Schutz vor automatisierten Anmeldungen ohne Werbe-Tracking (<a href="datenschutz.html#anmeldung-2027" target="_blank" rel="noopener">Datenschutzhinweis</a>).</p>
            <div id="turnstile-container" class="turnstile-box"></div>
            <p id="turnstile-status-note" class="mini"></p>
            <p class="reg-field-error" id="err-turnstileToken"></p>
          </div>

          <div class="reg-submit-bar">
            <button type="submit" class="btn" id="reg-submit-btn">Verbindlich anmelden <span aria-hidden="true">↗</span></button>
            <span class="mini">Bestätigung und persönlicher Änderungslink folgen direkt per E-Mail.</span>
          </div>
        </div>
      </form>

      <div id="reg-danger-zone" class="reg-danger-zone" hidden>
        <h3>Stornierung und DSGVO-Datenlöschung</h3>
        <p class="mini">Wenn du nicht teilnehmen kannst, storniere bitte deine Anmeldung, damit Wartelistenplätze nachrücken können. Alternativ kannst du sämtliche gespeicherten personenbezogenen Daten sofort und vollständig löschen.</p>
        <div class="actions">
          <button type="button" class="btn danger-outline" id="btn-cancel-registration">Teilnahme stornieren</button>
          <button type="button" class="btn danger" id="btn-delete-gdpr">Alle Daten gemäß DSGVO löschen</button>
        </div>
      </div>

      <details class="reg-recover-box" id="reg-recover-details">
        <summary>Bereits angemeldet? Persönlichen Änderungs-, Stornierungs- oder Verifizierungslink erneut anfordern</summary>
        <div class="reg-recover-inner">
          <p class="mini">Gib die E-Mail-Adresse ein, mit der du dich angemeldet hast. Aus Sicherheitsgründen senden wir dir einen neuen persönlichen Link.</p>
          <form id="recover-form" novalidate>
            <div class="reg-grid">
              <div class="reg-field">
                <label class="reg-label" for="recover-email">E-Mail-Adresse</label>
                <input class="reg-input" type="email" id="recover-email" maxlength="254" required autocomplete="email">
              </div>
              <div class="reg-field" style="justify-content:flex-end">
                <button type="submit" class="btn outline" id="recover-submit-btn">Link anfordern</button>
              </div>
            </div>
            <div id="recover-turnstile-container" class="turnstile-box" style="margin-top:.75rem"></div>
            <p id="recover-feedback" class="mini" role="status" aria-live="polite"></p>
          </form>
        </div>
      </details>
    </div>

    <aside class="reg-sidebar" aria-label="Anmeldeübersicht">
      <div class="reg-summary-card">
        <p class="eyebrow">Übersicht</p>
        <h2>Deine Auswahl</h2>
        <dl class="reg-summary-dl">
          <div><dt>Teilnahmeumfang</dt><dd id="sum-scope">Noch nicht gewählt</dd></div>
          <div><dt>Programm 2027</dt><dd id="sum-program">Noch keine Programmpunkte gewählt</dd></div>
          <div><dt>Hund</dt><dd id="sum-dog">Noch nicht angegeben</dd></div>
          <div><dt>Verfügbarkeit</dt><dd id="sum-availability">Wird geladen…</dd></div>
        </dl>
        <p class="mini" style="margin:0">Kostenfreie Programmteilnahme · Übernachtung erfolgt eigenständig · Bestätigung per E-Mail.</p>
        <ul class="reg-step-nav" aria-label="Abschnitte im Formular">
          <li><a href="#sec-person"><span>01</span> Persönliche Angaben</a></li>
          <li><a href="#sec-program"><span>02</span> Programm 2027</a></li>
          <li><a href="#sec-travel"><span>03</span> Organisation &amp; Anreise</a></li>
          <li><a href="#sec-legal"><span>04</span> Rechtliches &amp; Absenden</a></li>
        </ul>
      </div>

      <div class="reg-summary-card" style="border-left-color:var(--fern)">
        <p class="eyebrow">Auf dem Laufenden bleiben</p>
        <h2 style="font-size:1.5rem">Separater Newsletter</h2>
        <p class="mini" style="margin-bottom:1rem">Möchtest du unabhängig von der Veranstaltungsanmeldung Neuigkeiten per E-Mail erhalten? Dafür gibt es ein eigenes Formular.</p>
        <a class="btn outline" href="/newsletter" style="width:100%">Zum Newsletter-Formular <span aria-hidden="true">↗</span></a>
      </div>
    </aside>
  </div>
</div>
''')

page(
    'anmeldung-2027.html',
    'Anmeldung 2027',
    'Online-Anmeldeformular für den COEXISTENCE WALK 2027 – Wolfstage in der Eifel (11.–18. Juni 2027).',
    anmeldung_body,
    canonical_path='anmeldung-2027',
    include_sitemap=True,
    extra_head='<meta name="referrer" content="no-referrer">',
    extra_scripts=[MEDIA+'registration.js'],
    clean_dir='anmeldung-2027'
)

# ==============================================================================
# Eigenständiges Newsletter-Formular (/newsletter) – vollständig getrennt von /anmeldung-2027
# ==============================================================================
newsletter_body=ph('Newsletter','Auf dem Laufenden bleiben','Neuigkeiten, Programmhinweise und künftige Termine des COEXISTENCE WALK – unabhängig von der Veranstaltungsanmeldung.')+sec('''
<div class="reg-layout" id="cw2027-newsletter-app">
  <div class="reg-main">
    <div id="nl-banner" class="reg-banner" role="status" aria-live="polite" hidden></div>

    <form id="nl-form" novalidate>
      <div class="reg-section" style="border-bottom:0;margin-bottom:0;padding-bottom:0">
        <div class="reg-section-head">
          <p class="eyebrow">Double-Opt-In</p>
          <h2>Für den Newsletter anmelden</h2>
          <p class="reg-section-intro">Du erhältst zunächst eine Bestätigungs-E-Mail. Erst nach dem Klick auf den Bestätigungslink wirst du in den Verteiler aufgenommen. Eine Abmeldung und vollständige Datenlöschung ist jederzeit mit einem Klick möglich.</p>
        </div>

        <div class="reg-grid" style="margin-bottom:1.5rem">
          <div class="reg-field">
            <label class="reg-label" for="nl-email">E-Mail-Adresse <span class="reg-req" aria-hidden="true">*</span></label>
            <input class="reg-input" type="email" id="nl-email" name="email" required maxlength="254" autocomplete="email" inputmode="email" aria-describedby="err-nl-email">
            <p class="reg-field-error" id="err-nl-email"></p>
          </div>
          <div class="reg-field">
            <label class="reg-label" for="nl-first-name">Vorname <span class="reg-opt">(optional, für persönliche Anrede)</span></label>
            <input class="reg-input" type="text" id="nl-first-name" name="firstName" maxlength="80" autocomplete="given-name" aria-describedby="err-nl-firstName">
            <p class="reg-field-error" id="err-nl-firstName"></p>
          </div>
        </div>

        <div class="reg-legal-list">
          <div>
            <div class="reg-check-row">
              <input type="checkbox" id="nl-consent" name="consentNewsletter" required aria-describedby="err-nl-consentNewsletter">
              <label for="nl-consent"><strong>Freiwillige Newsletter-Einwilligung:</strong> Ich möchte per E-Mail über Neuigkeiten, Programmhinweise und künftige Veranstaltungen des Coexistence Walk informiert werden. Diese Einwilligung kann ich jederzeit widerrufen. <span class="reg-req" aria-hidden="true">*</span></label>
            </div>
            <p class="reg-field-error" id="err-nl-consentNewsletter"></p>
          </div>

          <div>
            <div class="reg-check-row">
              <input type="checkbox" id="nl-privacy" name="acknowledgedPrivacy" required aria-describedby="err-nl-acknowledgedPrivacy">
              <label for="nl-privacy">Ich habe die <a href="datenschutz.html#anmeldung-2027" target="_blank" rel="noopener">Datenschutzhinweise</a> zur Kenntnis genommen. <span class="reg-req" aria-hidden="true">*</span></label>
            </div>
            <p class="reg-field-error" id="err-nl-acknowledgedPrivacy"></p>
          </div>
        </div>

        <div class="turnstile-wrap">
          <span class="reg-label">Spam-Schutz (Cloudflare Turnstile) <span class="reg-req" aria-hidden="true">*</span></span>
          <p class="reg-hint">Schutz vor automatisierten Anmeldungen ohne Werbe-Tracking (<a href="datenschutz.html#anmeldung-2027" target="_blank" rel="noopener">Datenschutzhinweis</a>).</p>
          <div id="nl-turnstile-container" class="turnstile-box"></div>
          <p id="nl-turnstile-note" class="mini"></p>
          <p class="reg-field-error" id="err-nl-turnstileToken"></p>
        </div>

        <div class="reg-submit-bar">
          <button type="submit" class="btn" id="nl-submit-btn">Newsletter abonnieren <span aria-hidden="true">↗</span></button>
          <span class="mini">Kein Spam · Jederzeit per Link abmeldbar.</span>
        </div>
      </div>
    </form>
  </div>

  <aside class="reg-sidebar" aria-label="Hinweis zur Veranstaltungsanmeldung">
    <div class="reg-summary-card">
      <p class="eyebrow">Veranstaltungsteilnahme</p>
      <h2>Anmeldung 2027</h2>
      <p class="mini" style="margin-bottom:1rem">Die Newsletter-Anmeldung ist <strong>keine</strong> Anmeldung zur Veranstaltung. Für die Teilnahme an den Wolfstagen (11.–18. Juni 2027) nutze bitte das eigene Anmeldeformular.</p>
      <a class="btn" href="/anmeldung-2027" style="width:100%">Zur Anmeldung 2027 <span aria-hidden="true">↗</span></a>
    </div>
  </aside>
</div>
''')

page(
    'newsletter.html',
    'Newsletter',
    'Separates Newsletter-Formular des COEXISTENCE WALK mit Double-Opt-In.',
    newsletter_body,
    canonical_path='newsletter',
    include_sitemap=True,
    extra_head='<meta name="referrer" content="no-referrer">',
    extra_scripts=[MEDIA+'newsletter.js'],
    clean_dir='newsletter'
)

# ==============================================================================
# Geschützter Administrationsbereich (/admin-teilnehmer-2027)
# Nicht öffentlich indexiert (noindex, nofollow, nicht in Sitemap, Disallow in robots.txt).
# ==============================================================================
day_filter_opts=''.join(
    f'<option value="{h(d["date"])}">{h(d.get("weekday",""))} {h(d.get("dateLabel",d["date"]))}</option>'
    for d in program
)

admin_body=ph('Teilnehmerverwaltung 2027','Geschützter Administrationsbereich',f'Verwaltung, Filterung, Statuspflege, Check-in und CSV-Export · {DATE}')+sec(f'''
<div id="cw2027-admin-app">
  <div id="admin-banner" class="reg-banner" role="status" aria-live="polite" hidden></div>

  <section id="admin-login-section" class="admin-login-card" aria-labelledby="admin-login-heading">
    <p class="eyebrow">Authentifizierung</p>
    <h2 id="admin-login-heading">Admin-Anmeldung</h2>
    <p class="mini">Geschützter Zugang für das Organisationsteam des COEXISTENCE WALK 2027.</p>
    <form id="admin-login-form" novalidate>
      <div class="reg-field" style="margin-bottom:1rem">
        <label class="reg-label" for="admin-password">Administrations-Passwort</label>
        <input class="reg-input" type="password" id="admin-password" autocomplete="current-password" required>
      </div>
      <p class="reg-field-error" id="admin-login-error" role="alert"></p>
      <button type="submit" class="btn" style="width:100%;margin-top:.5rem">Anmelden</button>
    </form>
  </section>

  <section id="admin-dashboard-section" hidden aria-label="Verwaltungsbereich">
    <div class="reg-filter-bar" role="toolbar" aria-label="Bereich wählen" style="margin-top:0">
      <button type="button" class="reg-filter-pill" id="tab-btn-registrations" aria-pressed="true">Anmeldung 2027</button>
      <button type="button" class="reg-filter-pill" id="tab-btn-newsletter" aria-pressed="false">Newsletter-Verteiler</button>
      <button type="button" class="btn danger-outline" id="btn-admin-logout" style="margin-left:auto;min-height:36px;padding:.35rem .85rem;font-size:.78rem">Abmelden</button>
    </div>

    <div id="admin-pane-registrations">
    <div id="admin-kpi-grid" class="admin-kpi-grid"></div>

    <div class="admin-toolbar">
      <div class="admin-filters">
        <div class="reg-field">
          <label class="reg-label" for="flt-q">Suche</label>
          <input class="reg-input" type="search" id="flt-q" placeholder="CW2027-..., Name, E-Mail">
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-status">Teilnehmerstatus</label>
          <select class="reg-select" id="flt-status">
            <option value="">Alle Status</option>
            <option value="eingegangen">Eingegangen</option>
            <option value="bestaetigt">Bestätigt</option>
            <option value="warteliste">Warteliste</option>
            <option value="storniert">Storniert</option>
          </select>
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-verification">E-Mail-Verifizierung</label>
          <select class="reg-select" id="flt-verification">
            <option value="">Alle</option>
            <option value="verified">Verifiziert</option>
            <option value="pending">Ausstehend</option>
          </select>
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-checkin">Check-in-Status</label>
          <select class="reg-select" id="flt-checkin">
            <option value="">Alle</option>
            <option value="ausstehend">Ausstehend</option>
            <option value="eingecheckt">Eingecheckt</option>
            <option value="nicht_erschienen">Nicht erschienen</option>
          </select>
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-day">Veranstaltungstag</label>
          <select class="reg-select" id="flt-day">
            <option value="">Alle Tage</option>
            {day_filter_opts}
          </select>
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-dog">Hund mitgebracht</label>
          <select class="reg-select" id="flt-dog">
            <option value="">Alle</option>
            <option value="yes">Ja</option>
            <option value="no">Nein</option>
          </select>
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-media">Foto-/Videoeinw.</label>
          <select class="reg-select" id="flt-media">
            <option value="">Alle</option>
            <option value="1">Erteilt</option>
            <option value="0">Nicht erteilt</option>
          </select>
        </div>
        <div class="reg-field">
          <label class="reg-label" for="flt-newsletter">Newsletter-Einw.</label>
          <select class="reg-select" id="flt-newsletter">
            <option value="">Alle</option>
            <option value="1">Erteilt</option>
            <option value="0">Nicht erteilt</option>
          </select>
        </div>
      </div>

      <div class="admin-actions-bar">
        <span id="admin-result-count" class="mini" aria-live="polite">0 Datensätze</span>
        <div style="display:flex;flex-wrap:wrap;gap:.5rem">
          <button type="button" class="btn outline" id="btn-reset-filters">Filter zurücksetzen</button>
          <button type="button" class="btn outline" id="btn-refresh">Aktualisieren</button>
          <button type="button" class="btn outline" id="btn-open-capacity">Kapazitäten</button>
          <button type="button" class="btn outline" id="btn-bulk-reminders">Erinnerungsmails senden</button>
          <button type="button" class="btn outline" id="btn-cleanup-expired">Unverifizierte bereinigen</button>
          <button type="button" class="btn" id="btn-export-csv">CSV-Export</button>
        </div>
      </div>
    </div>

    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Anmeldenr. &amp; Datum</th>
            <th>Teilnehmende Person</th>
            <th>Teilnehmerstatus</th>
            <th>E-Mail-Status</th>
            <th>Programm &amp; Hund</th>
            <th>Mail-Versand</th>
            <th>Check-in</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody id="admin-table-body"></tbody>
      </table>
    </div>
    </div>

    <div id="admin-pane-newsletter" hidden>
      <div class="admin-toolbar">
        <div class="admin-filters">
          <div class="reg-field">
            <label class="reg-label" for="flt-nl-q">Suche</label>
            <input class="reg-input" type="search" id="flt-nl-q" placeholder="E-Mail oder Vorname">
          </div>
          <div class="reg-field">
            <label class="reg-label" for="flt-nl-status">Status</label>
            <select class="reg-select" id="flt-nl-status">
              <option value="">Alle</option>
              <option value="subscribed">Bestätigt (Double-Opt-In)</option>
              <option value="pending">Ausstehend</option>
            </select>
          </div>
        </div>
        <div class="admin-actions-bar">
          <span id="admin-nl-summary" class="mini" aria-live="polite">Newsletter-Verteiler</span>
          <div style="display:flex;flex-wrap:wrap;gap:.5rem">
            <button type="button" class="btn outline" id="btn-nl-refresh">Aktualisieren</button>
            <button type="button" class="btn" id="btn-nl-export">Newsletter CSV-Export</button>
          </div>
        </div>
      </div>
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>E-Mail-Adresse</th>
              <th>Vorname</th>
              <th>Status</th>
              <th>Angemeldet am</th>
              <th>Verifiziert am</th>
              <th>Aktionen</th>
            </tr>
          </thead>
          <tbody id="admin-nl-table-body"></tbody>
        </table>
      </div>
    </div>
  </section>

  <dialog id="admin-detail-dialog" class="admin-dialog" aria-labelledby="dlg-title">
    <div class="admin-dialog-head">
      <h2 id="dlg-title">Teilnehmerdetails</h2>
      <button type="button" class="btn outline" id="btn-dlg-close" style="min-height:36px;padding:.3rem .8rem;color:#fff;border-color:#ffffff80">Schließen</button>
    </div>
    <div class="admin-dialog-body">
      <dl id="dlg-detail-list" class="admin-detail-grid"></dl>
      <div style="margin-bottom:1.25rem">
        <strong style="font-size:.82rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)">Gebuchte Veranstaltungstage &amp; Programmpunkte</strong>
        <ul id="dlg-program-list" style="font-size:.9rem;margin:.4rem 0 0"></ul>
      </div>

      <hr style="border:0;border-top:1px solid var(--line);margin:1.25rem 0">

      <form id="dlg-edit-form">
        <div class="reg-grid">
          <div class="reg-field">
            <label class="reg-label" for="dlg-participant-status">Teilnehmerstatus</label>
            <select class="reg-select" id="dlg-participant-status">
              <option value="eingegangen">Eingegangen</option>
              <option value="bestaetigt">Bestätigt</option>
              <option value="warteliste">Warteliste</option>
              <option value="storniert">Storniert</option>
            </select>
          </div>
          <div class="reg-field">
            <label class="reg-label" for="dlg-checkin-status">Check-in-Status</label>
            <select class="reg-select" id="dlg-checkin-status">
              <option value="ausstehend">Ausstehend</option>
              <option value="eingecheckt">Eingecheckt</option>
              <option value="nicht_erschienen">Nicht erschienen</option>
            </select>
          </div>
          <div class="reg-field reg-span-2">
            <label class="reg-label" for="dlg-internal-notes">Interne Bemerkungen (nur für Administration sichtbar)</label>
            <textarea class="reg-textarea" id="dlg-internal-notes" maxlength="4000"></textarea>
          </div>
          <div class="reg-field reg-span-2">
            <div class="reg-check-row">
              <input type="checkbox" id="dlg-notify-participant">
              <label for="dlg-notify-participant">Teilnehmende Person bei Statusänderung automatisch per E-Mail benachrichtigen</label>
            </div>
          </div>
        </div>

        <div class="actions" style="margin-top:1rem">
          <button type="submit" class="btn">Status &amp; Bemerkungen speichern</button>
          <button type="button" class="btn outline" id="btn-dlg-resend-verify">Verifizierungsmail senden</button>
          <button type="button" class="btn outline" id="btn-dlg-send-confirm">Bestätigungsmail senden</button>
          <button type="button" class="btn outline" id="btn-dlg-send-reminder">Erinnerungsmail senden</button>
          <button type="button" class="btn danger" id="btn-dlg-delete-gdpr">DSGVO-Löschung</button>
        </div>
        <p id="dlg-feedback" class="mini" role="status" aria-live="polite" style="margin-top:.75rem"></p>
      </form>

      <details style="margin-top:1rem">
        <summary class="mini" style="cursor:pointer;font-weight:700">Revisionsprotokoll anzeigen</summary>
        <ul id="dlg-audit-list" class="mini" style="margin-top:.5rem"></ul>
      </details>
    </div>
  </dialog>

  <dialog id="admin-capacity-dialog" class="admin-dialog" aria-labelledby="cap-dlg-title">
    <div class="admin-dialog-head">
      <h2 id="cap-dlg-title">Kapazitätsgrenzen &amp; Warteliste</h2>
      <button type="button" class="btn outline" id="btn-cap-close" style="min-height:36px;padding:.3rem .8rem;color:#fff;border-color:#ffffff80">Schließen</button>
    </div>
    <div class="admin-dialog-body">
      <p class="mini">Bei Erhöhung von Kapazitätsgrenzen rücken verifizierte Anmeldungen auf der Warteliste automatisch in chronologischer Reihenfolge nach.</p>
      <form id="cap-form">
        <div class="reg-grid" style="margin-bottom:1rem">
          <div class="reg-field">
            <label class="reg-label" for="cap-event-total">Maximale Teilnehmerzahl gesamt</label>
            <input class="reg-input" type="number" id="cap-event-total" min="0" max="10000" required>
          </div>
          <div class="reg-field">
            <label class="reg-label" for="cap-dogs-total">Maximale Anzahl Hunde gesamt</label>
            <input class="reg-input" type="number" id="cap-dogs-total" min="0" max="10000" required>
          </div>
        </div>
        <h3 style="font-size:1.3rem;margin-bottom:.75rem">Tageskapazitäten</h3>
        <div id="cap-days-fields" class="reg-grid"></div>
        <div class="actions" style="margin-top:1.25rem">
          <button type="submit" class="btn">Kapazitäten speichern</button>
        </div>
        <p id="cap-feedback" class="mini" role="status" aria-live="polite"></p>
      </form>
    </div>
  </dialog>
</div>
''')

page(
    'admin-teilnehmer-2027.html',
    'Teilnehmerverwaltung 2027',
    'Geschützter Administrationsbereich für den COEXISTENCE WALK 2027.',
    admin_body,
    canonical_path='admin-teilnehmer-2027',
    include_sitemap=False,
    extra_head='<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">',
    extra_scripts=[MEDIA+'admin-registrations.js'],
    clean_dir='admin-teilnehmer-2027'
)

# Preserve former partner URL without duplicating public content or sitemap entries.
write('partner-2027.html','<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://www.coexistence-walk.de/#partner-new"><meta http-equiv="refresh" content="0;url=index.html#partner-new"><title>Unterstützer &amp; Partner | COEXISTENCE WALK</title></head><body><p><a href="index.html#partner-new">Unterstützer &amp; Partner</a></p></body></html>')

d=E['donations']
if d.get('status')=='published' and d.get('iban'):
    donation_details=f'''<div class="donation-card"><h3>Spendenkonto</h3><dl class="donation-details"><dt>Kontoinhaber / Spendenempfänger</dt><dd>{h(d['recipient'])}</dd><dt>IBAN</dt><dd><span id="donation-iban" class="donation-iban">{h(d['iban'])}</span></dd><dt>Verwendungszweck</dt><dd>{h(d['purpose'])}</dd></dl><button type="button" class="btn" data-copy-iban hidden>IBAN kopieren</button><p class="copy-feedback" role="status" aria-live="polite"></p></div>'''
else:
    donation_details=status('Die Bankverbindung folgt nach Freigabe.')
page('spenden.html','Das Projekt unterstützen','Informationen zur Unterstützung des ehrenamtlichen Projekts.',ph('Das Projekt unterstützen','Ehrenamt & Engagement','Gemeinsam ermöglichen wir Bildungsarbeit und Dialog.')+sec(f'<div class="prose"><h2>Deine Unterstützung zählt.</h2><p>Der COEXISTENCE WALK wird ehrenamtlich getragen. Mit deiner Spende unterstützt du die Bildungs- und Dialogarbeit des Projekts. Bitte gib bei deiner Überweisung den Verwendungszweck an.</p>{donation_details}<p>Bei Fragen zur Unterstützung erreichst du uns per E-Mail.</p>{btn("mailto:"+E["contact"],"Kontakt aufnehmen","outline")}</div>'))

page('kontakt.html','Kontakt','Kontakt zum Projekt und zur Ausstellungsleitung.',ph('Kontakt','Wir freuen uns auf den Austausch','Fragen, Ideen und Mitwirkung – wir sind für dich erreichbar.')+sec(f'<div class="grid"><article class="card"><h2>Organisationsteam</h2><p>Allgemeine Fragen zum COEXISTENCE WALK und zu den Wolfstagen.</p><p><a href="mailto:{h(E["contact"])}">{h(E["contact"])}</a></p><div class="actions">{btn("mailto:"+E["contact"],"E-Mail schreiben")}{btn("/anmeldung-2027","Zur Anmeldung 2027","outline")}</div></article><article class="card"><h2>Kunstausstellung</h2><p>{h(X["lead"])} · Ausstellungsleitung</p><p>{h(X["phone"])}<br>{h(X["email"])}</p><div class="actions">{contact_buttons}</div></article></div>'))

# Existing blog: preserve all original JSON; sanitize markdown at build time, no CDN.
md=mistune.create_markdown(escape=False)
allowed=['p','br','strong','em','b','i','ul','ol','li','h1','h2','h3','h4','h5','h6','blockquote','a','img','hr','code','pre','table','thead','tbody','tr','th','td','figure','figcaption']
def cleanmd(s):
    s=re.sub(r"(?m)^[ \t]*(?:\\?\*){5,}[ \t]*$", "\n\n---\n\n", s)
    s=bleach.clean(md(s),tags=allowed,attributes={'a':['href','title'],'img':['src','alt','title','width','height']},protocols=['https','http','mailto'],strip=True)
    s=s.replace('wolfsmütter.jpg','wolfsm%C3%BCtter.jpg').replace('href="index.html#kontakt"','href="kontakt.html"').replace('href="www.naturschutz-initiative.de"','href="https://naturschutz-initiative.de/"')
    from bs4 import BeautifulSoup
    soup=BeautifulSoup(s,'html.parser')
    for img in soup.find_all('img'):
        src=img.get('src',''); from urllib.parse import unquote
        p=localmedia(unquote(src))
        if p:img['src']=p;img['loading']='lazy';img['alt']=img.get('alt','')
        elif src.startswith(('http://','https://')):
            a=soup.new_tag('a',href=src);a.string=img.get('alt') or 'Externes Bild ansehen';img.replace_with(a)
        else:img.replace_with(img.get('alt',''))
    for tag in soup.select('h1,h2'):tag.name='h3'
    return str(soup)

posts=load('blog-data.json')['items']; cards=[]
for p in sorted(posts,key=lambda p:p['date'],reverse=True):
    if p.get('status','published')!='published':continue
    slug='blog-'+hashlib.sha256((p['date']+'\0'+p['title']).encode()).hexdigest()[:12]+'.html'; d=datetime.fromisoformat(p['date'].replace('Z','+00:00')).strftime('%d.%m.%Y'); cat=p.get('category') or ('COEXISTENCE WALK 2027' if '2027' in p['title'] else 'Rückblick 2026'); thumb=localmedia(p.get('thumbnail')); pic=f'<img src="{thumb}" alt="" loading="lazy" width="640" height="400">' if thumb else ''; text=cleanmd(p['body']);
    cards.append(f'<article class="card" data-filter-item data-category="{h(cat)}">{pic}<p class="eyebrow">{d} · {h(cat)}</p><h2>{h(p["title"])}</h2>{btn(slug,"Beitrag lesen","outline")}</article>')
    page(slug,p['title'],'Aktuelles aus dem Projekt COEXISTENCE WALK.',ph(p['title'],d,cat)+sec(f'<article class="prose">{pic}{text}<div class="actions"><button class="btn outline" type="button" data-share>Beitrag teilen</button>{btn("blog.html","Zur Übersicht","outline")}</div><p class="share-note" aria-live="polite"></p></article>'))
page('blog.html','Aktuelles und Blog','Alle bisherigen Beiträge und Neuigkeiten des Projekts.',ph('Aktuelles & Blog','Unterwegs für die Koexistenz','Neuigkeiten, Begegnungen und Rückblicke aus dem Projekt.')+sec('<div class="tools"><label>Beiträge suchen<input type="search" data-search placeholder="Suchbegriff"></label><label>Kategorie<select data-category><option value="">Alle Kategorien</option>'+''.join(f'<option>{h(c)}</option>' for c in sorted({p.get('category') or ('COEXISTENCE WALK 2027' if '2027' in p['title'] else 'Rückblick 2026') for p in posts if p.get('status','published')=='published'}))+'</select></label></div><p data-results aria-live="polite"></p><div class="grid article-list">'+''.join(cards)+'</div>'))

# Editorial information pages, with approved/source-backed content only.
info=load('data/information-2027.json')
allowed_internal_urls=('programm-2027.html','unterkunft-2027.html','teilnahme-2027.html','/anmeldung-2027','anmeldung-2027.html','kunstausstellung-2027.html','kontakt.html','spenden.html','faq-2027.html','coexistence-walk-2026.html')
for key,filename,title,eyebrow,description in [
    ('faq','faq-2027.html','Häufige Fragen','Wolfstage 2027','Informationen zur Planung und Teilnahme.'),
    ('wissen','wissen-2027.html','Wissenswelt Wolf','Wissen & Verständnis','Ein sachlicher Einstieg und weiterführende Fachinformationen.'),
    ('eifel','eifel-2027.html','Die Eifel entdecken','Natur & Region','Informationen für einen naturverträglichen Besuch in der Eifel.')]:
    items=[]
    for item in info[key]:
        link=''
        url=item.get('url','')
        if url.startswith('https://') or url in allowed_internal_urls:
            link=btn(url,item.get('linkLabel') or 'Weitere Informationen','outline')
        items.append(f'<article class="card"><h2>{h(item["title"])}</h2><p>{h(item["text"])}</p>{link}</article>')
    note='<p class="status">Stand: '+h(info['updated'])+' · Weitere Details folgen laufend mit der Veranstaltungsplanung.</p>' if key=='faq' else '<p class="mini">Redaktioneller Einstieg · weiterführende Informationen bei den verlinkten Fachstellen. Stand: '+h(info['updated'])+'</p>'
    page(filename,title,description,ph(title,eyebrow,description)+sec(note+'<div class="grid info-grid">'+''.join(items)+'</div>'))

# Confirmed speaker profiles are deliberately not populated with archive participants.
speakers=[p for p in load('data/referenten-2027.json')['items'] if p.get('status')=='published' and p.get('year')==YEAR]
if speakers:
    speaker_cards=[]
    for person in speakers:
        portrait=localmedia(person.get('image')); pic=f'<img src="{portrait}" alt="" loading="lazy" width="640" height="400">' if portrait else ''
        speaker_cards.append(f'<article class="card">{pic}<h2>{h(person["name"])}</h2><p class="eyebrow">{h(person.get("field",""))}</p><p>{h(person.get("bio",""))}</p><p>{h(person.get("topic",""))}</p></article>')
    speaker_html='<div class="grid article-list">'+''.join(speaker_cards)+'</div>'
else:
    speaker_html='<div class="prose"><p class="status">Mitwirkende werden nach Bestätigung vorgestellt.</p><p>Die Referenten von 2026 findest du im historischen Rückblick. Die Teilnahme an 2027 wird daraus nicht abgeleitet.</p>'+btn('coexistence-walk-2026.html','Zum Rückblick 2026','outline')+'</div>'
page('referenten-2027.html','Referenten & Mitwirkende','Bestätigte Mitwirkende der Wolfstage 2027.',ph('Referenten & Mitwirkende','Wolfstage in der Eifel','Fachliche Beiträge und Begegnungen.')+sec(speaker_html))

for fn,title in [('impressum.html','Impressum'),('datenschutz.html','Datenschutzerklärung'),('teilnahmebedingungen.html','Haftungsausschluss & Teilnahmebedingungen')]:
    legal=(ROOT/'data/legal'/fn).read_text()
    page(fn,title,'Rechtliche Informationen zum Projekt.',ph(title,'Rechtliches','COEXISTENCE WALK')+sec(f'<div class="prose">{legal}</div>'))

PAGES.append(BASE+'coexistence-walk-2026.html')
write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>{h(p)}</loc></url>' for p in PAGES)+'</urlset>\n')
write('robots.txt','User-agent: *\nDisallow: /admin/\nDisallow: /admin-teilnehmer-2027\nDisallow: /admin-teilnehmer-2027/\nDisallow: /admin-teilnehmer-2027.html\nDisallow: /index_2026_backup.html\nSitemap: '+BASE+'sitemap.xml\n')
print(f'Generated {len(PAGES)-1} pages; {len(cards)} blog posts.')
