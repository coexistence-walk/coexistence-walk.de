# Bestandsanalyse und Architektur

## Eingangsquellen
- Vollständiger ZIP-Export des offiziellen Repositories (59 ZIP-Einträge einschließlich Verzeichnissen, Commit-ID im ZIP-Kommentar).
- Originale WebP-Plakate für Save-the-Date und Kunstausstellung sowie DOCX-Ausschreibung; beide Plakate bleiben in Originalauflösung erhalten.
- Unterkunftsquelle: https://www.auszeiteifel-gaestehaus.de/ ; Ausstattung https://www.auszeiteifel-gaestehaus.de/ausstattung/ ; Übernachtung https://www.auszeiteifel-gaestehaus.de/%C3%BCbernachtung-1/ ; FAQ https://www.auszeiteifel-gaestehaus.de/faq/ . Das Gäste-WLAN ist laut FAQ nur im Kaminzimmer und in den Sälen verfügbar. Keine Aussage über konkrete Buchungskonditionen für den Walk.
- Spendenempfänger: Plakat-IBAN stimmt mit https://naturschutz-initiative.de/mitmachen/spenden/ überein; projektinterne Freigabe am 13.12.2026 durch den Auftraggeber erteilt (V1.6).
- Live-GitHub-Klon nicht erreichbar (DNS-Fehler); Live-Website nicht direkt abrufbar, daher keine Aussage über Änderungen seit ZIP-Stand.

## Befunde
| Bereich | Bestand | Entscheidung |
|---|---|---|
| Frontend | Statische HTML-Dateien mit jeweils großen inline CSS/JS-Blöcken, kein Framework und kein Paketmanifest | Statisches HTML beibehalten; neue Seiten durch Python-Generator mit gemeinsamer CSS/JS-Datei |
| Index | Coming-Soon-Seite mit 10-Sekunden-Introvideo, alte Navigation | Vollständige Veranstaltungsstartseite |
| Archiv | 2026 mit Programm, Referenten, Regionen, Partnern, Team und zwei noch aktiven Formspree-Formularen | Historische Inhalte bleiben, Formulare entfernt; Weiterleitung der alten Backup-URL |
| Blog | JSON-Liste mit 12 Beiträgen, Markdown via CDN, unsanitisiertes innerHTML | Daten erhalten, statische Detailseiten, Suche, sichere HTML-Aufbereitung über Bleach |
| CMS | Decap GitHub-Backend, Blog-Feldliste | Programm- und Galeriepflege ergänzt; keine privaten Verwaltungsdaten |
| Hosting | Functions mit Cloudflare-Pages-Signatur, Netlify-Identity-Reste, kein netlify.toml | Pages-Architektur beibehalten; _site-Ausgabe; echte Plattformkonfiguration muss geprüft werden |
| OAuth | Kein State, unspezifischer CORS-Header, Wildcard-postMessage, weitreichender repo/user-Scope | State-Cookie, Origin-Prüfung, engere Berechtigung, generische Fehlermeldungen, no-store |
| Fonts | Lokale Cormorant Garamond / DM Sans | Übernommen |
| Medien | Projektlogo PNG (5,8 MB), Video 11,6 MB, Bilder teils nur bei Imgix/Imgur | Optimierte WebP-Varianten und 2,5 MB tonloses Video für 2027; Originalmedien erhalten |
| Rechtstexte | Bestehende Texte, alte Navigation und Netlify-Reste | Textinhalt exakt erhalten, gemeinsames neues Layout; Rechtsprüfung offen |
| Consent | Legacy-CMP für YouTube/Maps, alte Netlify-Option, externe Archivbilder | 2027 ohne eingebettete Drittanbieter; Legacy-CMP bleibt, Netlify-Ladefunktion stillgelegt. Externe Archivbilder weiterhin abhängig von alten Hosts und müssen rechtlich/technisch geprüft werden |
| SEO | Uneinheitliche 2026-Titel, keine Sitemap/robots/Manifest im ZIP | Titel, Canonical, OG, Event-JSON-LD, Sitemap, robots, Manifest |
| Skripte | Alte hartcodierte Pfade und zeilenbasierte HTML-Erzeugung | Nur historisch behalten; keine weitere Verwendung |

## Design
Naturfarbpalette gemäß Briefing, lokal gehostete Schriften, Waldmotiv aus dem vorhandenen Projektvideo (illustrativ gekennzeichnet), zurückhaltende goldene CTA, redaktionelle Bild-Text-Flächen, eigenständige Creme/Salbei-Kunstseite. Keine fremden Unterkunftsfotos übernommen. Partnerlogos sind auf dem unveränderten Originalplakat und als ausgeschnittene Logozeile verfügbar, nicht als unabhängige offizielle Logo-Dateien.

## Technische Grenzen
Keine vollständige Reimplementierung der 2026-Seite; dadurch bleiben Legacy-Layout und externe Medienabhängigkeiten erhalten. Keine echte Anmeldung oder Buchung, keine Zahlungsverarbeitung, keine personenbezogene Datenbank. Das aktuelle Event ist in zentraler JSON konfiguriert, aber Dateinamen und einzelne Texte sind 2027-spezifisch. Kalenderexport, einzelne Programmdetailseiten, ausgefeilte Galerieansicht/Einzelexponatseiten und vollständiges Multi-Jahr-CMS sind weitere Ausbaustufen. Kein behaupteter produktiver Security-Audit oder Performance-Nachweis.
