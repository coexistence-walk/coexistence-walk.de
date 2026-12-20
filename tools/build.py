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
def navlink(path,label,current):return f'<a href="{path}"'+(' aria-current="page"' if current==path else '')+f'>{label}</a>'
def header(current):
    # The seven-link navigation and original logo arrangement from the 2026 event page.
    links=[('projekt.html','Initiative'),('unterkunft-2027.html','Unterkunft'),('programm-2027.html','Programm'),('kunstausstellung-2027.html','Kunstausstellung'),('wissen-2027.html','Wissenswelt Wolf'),('teilnahme-2027.html','Mitmachen'),('blog.html','Blog')]
    items=''.join(f'<li>{navlink(path,label,current)}</li>' for path,label in links)
    donation='<a class="nav-cta" href="spenden.html"'+(' aria-current="page"' if current=='spenden.html' else '')+'>Spenden</a>'
    return f'''<a class="skip" href="#main">Zum Inhalt springen</a><div id="progressBar" aria-hidden="true"></div><header id="navbar" class="header heritage-header{' home-header' if current=='index.html' else ' scrolled'}"><div class="container heritage-container"><div class="nav-inner header-inner"><a class="nav-logo brand" href="index.html" title="Zur Startseite" aria-label="COEXISTENCE WALK – Startseite"><img src="{MEDIA}logo.webp" width="48" height="48" alt="Coexistence Walk Logo"></a><nav class="nav" id="main-nav" aria-label="Hauptnavigation"><ul class="nav-links">{items}<li>{donation}</li></ul></nav><button type="button" class="hamburger menu" id="hambBtn" aria-label="Menü" aria-expanded="false" aria-controls="main-nav"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="3" x2="21" y1="6" y2="6"/><line x1="3" x2="21" y1="12" y2="12"/><line x1="3" x2="21" y1="18" y2="18"/></svg></button></div></div></header>'''

def cookie_banner():
    return '''<dialog id="cookie-banner" aria-labelledby="cb-title" aria-describedby="cb-description"><div class="cb-inner"><div class="cb-header"><svg class="cb-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg><h2 class="cb-title" id="cb-title">Privatsphäre &amp; Cookies</h2></div><p class="cb-text" id="cb-description">Wir speichern deine Cookie-Auswahl lokal. Externe Inhalte von YouTube und Google Maps (im Rückblick 2026) werden erst nach deiner Einwilligung geladen. Dabei können Daten an den jeweiligen Anbieter übertragen werden. Auf den neuen Seiten sind keine Analyse- oder Werbedienste eingebunden.</p><div class="cb-options"><div class="cb-option"><span class="cb-toggle cb-required" aria-hidden="true"></span><span class="cb-option-info"><strong>Notwendig</strong><span>Immer aktiv – erforderliche Funktionen (kein Tracking)</span></span></div><label class="cb-option" for="cb-marketing"><input type="checkbox" id="cb-marketing" class="cb-toggle"><span class="cb-option-info"><strong>Externe Medien</strong><span>YouTube &amp; Google Maps – Datenübertragung an Google möglich</span></span></label></div><div class="cb-actions"><button type="button" class="cb-btn" id="cb-reject-btn" autofocus>Alle ablehnen</button><button type="button" class="cb-btn cb-btn--outline" id="cb-save-btn">Auswahl speichern</button><button type="button" class="cb-btn" id="cb-accept-btn">Alle akzeptieren</button></div><div class="cb-footer-links"><a href="datenschutz.html" target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a><a href="impressum.html" target="_blank" rel="noopener noreferrer">Impressum</a></div></div></dialog>'''
def footer():
    # Original 2026 footer layout, retaining the brand, hashtags, social link and three columns.
    nav=[('projekt.html','Über die Initiative'),('unterkunft-2027.html','Unterkunft & Anreise'),('programm-2027.html','Programm'),('kunstausstellung-2027.html','Kunstausstellung'),('teilnahme-2027.html','Mitmachen'),('blog.html','Blog'),('wissen-2027.html','Wissenswelt Wolf'),('eifel-2027.html','Die Eifel entdecken'),('faq-2027.html','Häufige Fragen'),('coexistence-walk-2026.html','Rückblick 2026')]
    support=[('spenden.html','Spenden'),('teilnahme-2027.html','Anmeldung'),('index.html#partner-new','Unterstützer & Partner'),('kontakt.html','Kontakt'),('mailto:'+E['contact'],E['contact']),('index.html','www.coexistence-walk.de')]
    def links(entries):return ''.join(f'<li><a href="{h(path)}">{h(label)}</a></li>' for path,label in entries)
    d=E['donations']
    donation=f'{h(d["recipient"])}'
    if d.get('status')=='published' and d.get('iban'):
        donation+=f'<br>IBAN: <span class="donation-iban">{h(d["iban"])}</span>'
    else:
        donation+='<br><a href="spenden.html">Bankverbindung nach Freigabe</a>'
    donation+=f'<br>Stichwort: <em>{h(d["purpose"])}</em>'
    return f'''<footer class="footer heritage-footer"><div class="container heritage-container"><div class="footer-top"><div class="footer-brand"><a href="index.html" class="nav-logo" aria-label="COEXISTENCE WALK – Startseite"><img src="{MEDIA}logo.webp" width="152" height="152" alt="Coexistence Walk Logo" loading="lazy"></a><p>{h(E['subtitle'])}. Ein unabhängiges, ehrenamtliches Non-Profit-Bildungs- und Dialogprojekt im Nationalpark Eifel und Umgebung, {DATE}.</p><div class="footer-hashtags"><span class="hashtag">#CoexistenceWalk</span><span class="hashtag">#Wolf</span><span class="hashtag">#NationalparkEifel</span></div><div class="footer-social"><a class="hashtag" href="https://www.facebook.com/coexistencewalk/" target="_blank" rel="noopener noreferrer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z"/></svg>@coexistencewalk</a></div></div><div class="footer-links"><h2>Navigation</h2><ul>{links(nav)}</ul></div><div class="footer-links"><h2>Unterstützen</h2><ul>{links(support)}</ul><div class="footer-donation"><h2>Spendenkonto</h2><p>{donation}</p></div></div></div><div class="footer-bottom"><span>© {YEAR} COEXISTENCE WALK – Interessengemeinschaft</span><div class="footer-legal"><a href="impressum.html">Impressum</a><a href="datenschutz.html">Datenschutzerklärung</a><a href="teilnahmebedingungen.html">Teilnahmebedingungen (2026)</a><button type="button" class="cookie-settings" id="footer-cookie-settings" data-cookie-settings>Cookie-Einstellungen</button></div></div></div></footer>'''

def image_dialog():
    return '<dialog id="image-dialog" aria-labelledby="image-dialog-title"><div class="image-dialog-panel"><h2 id="image-dialog-title" class="image-dialog-sr">Bild in Großansicht</h2><button class="image-dialog-close" type="button" aria-label="Bildansicht schließen" autofocus><span aria-hidden="true">×</span></button><img class="image-dialog-picture" alt=""><p class="image-dialog-caption"></p><p class="image-dialog-error" role="status" hidden>Das Bild konnte nicht geladen werden.</p></div></dialog>'
def typography(body):
    """Keep the city intact; discretionary German compound breaks only in headings."""
    from bs4 import BeautifulSoup, NavigableString
    soup=BeautifulSoup(body,'html.parser')
    compounds={
        'Naturschutzinitiative':'Naturschutz\u00adinitiative', 'Datenschutzerklärung':'Datenschutz\u00aderklärung',
        'Teilnahmebedingungen':'Teilnahme\u00adbedingungen', 'Übernachtungsbuchung':'Übernachtungs\u00adbuchung',
        'Ausstellungskatalog':'Ausstellungs\u00adkatalog', 'Ausstellungsleitung':'Ausstellungs\u00adleitung',
        'Fachveranstaltungen':'Fach\u00adveranstaltungen', 'Eigenverantwortung':'Eigen\u00adverantwortung',
        'Haftungsausschluss':'Haftungs\u00adausschluss', 'Haftungsausschuss':'Haftungs\u00adausschuss',
        'Mitwirkungspflicht':'Mitwirkungs\u00adpflicht', 'Praxisimpressionen':'Praxis\u00adimpressionen',
        'Organisationsteam':'Organisations\u00adteam', 'Projektionsfläche':'Projektions\u00adfläche',
        'Rahmenbedingungen':'Rahmen\u00adbedingungen', 'Kunstausstellung':'Kunst\u00adausstellung',
        'Programmplanung':'Programm\u00adplanung', 'WolfCoexistenceWalk':'Wolf\u00adCoexistence\u00adWalk',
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

def page(path,title,desc,body,og='hero.webp',schema=None):
    body=typography(body)
    canonical=BASE+('' if path=='index.html' else path); PAGES.append(canonical)
    title=title+' | COEXISTENCE WALK' if path!='index.html' else title
    schema_tags=f'<script type="application/ld+json">{json.dumps(schema,ensure_ascii=False).replace("<",chr(92)+"u003c")}</script>' if schema else ''
    write(path,f'''<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{h(title)}</title><meta name="description" content="{h(desc)}"><link rel="canonical" href="{canonical}"><meta property="og:type" content="website"><meta property="og:title" content="{h(title)}"><meta property="og:description" content="{h(desc)}"><meta property="og:url" content="{canonical}"><meta property="og:image" content="{BASE+MEDIA+og}"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#171d14"><link rel="icon" href="favicon.ico"><link rel="stylesheet" href="fonts/fonts.css"><link rel="stylesheet" href="{MEDIA}site.css"><noscript><style>@media(max-width:1100px){{.nav{{display:block;position:static;max-height:none}}.header{{position:static}}.header-inner{{display:block}}.menu{{display:none}}}}</style></noscript>{schema_tags}</head><body>{header(path)}<main id="main">{body}</main>{footer()}{cookie_banner()}{image_dialog()}<script src="{MEDIA}site.js" defer></script></body></html>''')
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
reg_status='Weitere Informationen zur Anmeldung und Übernachtungsbuchung folgen in Kürze.'
hero=f'''<section id="hero" class="hero heritage-hero"><picture><source media="(max-width:700px)" srcset="{MEDIA}hero-small.webp"><img class="hero-media" src="{MEDIA}hero.webp" width="1600" height="900" fetchpriority="high" alt=""></picture><div class="heritage-grain" aria-hidden="true"></div><div class="heritage-bottom" aria-hidden="true"></div><div class="container heritage-container"><div class="hero-content"><div class="hero-tag"><span class="hero-dot" aria-hidden="true"></span>{DATE} · {h(E['state'])}</div><img class="hero-logo" src="{MEDIA}logo.webp" width="160" height="160" alt="COEXISTENCE WALK Logo" fetchpriority="high"><h1 class="hero-title"><strong>Gemeinsam Gehen<br>für den Wolf</strong>Coexistence<br>Walk <span class="hero-year">{YEAR}</span></h1><p class="hero-subtitle">{h(E['edition'])}</p><div class="hero-meta"><div><span class="hero-meta-label">Region</span><span class="hero-meta-value">{h(E['region'])} · {h(E['city'])}</span></div><div><span class="hero-meta-label">Format</span><span class="hero-meta-value">Exkursionen + Fachevents + Kunst</span></div><div><span class="hero-meta-label">Träger</span><span class="hero-meta-value">Non-Profit Initiative</span></div></div><div class="actions">{btn('#veranstaltung','Mehr erfahren')}{btn('kunstausstellung-2027.html','Kunstausstellung','outline')}{btn('unterkunft-2027.html','Unterkunft','outline')}</div></div></div><a class="heritage-scroll" href="#veranstaltung" aria-label="Zu den Veranstaltungsinformationen scrollen"><span></span>Scroll</a></section>'''

facts='<div class="facts"><div class="wrap facts-inner">'+''.join(f'<div class="fact"><b>{h(a)}</b><span>{h(b)}</span></div>' for a,b in [(DATE,'Save the Date'),(f'{days} Tage','Natur & Dialog'),(E['region'],'Nord-Eifel'),(E['city'],'Nordrhein-Westfalen')])+'</div></div>'
body=hero+facts+sec(f'''<div class="split" id="veranstaltung"><div><p class="eyebrow">Neue Wege beginnen mit einem Gespräch</p><h2>Gemeinsam unterwegs.<br>Für mehr Verständnis.</h2><p class="lede">Der COEXISTENCE WALK verbindet Naturerfahrung, Wissen und Begegnung. Wir schaffen einen Raum für unterschiedliche Sichtweisen auf das Zusammenleben von Mensch und Wolf – sachlich, offen und respektvoll.</p><p>Auch {YEAR} laden wir Interessierte, Fachleute und Menschen mit unterschiedlichen Erfahrungen zum gemeinsamen Austausch ein.</p>{btn('projekt.html','Das Projekt kennenlernen','outline')}</div>{poster('save-the-date','Save the Date: COEXISTENCE WALK 2027, 11.–18. Juni, Wolfstage in der Eifel')}</div>''')+sec(f'<div class="section-head"><p class="eyebrow">Wolfstage in der Eifel</p><h2>Drei Perspektiven.<br>Ein gemeinsamer Weg.</h2><p class="lede">Veranstaltungsformate der Wolfstage in der Eifel.</p></div><div class="grid three format-grid">{format_cards}</div><div class="actions">{btn("programm-2027.html","Zum Programm")}</div>','alt')+sec(f'''<div class="split"><div><p class="eyebrow">Save the Date</p><h2>Die Eifel ruft.</h2><p class="lede">{DATE} · Nationalpark Eifel und Umgebung</p><p id="countdown-status">Noch bis zum ersten Veranstaltungstag:</p><div class="countdown" data-countdown data-start="{cdstart}" data-end="{cdend}" aria-hidden="true">{''.join(f'<div><b>–</b><small>{u}</small></div>' for u in ['Tage','Stunden','Minuten','Sekunden'])}</div><p class="mini">Countdown bis zum Tagesbeginn (Europe/Berlin), keine bestätigte Startuhrzeit.</p>{btn('unterkunft-2027.html','Unterkunft ansehen','gold')}</div><div><div class="video"><video controls playsinline preload="none" poster="{MEDIA}hero.webp" width="1280" height="720"><source src="{MEDIA}intro.mp4" type="video/mp4"></video></div></div></div>''','dark')+sec(f'''<div class="split"><div><p class="eyebrow">Kunst als Raum für Dialog</p><h2>{h(X['title'])}</h2><p class="lede">{h(X['subtitle'])}</p><p>Ob Profi oder Hobbykünstler: Dein persönlicher Blick zählt. Die kuratierte Ausstellung lädt zur kreativen Mitgestaltung ein.</p><div class="actions">{btn('kunstausstellung-2027.html','Ausschreibung entdecken')}</div></div>{poster('kunstausstellung','Kunstausstellungsplakat Projektionsfläche Wolf')}</div>''','art')+sec(f'''<div class="split"><figure>{photo('archive.webp','Gruppenfoto des COEXISTENCE WALK 2026')}<figcaption>Rückblick 2026 · aus dem Projektarchiv</figcaption></figure><div><p class="eyebrow">Unsere Geschichte</p><h2>Was uns verbindet.</h2><p class="lede">Die Begegnungen und Erfahrungen der Veranstaltung 2026 bilden einen wichtigen Teil unserer Projektgeschichte.</p>{btn('coexistence-walk-2026.html','Rückblick auf den COEXISTENCE WALK 2026')}{'<div class="actions">'+btn('blog.html','Aktuelles und Blog','outline')+'</div>'}</div></div>''')+sec(f'<div class="section-head"><p class="eyebrow">Dabei sein</p><h2>Wir freuen uns auf Begegnungen.</h2>{status(reg_status)}<div class="actions">{btn("teilnahme-2027.html","Teilnahmeinformationen")}{btn("kontakt.html","Kontakt","outline")}</div></div>','alt')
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
body+=sec('<div class="section-head"><p class="eyebrow">Gut vorbereitet</p><h2>Entdecken und informieren.</h2></div><div class="grid article-list">'+''.join(f'<article class="card"><h3>{h(t)}</h3><p>{h(d)}</p>{btn(url,"Mehr erfahren","outline")}</article>' for t,d,url in [('Wissenswelt Wolf','Fachinformationen und verlässliche Anlaufstellen.','wissen-2027.html'),('Die Eifel entdecken','Natur, Region und Besucherinformationen.','eifel-2027.html'),('Häufige Fragen','Was bereits feststeht und was noch in Planung ist.','faq-2027.html')])+'</div>','alt')
body+=partner_section()
schema={'@context':'https://schema.org','@type':'Event','name':f'{E["name"]} {YEAR} – {E["edition"]}','startDate':E['start'],'endDate':E['end'],'eventAttendanceMode':'https://schema.org/OfflineEventAttendanceMode','location':{'@type':'Place','name':E['city'],'address':{'@type':'PostalAddress','addressLocality':E['city'],'postalCode':E['postalCode'],'addressRegion':E['state'],'addressCountry':'DE'}},'organizer':{'@type':'Organization','name':E['name'],'url':BASE},'url':BASE,'image':[BASE+MEDIA+'save-the-date-original.webp'],'description':'Bildungs- und Dialogprojekt mit angekündigten Exkursionen, Fachveranstaltungen, Dialogformaten und Kunstausstellung.'}
page('index.html',f'{E["name"]} {YEAR} – Wolfstage in der Eifel','11.–18. Juni 2027: Gemeinsam Gehen für den Wolf. Natur, Dialog und Kunst in Schleiden-Gemünd.',body,'save-the-date-original.webp',schema)
page('projekt.html','Über das Projekt','Ziele und Geschichte der ehrenamtlichen Initiative.',ph('Gemeinsam Gehen für den Wolf','Die Initiative','Dialog statt Konfrontation. Verständnis statt Polarisierung.')+sec(f'<div class="split"><div><h2>Neue Wege auf alten Pfaden.</h2><p>Unser Anliegen ist es, unterschiedliche Sichtweisen zusammenzuführen und über Ansätze für ein langfristiges, naturnahes Miteinander von Mensch und Wolf zu sprechen.</p><p>Wissenschaftliche Erkenntnisse, praktische Erfahrungen und verschiedene Perspektiven kommen zusammen. Wir wollen bestehende Konzepte reflektieren, über Wolfsmanagement sprechen und einen konstruktiven Austausch über Wildtiere in unserer Kulturlandschaft ermöglichen.</p><p>Das unabhängige, ehrenamtliche Non-Profit-Projekt verbindet Unterwegssein in der Natur mit Wissen und Begegnung. Es lebt von Neugierigen, Fachleuten, Interessierten und auch kritischen Stimmen.</p>{btn("coexistence-walk-2026.html","Unsere Geschichte: Rückblick 2026")}</div><figure>{photo("walk.webp","Wandergruppe im Wald aus dem Archiv 2026")}<figcaption>Projektarchiv 2026</figcaption></figure></div>')+sec('<div class="section-head"><p class="eyebrow">Unser Selbstverständnis</p><h2>Was uns antreibt.</h2></div><div class="grid article-list"><article class="card"><h3>Mission</h3><p>Begegnungen ermöglichen, Wissen zugänglich machen und den respektvollen Austausch über das Zusammenleben von Mensch und Wolf fördern.</p></article><article class="card"><h3>Vision</h3><p>Ein langfristiges Miteinander, das ökologische Zusammenhänge und praktische Herausforderungen berücksichtigt.</p></article><article class="card"><h3>Grundsätze</h3><p>Offenheit, sachlicher Dialog, wissenschaftliche Erkenntnisse und praktische Erfahrungen.</p></article></div>','alt')+sec(f'<div class="section-head"><p class="eyebrow">Projektgeschichte</p><h2>Von Brandenburg in die Eifel.</h2></div><div class="grid article-list"><article class="card"><p class="eyebrow">2026</p><h3>Der gemeinsame Weg</h3><p>Der COEXISTENCE WALK führte 2026 durch Brandenburg.</p>{btn("coexistence-walk-2026.html","Rückblick","outline")}</article><article class="card"><p class="eyebrow">2027</p><h3>Wolfstage in der Eifel</h3><p>{DATE} · Exkursionen, Fachveranstaltungen, Dialog und Kunst sind angekündigt.</p>{btn("programm-2027.html","Programmstatus","outline")}</article></div>')+sec(f'<div class="section-head"><p class="eyebrow">Ansprechpartner</p><h2>Das Projektteam erreichen.</h2></div><div class="grid article-list"><article class="card"><h3>Organisationsteam</h3><p>Allgemeine Projektfragen und Teilnahmeinformationen.</p>{btn("mailto:"+E["contact"],"E-Mail schreiben","outline")}</article><article class="card"><h3>{h(X["lead"])}</h3><p>Ausstellungsleitung · Projektionsfläche Wolf</p>{btn("kontakt.html","Kontaktinformationen","outline")}</article></div>','alt'))
# Chronological 2027 programme from data/program.json (no times or durations).
program=[p for p in load('data/program.json')['items'] if p.get('year')==YEAR and p.get('status')=='published' and E['start']<=p.get('date','')<=E['end']]
program.sort(key=lambda p:p.get('date',''))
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
program_html=f'<div class="section-head"><p class="eyebrow">11. bis 18. Juni 2027</p><h2>Tagesprogramm im Überblick</h2><p class="lede">Chronologische Übersicht der acht Veranstaltungstage in der Eifel.</p></div><div class="program-timeline">{"".join(program_cards)}</div>'
art_highlight=f'''<div class="split program-art-highlight" id="projektionsflaeche-wolf"><div><p class="eyebrow">Begleitende Kunstausstellung</p><h2>Projektionsfläche Wolf</h2><p class="lede">Die begleitende Kunstausstellung widmet sich der künstlerischen Auseinandersetzung mit dem Verhältnis zwischen Menschen und Wolf.</p><p><strong>Leitung:</strong> Frank Sonnemann (Kulturmanager)</p><p>Die Kunstausstellung verfügt über ein gesondertes Konzept und einen eigenen Verlaufsplan.</p><div class="actions">{btn("kunstausstellung-2027.html","Zur Ausschreibung")}</div></div>{poster("kunstausstellung","Plakat der begleitenden Kunstausstellung Projektionsfläche Wolf")}</div>'''
page('programm-2027.html','Programm 2027','Chronologisches Veranstaltungsprogramm der Wolfstage in der Eifel vom 11. bis 18. Juni 2027.',ph('Programm 2027',E['edition'],DATE+' · '+E['city'])+sec(program_html)+sec(art_highlight,'art')+sec('<h2>Veranstaltungsformate</h2><div class="grid three format-grid">'+format_cards+'</div><div class="actions">'+btn('faq-2027.html','Häufige Fragen','outline')+btn('referenten-2027.html','Referenten & Mitwirkende','outline')+'</div>','alt'))
features=['Mehrbettzimmer und Ferienwohnungen','Gruppensäle und Speisesaal','Kaminzimmer','Selbstversorgerküche','Gymnastikhalle','Außenbereich mit Grill- und Bolzplatz','Parkplätze für Gäste','Direkte Lage am Nationalpark Eifel','Gäste-WLAN im Kaminzimmer und in den Sälen (laut FAQ)']
page('unterkunft-2027.html','Unterkunft und Anreise','Auszeit Eifel Gästehaus in Schleiden – vorgesehene Gruppenunterkunft.',ph('Unterkunft & Anreise','Wolfstage in der Eifel','Gemeinsam in der Eifel – die vorgesehene Gruppenunterkunft.')+sec(f'<div class="split"><div><p class="eyebrow">Vorgesehene Gruppenunterkunft</p><h2>{h(A["name"])}</h2><p>Das Gästehaus liegt oberhalb von Gemünd nahe dem Nationalpark Eifel und verfügt über Übernachtungs- und Gemeinschaftsmöglichkeiten für Gruppen.</p><ul class="feature-list">'+''.join(f'<li>{h(f)}</li>' for f in features)+f'</ul><p class="mini">Ausstattung laut <a href="{h(A["website"])}">offizieller Website</a>. Die konkrete Nutzung im Rahmen der Wolfstage ist noch nicht bestätigt.</p></div><div class="card"><p class="eyebrow">Anreise</p><h3>{h(A["name"])}</h3><address>{h(A["address"])}<br>{h(A["city"])}<br>Deutschland</address><p>Die Adresse bezeichnet die Unterkunft, nicht einen bestätigten Veranstaltungs- oder Ausstellungsort.</p><div class="actions">{btn("https://www.openstreetmap.org/search?query="+quote(A["address"]+", "+A["city"]),"Karte / Anreise planen","outline")}{btn(A["website"],"Website der Unterkunft","outline")}</div><p class="mini">Externe Links werden erst beim Anklicken aufgerufen.</p></div></div>')+sec(f'<h2>Übernachtungsbuchung</h2>{status(reg_status)}{btn("teilnahme-2027.html","Teilnahmeinformationen")}','alt')+sec('<div class="section-head"><p class="eyebrow">Reiseplanung</p><h2>Gut ankommen.</h2></div><div class="grid article-list"><article class="card"><h3>Bus und Bahn</h3><p>Informationen zur Anreise und Mobilität in der Region bietet die Nationalparkverwaltung. Fahrpläne bitte kurz vor der Reise prüfen.</p>'+btn('https://nationalpark-eifel.de/anreise/','Offizielle Anreiseinformationen','outline')+'</article><article class="card"><h3>Weitere Unterkünfte</h3><p>Für individuelle Übernachtungen findest du regionale Informationen beim Nationalpark. Eine Buchung ist nicht Bestandteil dieser Website.</p>'+btn('https://nationalpark-eifel.de/de/anreise-unterkunft/','Regionale Informationen','outline')+'</article><article class="card"><h3>Offene Fragen</h3><p>Preise, Verpflegung, Buchungsablauf und individuelle Anforderungen werden nach Bestätigung veröffentlicht.</p>'+btn('faq-2027.html','Häufige Fragen','outline')+'</article></div>'))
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

page('teilnahme-2027.html','Teilnahme und Anmeldung','Informationen zur Teilnahme an den Wolfstagen 2027.',ph('Teilnahme & Anmeldung',E['edition'],DATE+' · '+E['city'])+sec(f'<div class="prose"><h2>Anmeldung in Vorbereitung</h2>{status(reg_status)}<p>Eine verbindliche Anmeldung oder Übernachtungsbuchung ist über diese Website derzeit nicht möglich. Fragen beantworten wir gerne per E-Mail.</p>{btn("mailto:"+E["contact"],"Kontakt aufnehmen")}</div>')+sec(f'<h2>Mitwirkung an der Kunstausstellung</h2><p>Die öffentliche Ausschreibung für Kunstschaffende ist bereits verfügbar. Eine Anfrage bei der Ausstellungsleitung ist möglich.</p>{btn("kunstausstellung-2027.html","Zur Ausschreibung")}','alt')+sec(f'<div class="section-head"><p class="eyebrow">Mitwirken</p><h2>So kannst du dich einbringen.</h2></div><div class="grid article-list"><article class="card"><h3>Mitwandern und mitreden</h3><p>Informiere dich über den Stand der angekündigten Veranstaltungen.</p>{btn("programm-2027.html","Zum Programm","outline")}</article><article class="card"><h3>Ehrenamtlich unterstützen</h3><p>Wenn du das Projekt unterstützen möchtest, kannst du das Organisationsteam kontaktieren. Ein konkreter Einsatz wird individuell abgestimmt.</p>{btn("mailto:"+E["contact"]+"?subject="+quote("Interesse an ehrenamtlicher Unterstützung"),"Interesse mitteilen","outline")}</article><article class="card"><h3>Finanziell unterstützen</h3><p>Informationen zum vorhandenen Spendenkonto.</p>{btn("spenden.html","Spendeninformationen","outline")}</article></div>')+sec(f'<div class="prose"><h2>Fragen zur Teilnahme?</h2><p>Du kannst dich unverbindlich per E-Mail nach dem Anmeldestart erkundigen. Dies ist keine Anmeldung, Warteliste oder automatische Benachrichtigung.</p>{btn("mailto:"+E["contact"]+"?subject="+quote("Interesse am COEXISTENCE WALK 2027"),"Interesse per E-Mail mitteilen")}{btn("faq-2027.html","Häufige Fragen","outline")}</div>','alt'))
# Preserve former partner URL without duplicating public content or sitemap entries.
write('partner-2027.html','<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://www.coexistence-walk.de/#partner-new"><meta http-equiv="refresh" content="0;url=index.html#partner-new"><title>Unterstützer &amp; Partner | COEXISTENCE WALK</title></head><body><p><a href="index.html#partner-new">Unterstützer &amp; Partner</a></p></body></html>')
d=E['donations']
if d.get('status')=='published' and d.get('iban'):
    donation_details=f'''<div class="donation-card"><h3>Spendenkonto</h3><dl class="donation-details"><dt>Kontoinhaber / Spendenempfänger</dt><dd>{h(d['recipient'])}</dd><dt>IBAN</dt><dd><span id="donation-iban" class="donation-iban">{h(d['iban'])}</span></dd><dt>Verwendungszweck</dt><dd>{h(d['purpose'])}</dd></dl><button type="button" class="btn" data-copy-iban hidden>IBAN kopieren</button><p class="copy-feedback" role="status" aria-live="polite"></p></div>'''
else:
    donation_details=status('Die Bankverbindung folgt nach Freigabe.')
page('spenden.html','Das Projekt unterstützen','Informationen zur Unterstützung des ehrenamtlichen Projekts.',ph('Das Projekt unterstützen','Ehrenamt & Engagement','Gemeinsam ermöglichen wir Bildungsarbeit und Dialog.')+sec(f'<div class="prose"><h2>Deine Unterstützung zählt.</h2><p>Der COEXISTENCE WALK wird ehrenamtlich getragen. Mit deiner Spende unterstützt du die Bildungs- und Dialogarbeit des Projekts. Bitte gib bei deiner Überweisung den Verwendungszweck an.</p>{donation_details}<p>Bei Fragen zur Unterstützung erreichst du uns per E-Mail.</p>{btn("mailto:"+E["contact"],"Kontakt aufnehmen","outline")}</div>'))
page('kontakt.html','Kontakt','Kontakt zum Projekt und zur Ausstellungsleitung.',ph('Kontakt','Wir freuen uns auf den Austausch','Fragen, Ideen und Mitwirkung – wir sind für dich erreichbar.')+sec(f'<div class="grid"><article class="card"><h2>Organisationsteam</h2><p>Allgemeine Fragen zum COEXISTENCE WALK und zu den Wolfstagen.</p><p><a href="mailto:{h(E["contact"])}">{h(E["contact"])}</a></p>{btn("mailto:"+E["contact"],"E-Mail schreiben")}</article><article class="card"><h2>Kunstausstellung</h2><p>{h(X["lead"])} · Ausstellungsleitung</p><p>{h(X["phone"])}<br>{h(X["email"])}</p><div class="actions">{contact_buttons}</div></article></div>'))
# Existing blog: preserve all original JSON; sanitize markdown at build time, no CDN.
md=mistune.create_markdown(escape=False)
allowed=['p','br','strong','em','b','i','ul','ol','li','h1','h2','h3','h4','h5','h6','blockquote','a','img','hr','code','pre','table','thead','tbody','tr','th','td','figure','figcaption']
def cleanmd(s):
    # Render legacy decorative asterisk runs as real horizontal rules.
    s=re.sub(r"(?m)^[ \t]*(?:\\?\*){5,}[ \t]*$", "\n\n---\n\n", s)
    s=bleach.clean(md(s),tags=allowed,attributes={'a':['href','title'],'img':['src','alt','title','width','height']},protocols=['https','http','mailto'],strip=True)
    # Known archive export encoded German names; no remote image requests in new blog.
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
for key,filename,title,eyebrow,description in [
    ('faq','faq-2027.html','Häufige Fragen','Wolfstage 2027','Informationen zur Planung und Teilnahme.'),
    ('wissen','wissen-2027.html','Wissenswelt Wolf','Wissen & Verständnis','Ein sachlicher Einstieg und weiterführende Fachinformationen.'),
    ('eifel','eifel-2027.html','Die Eifel entdecken','Natur & Region','Informationen für einen naturverträglichen Besuch in der Eifel.')]:
    items=[]
    for item in info[key]:
        link=''
        url=item.get('url','')
        if url.startswith('https://') or url in ('programm-2027.html','unterkunft-2027.html','teilnahme-2027.html','kunstausstellung-2027.html','kontakt.html','spenden.html','faq-2027.html','coexistence-walk-2026.html'):
            link=btn(url,item.get('linkLabel') or 'Weitere Informationen','outline')
        items.append(f'<article class="card"><h2>{h(item["title"])}</h2><p>{h(item["text"])}</p>{link}</article>')
    note='<p class="status">Stand: '+h(info['updated'])+' · Angaben zu 2027 werden nach Freigabe ergänzt.</p>' if key=='faq' else '<p class="mini">Redaktioneller Einstieg · weiterführende Informationen bei den verlinkten Fachstellen. Stand: '+h(info['updated'])+'</p>'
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
    note='<p class="status">Historische Teilnahmebedingungen der Veranstaltung 2026. Die Bedingungen für 2027 folgen nach Freigabe.</p>' if fn=='teilnahmebedingungen.html' else ''
    page(fn,title,'Rechtliche Informationen zum Projekt.',ph(title,'Rechtliches','COEXISTENCE WALK')+sec(f'<div class="prose">{note}{legal}</div>'))
PAGES.append(BASE+'coexistence-walk-2026.html')
write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>{h(p)}</loc></url>' for p in PAGES)+'</urlset>\n');write('robots.txt','User-agent: *\nDisallow: /admin/\nDisallow: /index_2026_backup.html\nSitemap: '+BASE+'sitemap.xml\n')
print(f'Generated {len(PAGES)-1} pages; {len(cards)} blog posts.')
