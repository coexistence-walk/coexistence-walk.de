# COEXISTENCE WALK 2027 – Relaunch V1.8

Entwicklungsstand: 13.12.2026. Grundlage: bereitgestellter GitHub-ZIP-Export mit Commit-ID `8c87d0542556a764b4a5976090a04946d43d314e` (15.10.2026). Kein Live-Merge oder Deployment vorgenommen.

## V1.1 – Header und Cookie-Banner

Der Startseiten-Hero und die Navigation orientieren sich wieder am Original von 2026. Der Cookie-Banner erscheint bei fehlender gespeicherter Auswahl auf allen neu generierten öffentlichen Seiten. Die Einstellungen lassen sich im Footer erneut öffnen. Die Auswahl nutzt denselben lokalen Speicherschlüssel wie das Archiv. Das ursprüngliche externe Hero-Foto war nicht abrufbar; die vorhandene lokale Waldaufnahme bleibt erhalten.

## Lokal starten

Die HTML-Dateien sind bereits generiert. Für die reine Vorschau sind keine Abhängigkeiten erforderlich:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
# http://127.0.0.1:8765/
```

Für Änderungen am Inhalt und für die Veröffentlichung:

```bash
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python tools/build.py
python tools/publish.py
python3 -m http.server 8765 --directory _site
```

`tools/build.py` erzeugt die öffentlichen Seiten, Sitemap und robots.txt. `tools/publish.py` erzeugt einen separaten statischen Ausgabeordner `_site`; nur dieser darf öffentlich bereitgestellt werden. Quellcode, historische Sicherungen, CMS-JSON und Dokumentation sind dort nicht enthalten. Die GitHub-Repository-Dateien selbst sind jedoch ggf. öffentlich: niemals vertrauliche Daten, unveröffentlichte personenbezogene Künstlerdaten oder private Entwürfe hineinlegen. Auch Medien müssen vor dem Hochladen freigegeben sein. Der Ordner `archive-source` darf nicht direkt gehostet werden.

## Inhalte pflegen

- `data/event.json`: Hauptveranstaltung, Datum, Region, Status, Kontakt, Partner, Unterkunft. Der Generator verwendet die aktuelle 2027-Informationsarchitektur; für 2028 sind die jahresspezifischen URLs und Texte im Generator anzupassen und die 2027-Seiten zu archivieren. Das ist keine vollständig automatische Mehrjahresverwaltung.
- `data/program.json`: freigegebene Programmpunkte. `programStatus` erst nach Freigabe auf `published` stellen. Die leere Liste ist beabsichtigt.
- `data/gallery.json`: ausschließlich freigegebene Exponate. Der Generator verlangt `permission: true`, `status: published`, passendes Jahr, vorhandenes lokales Bild und Alternativtext. Bilder vorher EXIF-bereinigen und Rechte prüfen. Kein Onlineshop.
- `data/ausschreibung.json`: aus der Original-DOCX extrahierte vollständige Ausschreibung. Originaldatei unter `archive-source/ausschreibung-2027.docx` (nicht im Veröffentlichungsordner).
- `blog-data.json`: alle 12 Originalbeiträge unverändert; neue Kategorie/Status optional. Markdown wird zur Build-Zeit sanitisiert und in einzelne HTML-Seiten überführt. Externe Blogbilder werden als Links dargestellt, nicht automatisch geladen.
- `admin/config.yml`: bestehender Decap CMS GitHub-Backend mit Blog-, Programm- und Exponatpflege. Änderungen benötigen einen neuen Build. Der Admin ist kein eigenständiges Buchungs- oder Teilnehmerdaten-System.
- `archive-source/index_2026_backup.html`: unveränderte historische Sicherung. `index_2026_backup.html` im Root ist nun Weiterleitung, damit alte Formulare nicht öffentlich zugänglich werden.
- Alte Hilfsskripte `generate_pages.py`, `format_form.py`, `update_footer.py` sind historisch, nicht für den Relaunch ausführen. Sie enthalten alte Zeilenbereiche bzw. absolute Pfade und könnten Inhalte überschreiben.

## Git und Deployment

Das ZIP enthält keine `.git`-Historie. Nicht per `git init` eine künstliche Historie erzeugen und nicht blind das laufende Repository überschreiben. Auf einem System mit Zugriff:

```bash
git clone https://github.com/coexistence-walk/coexistence-walk.de.git
cd coexistence-walk.de
git switch -c feature/coexistence-walk-2027-relaunch
# Dateien aus dem Entwicklungs-ZIP bewusst übernehmen, lokale .git beibehalten.
git status
git diff
# Prüfen, ob seit dem ZIP-Stand Änderungen auf main hinzugekommen sind.
```

Cloudflare Pages (aus vorhandenen `functions/*.js` abgeleitet): Build-Befehl `pip install -r requirements.txt && python tools/publish.py`, Build-Ausgabe `_site`, Root-Verzeichnis Repository-Root. Functions bleiben unter `functions/`. GitHub-Integration und tatsächliche Projekteinstellungen verifizieren. Die `www`-Domain ist als Canonical und CMS-OAuth-Origin gesetzt; vor Freigabe DNS, Redirect auf `www` und GitHub OAuth callback `https://www.coexistence-walk.de/callback` bestätigen. OAuth-Umgebungsvariablen `GITHUB_CLIENT_ID` und `GITHUB_CLIENT_SECRET` ausschließlich in Cloudflare hinterlegen. Die OAuth-Funktionen nutzen State-Cookie, origin-gebundenen postMessage-Handshake und eingeschränkten `public_repo`-Scope; bei privatem Repository ist eine bewusst geprüfte alternative Berechtigung nötig. Kein echtes OAuth-Login in dieser Umgebung möglich. Live-Admin über Preview/Produktionsdomain mit berechtigtem GitHub-Konto testen. Decap CDN-Abhängigkeit bleibt bestehen; genaue Version/Integrität vor Produktionsfreigabe festlegen.

Erst nach Prüfung: Commit auf Feature-Branch, Pull Request erstellen, Freigabe durch Organisationsteam, Preview testen, dann Merge/Deployment. Keine Zugangsdaten ins Repo.

## Prüfungen

Siehe `docs/BESTANDSANALYSE.md`, `docs/FREIGABE.md` und `docs/QA.md`. Browser-Tests konnten wegen verwalteter Navigation nur mit eingebetteten lokalen Ressourcen durchgeführt werden. Keine Lighthouse- oder WCAG-Zertifizierung behauptet. Die bestehende Datenschutz- und Impressumstexte sind inhaltlich unverändert; vor Livegang juristisch auf die neue Infrastruktur abstimmen.

### V1.2 – Bildansicht
Ein Klick auf die Veranstaltungsplakate, das Archivfoto auf der Startseite, Partnerlogozeile, lokale unverlinkte Blogbilder oder veröffentlichte Katalogbilder öffnet eine gemeinsame native Dialog-Lightbox. Das Originalbild wird erst beim Öffnen geladen. Schließen per X, Escape oder Klick außerhalb; Fokus kehrt zurück. Der frühere Downloadbereich wurde in V1.6 entfernt. Ohne JavaScript führt der Bildlink direkt zur Bilddatei. Das historische Archiv 2026 selbst bleibt unverändert. Die Tests sind in `docs/qa-v1.2/` dokumentiert; die Browserumgebung erzwingt eingebettetes Rendering statt direkter HTTP-Navigation.

### V1.3 – Header und Footer nach Original 2026
Die Vorlage ist die Veranstaltungsseite `coexistence-walk-2026.html` aus dem ursprünglichen ZIP-Export (nicht die damalige Zwischen-/Landingpage `index.html`). Der gemeinsame Header und Footer werden in `tools/build.py` für alle 27 neuen Seiten generiert. Originale Sieben-Punkte-Navigation, Logo, Transparenz/Scroll-Farbwechsel, Fortschrittsbalken sowie dreispaltiger Footer mit Hashtags, Facebook, Navigation, Unterstützung, Spendenbereich und Rechtslinks. Route und Referenten werden durch Unterkunft und Kunstausstellung ersetzt; weitere Seiten bleiben im Footer verlinkt. Die Jahresangaben und Hashtags entsprechen 2027, die Bankverbindung wird seit V1.6 nach Freigabe ausgegeben. Die vorhandene lokale Hero-Waldaufnahme und die historisch gekennzeichneten Teilnahmebedingungen bleiben erhalten. Cookie-Banner und Lightbox bleiben funktionsfähig. Das Archiv 2026 bleibt unverändert. Kein Live-Deployment.

### V1.4 – Typografie und responsive Layouts
- Geschützter Ortsname Schleiden-Gemünd in allen neu erzeugten Seiten.
- Einzeilige Titel in den vier Veranstaltungskarten; 4/2/1-Spalten-Raster und auf die Spaltenbreite abgestimmte Schrift.
- Keine globale Nottrennung beliebiger Wörter; gezielte korrekte Trennstellen in langen deutschen Überschriften.
- Responsive Partner- und Ausstattungslisten, Korrektur historischer dekorativer Markdown-Trennlinien ohne Änderung der Blog-Quelldaten.
- Erweiterte Browserprüfung der tatsächlichen Wort- und Textflächen (`tools/qa_typography.py`), 14 Bildschirmbreiten von 320 bis 2560 px einschließlich 1398 px. Bericht siehe `docs/QA.md`.

### V1.6 – Spendenkonto und Entfernung des Downloadbereichs
- Downloadseite und sämtliche öffentlichen Verweise darauf entfernt; Sitemap neu erzeugt. Die Originalausschreibung bleibt als HTML-Text und als nicht veröffentlichte Quelldatei erhalten. Plakate bleiben per Lightbox erreichbar.
- Freigabe des Spendenkontos durch den Auftraggeber am 13.12.2026: IBAN, Empfänger und Verwendungszweck zentral in `data/event.json`, Ausgabe im Footer und auf `spenden.html`. Kopierfunktion mit manueller Alternative; kein Zahlungsdienst oder QR-Code.
- Vorhandene historische Seite 2026 unverändert. Kein Live-Deployment.

## V1.7

Partnerbereich am Ende der Startseite und auf der Partnerseite mit neun lokal gespeicherten Logos. Footer-Spendenkonto in der gewünschten Reihenfolge und mit höherem Kontrast. Quellen und Tests: [LOGOS-2027.md](docs/LOGOS-2027.md).

## V1.8 – Partnerbereich wie 2026

Der einzige öffentliche Partnerbereich befindet sich am Ende der Startseite unmittelbar vor dem Footer. Leinenfarbener Hintergrund, ursprüngliche Überschrift und Trennlinie, frei stehende Logos mit Namensbeschriftung ohne Kartenrahmen, responsive Anordnung. Der Footer verlinkt direkt auf `index.html#partner-new`. Die frühere Partnerseite leitet dorthin weiter und wird nicht in der Sitemap geführt. Die zusammengesetzte Logozeile wurde aus dem öffentlichen Ausgabeordner entfernt; sie bleibt nur als interne Quelle unter `docs/sources/` erhalten. Alle neun Einzellogos und die bisherigen acht Weblinks bleiben erhalten. Spendenkonto und Archiv 2026 unverändert. Prüfbericht: `docs/qa-v1.8/results.json`.

## V1.9 – Redaktionelle Erweiterung (15.12.2026)

- Bestehendes Design, sieben Hauptmenüpunkte, Partnerbereich, Originalausschreibung, Kunstkatalog und Archiv beibehalten; nur zusätzliche Informationslinks im gemeinsamen Footer.
- Neue Startseitenabschnitte mit den drei neuesten freigegebenen Blogbeiträgen und Einstiegen in die Informationsseiten.
- Projektseite: Mission, Vision, Grundsätze, Projektgeschichte und bestätigte Ansprechpartner; keine erfundenen Teammitglieder.
- Neue statische Informationsseiten FAQ, Wissenswelt Wolf und Eifel; mit Fachstellenlinks. Neue Referentenseite zeigt nur ausdrücklich freigegebene 2027-Datensätze. Programmfelder für Voraussetzungen, Referenten, Zugänglichkeit, Streckenlänge, Schwierigkeit und Kapazität.
- Unterkunft und Teilnahme ergänzt; unverbindliche E-Mail-Anfrage, kein Anmeldesystem oder Newsletter-Versprechen. Blog-Kategorienfilter nutzt den vorhandenen Filtermechanismus.
- Vorhandenes Decap CMS um redaktionelle Informationen und Referenten erweitert. Keine neue Datenbank, kein zweites Admin-System. `data/information-2027.json`, `data/referenten-2027.json` zentral pflegen. Stand der FAQ bei Änderungen an Veranstaltungsstatus aktualisieren. Ausschließlich freigegebene öffentliche Inhalte im öffentlichen GitHub-Repository ablegen. Team und Teilnehmerdaten nicht im Repository speichern.
- Ausgeschlossen: Kunst-Einreichungsportal, Mediathek, Stimmen der Koexistenz, Pressecenter, Downloadcenter und die vorgeschlagenen besonderen interaktiven Funktionen. Keine neue PWA, keine Buchungs-/Benachrichtigungsdatenbank, kein Spenden-QR oder Live-Deployment. Bestätigte Termine, Teilnahmebedingungen 2027 und Referenten müssen noch redaktionell freigegeben werden.
- Test: 29 generierte Seiten auf lokale Verlinkung geprüft; 30 responsive Chromium-Prüfungen (390, 768, 1440 px, 10 Seiten) im eingebetteten Rendering; Blogfilter und Suche getestet. Direkte Browsernavigation ist in der Testumgebung blockiert. OAuth, Cloudflare-Deployment und Live-Backend nicht getestet. Bericht: `docs/qa-v1.9/results.json`.


## V1.9.1 – Layoutkorrektur Kunstausstellung

Die Ausschreibung und der Kontaktbereich sind mittig ausgerichtet und nutzen bis zu 1040 px Breite. Inhalt, Navigation, Plakat und andere Seiten bleiben unverändert.

## V2.0 – Anmeldeformular & Teilnehmerverwaltung 2027

- Öffentliches, responsives Anmeldeformular unter `/anmeldung-2027` (`anmeldung-2027.html`) im vorhandenen Designsystem, integriert in Hauptnavigation, Footer und Anmeldebuttons.
- Dynamische Auswahl der gesamten Veranstaltung oder einzelner Veranstaltungstage und öffentlich buchbarer Programmpunkte direkt aus `data/program.json` (Wanderungen/Exkursionen, Fachvorträge, Diskussionsrunden, Kunstausstellung, interdisziplinärer Austausch).
- Kontolose Anmeldung mit E-Mail-Verifizierung (Double-Opt-In), automatischer Bestätigungsmail, eindeutiger Anmeldenummer (`CW2027-0001`), automatischer Warteliste inkl. Nachrücken, personalisiertem Änderungs-/Stornierungs-/DSGVO-Löschlink, Cloudflare Turnstile Spam-Schutz und vorbereiteter HMAC-signierter n8n-Webhook-Anbindung.
- Geschützter Administrationsbereich unter `/admin-teilnehmer-2027` (Suche, Filterung, Statusänderung, Check-in, interne Bemerkungen, Bestätigungs-/Erinnerungsmails, Kapazitätssteuerung, DSGVO-Löschung, CSV-Export). Das bestehende Decap CMS unter `/admin/` bleibt unverändert.
- Vollständige Dokumentation der Umgebungsvariablen, Cloudflare-D1-Migration (`migrations/0001_registrations_2027.sql`) und Konfigurationsschritte: [docs/ANMELDUNG-2027.md](docs/ANMELDUNG-2027.md). Kein Live-Deployment ohne technische Abnahme und ausdrückliche Freigabe.
