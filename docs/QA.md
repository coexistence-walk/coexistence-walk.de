# Qualitätssicherung – tatsächliche Ergebnisse

**Testmodus:** Python HTTP-Server auf 127.0.0.1:8765; direkte Navigation im verwalteten Chromium wurde durch URLBlocklist abgewiesen. Deshalb HTTP-Antworten separat per Python geprüft; Seiten mit Playwright/Chromium `set_content` gerendert, lokale CSS, Schriftarten und Bilder als eingebettete Ressourcen. Externe Requests blockiert. Das ist ein Layout-/Interaktionstest und keine vollständige Browser-Navigation unter realem Hosting. Videos und OAuth nicht funktional getestet.

## Erster vollständiger Durchlauf
- 28 öffentliche HTML-Seiten, jede in 320, 360, 390, 430, 768, 1024, 1280, 1440, 1920 und 2560 px: **280 Kombinationen**, HTTP 200 für alle geprüften Seiten.
- 3 horizontale Überläufe bei 320 px (Datenschutz, Archiv, Teilnahmebedingungen), 4 fehlerhafte Links/Anker, Legacy-JS-Fehler und storage-Zugriffsfehler gefunden.
- Mobile Navigation öffnen/schließen per Escape, Linkziel, Blog-Suche mit Treffern/Nulltreffern sowie Entfernung der Archivformulare geprüft.
- 21 Screenshots der sieben zentralen Seiten in 390/768/1440 px erstellt. Startseiten-Hero auf Basis visueller Prüfung kompakter gestaltet; lokale Schriften im Render eingebettet. Visuell insbesondere Startseite (Desktop/Mobil), Kunstseite und Übersicht der mobilen Seiten geprüft.

## Korrekturen und Nachprüfung
- Rechtstexte in das neue gemeinsame Layout übernommen; Textkörper der drei Originale per Vergleich exakt gleich.
- Archiv-CSS für kleine Viewports verbessert; Legacy-Consent-Storage-Zugriff abgefangen; falsche Links korrigiert, fehlendes Webmanifest ergänzt.
- Nachprüfung von 8 Seiten bei denselben 10 Breiten: **80 Kombinationen**, keine horizontalen Überläufe, keine JavaScript-Ausnahmen im eingebetteten Test, keine fehlenden lokalen Links/Anker im statischen Scan aller öffentlichen HTML-Seiten. Keine historischen Formular-Endpunkte im öffentlichen Archiv.
- Erneut Screenshots der Startseite, Kunstseite und des Archivs aufgenommen. Andere Screenshots zeigen den ersten vollständigen Prüflauf vor der finalen Kompaktierung der Unterseiten-Header.
- Original `blog-data.json` bytegenau erhalten; 12 statische Detailseiten. Original-Backup 2026 bytegenau unter `archive-source` erhalten.
- `node --check` für neue Site-JS und OAuth-Funktionen erfolgreich; CMS-YAML lässt sich parsen. Build und Publikations-Export erfolgreich.

Details: `qa/erster-prueflauf.json`, `qa/nachpruefung.json`. Der Screenshot-ZIP enthält beide Stände. Das Reproduktionsskript `tools/qa.py` benötigt Playwright, Chromium (`/usr/bin/chromium`) und einen laufenden HTTP-Server auf Port 8765. Es ist an die vorliegende Testumgebung angepasst.

## Nicht gemessen / nicht abgeschlossen
- Lighthouse, echte Core Web Vitals (LCP/INP/CLS), Screenreader, vollständige WCAG-2.2-AA-Auditierung, Cross-Browser-Test, realer Cookie-Consent, externe Ressourcen, produktive OAuth- und CMS-Anmeldung sowie tatsächliche Downloads/Klicknavigation. Für diese Punkte gibt es keinen bestandenen Testnachweis.
- Keine realen 2027-Anmeldungen oder Übernachtungsbuchungen, da keine Freigabe und kein bestätigter Serverprozess vorliegen. Galerie/Programm ohne veröffentlichte Datensätze: leere Zustände geprüft; gefüllte Galerie/Programm-Funktionen nicht end-to-end geprüft.
- Die historischen Imgix-/Imgur-Bildquellen hängen weiterhin von externen Anbietern ab. Vor Livegang Rechte, Erreichbarkeit, Consent und Widerruf prüfen.

## V1.1 – Header und Cookie-Banner
- Original-Layout 2026 als Vorlage: großes Logo, Datumsplakette, zweizeilige Serifenschrift, Meta-Informationen, transparente Navigation mit hellem Scrollzustand. Lokales Waldmotiv bleibt erhalten (externe Originalbild-URL nicht abrufbar).
- Cookie-Dialog auf allen 27 generierten Seiten, vorhandener Speicherschlüssel `cmp_consent_v2`. Keine neuen Tracker oder externen Einbettungen. Gleichwertige Ablehnen-/Akzeptieren-Schaltflächen, native Tastaturbedienung, wiederaufrufbare Footer-Einstellungen. Archiv-Embeds werden bei Widerruf innerhalb des Archivs entfernt; diese Archivänderung ist noch nicht live getestet.
- Browserprüfung: 320, 390, 768, 1440, 2560 px mit und ohne Cookie-Dialog; kein horizontaler Überlauf, keine JavaScript-Ausnahme. Erstbesuch, Ablehnen, Wiederaufruf, Akzeptieren, selektives Speichern, mobile Navigation und Scrollzustand getestet. Direkte URL-Navigation weiterhin blockiert, daher eingebettetes Rendering und simuliertes localStorage mit Übertragung der gespeicherten Auswahl zwischen Testseiten. Keine echte domainübergreifende oder produktive Consent-Prüfung.
- Screenshots und maschinenlesbarer Bericht unter `docs/qa-v1.1/`. Die älteren V1.0-Prüfberichte sind historische Prüfstände. Build und Publikations-Export erneut erfolgreich. Kein Deployment.

## V1.3 – Header-/Footer-Regression
Die 27 neu generierten HTML-Seiten wurden statisch auf die sieben Hauptmenüpunkte, drei Footer-Spalten und gültige lokale Header-/Footer-Links geprüft. Fünf repräsentative Seiten (Startseite, Kunstausstellung, Blog, Datenschutz, Programm) wurden in Chromium bei elf Breiten (320–2560 px einschließlich 1101 px) geprüft: 55 Layoutkombinationen ohne horizontale Überläufe, Navigationsüberlappungen oder JavaScript-Ausnahmen. Erstbesuch-Cookie-Banner, Ablehnen, erneuter Aufruf im Footer, Akzeptieren und Widerruf, mobiles Menü, Escape, Scroll-Farbwechsel, Fortschrittsanzeige und Lightbox wurden erfolgreich geprüft. Die lokale Browsernavigation ist durch die Umgebungsrichtlinie blockiert; daher eingebettetes Rendering und simulierter localStorage, kein Live-End-to-End-Test. Archiv und Blog-Daten sind bytegleich mit V1.2. Bericht: `docs/qa-v1.3/report.json`. Die Footer-Element-Screenshots bei 390 px können aufgrund des überlagerten fixierten Headers Darstellungsartefakte enthalten und sind keine Fehler der Footer-Struktur.

## V1.4 – Wort- und Textflächenprüfung
28 öffentliche Seiten einschließlich Archiv, 14 Viewports (320–2560 px, einschließlich 1398 px), 392 eindeutige Seiten-/Viewport-Kombinationen im finalen konsolidierten Bericht. 0 offene Layoutfehler, 0 JavaScript-Ausnahmen, 0 fehlende interne Linkziele. Alle vier Formatüberschriften und alle sichtbar gemachten Ortsnamen passen bei den geprüften Breiten auf eine Zeile. Nachbesserungen: Kartenraster, geschützter Ortsname, Partner- und Ausstattungslisten, alte Markdown-Trennlinie. Cookie-Dialog, mobile Navigation, Widerruf, Lightbox und Blog-Suche erneut geprüft. Lokale HTTP-Erreichbarkeit separat bestätigt; Browser-Rendering mit eingebetteten lokalen Ressourcen, simuliertem localStorage, ohne externe Archivmedien. Keine Live- oder Cross-Browser-Prüfung. Das Archiv blieb bytegleich, dessen Screenshots zeigen den initialen Viewport. Die übrigen Seiten wurden bei 390/1440 px vollständig aufgenommen. Vollständiger Bericht in `docs/qa-v1.4/report.json`, vollständige Screenshots im separaten QA-Archiv.

## V1.6 – Änderungsprüfung
- `tools/publish.py` erfolgreich; 26 generierte Seiten plus unverändertes Archiv 2026 in der Sitemap. Alle 27 Seiten auf entfernte Downloadlinks geprüft, alle 26 neuen Footer auf freigegebene IBAN geprüft. Keine DOCX im öffentlichen Build. Archiv und Blog-JSON bytegleich zur V1.5.
- IBAN-Prüfsumme (MOD 97) gültig; Bankdaten durch Auftraggeber freigegeben.
- `tools/qa_v16.py`: 20 erfolgreiche Prüfungen (Spenden, Start, Teilnahme, Kunst, Partner bei 320/390/768/1440 px); kein horizontaler Überlauf, keine JavaScript-Ausnahmen oder unerwarteten Downloads. Lightbox geöffnet/geschlossen; Buttontext Teilnahme weiß. Clipboard-Erfolg und -Fehler simuliert, reale Zwischenablage auf Produktivdomain nicht getestet. Desktop-/Mobil-Screenshots in `docs/qa-v1.6/`.
- Kein Live-Deployment. Vorherige umfassende QA-Berichte sind historische Prüfstände; V1.6 ist eine gezielte Änderungsprüfung.

## V1.7

21 Browserprüfungen bestanden; 26 Footer strukturell geprüft. Details: [LOGOS-2027.md](LOGOS-2027.md), `qa-v1.7/results.json`.

## V1.8

25 aktuelle Inhaltsseiten strukturell geprüft (Spendenkonto, Footer-Anker, lokale Links, keine interne Logozeile); 10 Chromium-Layoutprüfungen der Startseite bei 320, 360, 390, 430, 768, 1024, 1398, 1440, 1920 und 2560 px. Lightbox auf Desktop und Smartphone geprüft. Der HTTP-Browserzugriff ist weiterhin durch eine Administratorrichtlinie gesperrt; Rendering mit eingebetteten lokalen Ressourcen. Die Weiterleitung wurde statisch geprüft. Keine produktive Prüfung. Siehe `docs/qa-v1.8/`.
