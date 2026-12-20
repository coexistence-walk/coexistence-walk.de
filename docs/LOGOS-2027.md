# V1.7 – Unterstützer & Partner

Der neue Netzwerkbereich befindet sich am Ende der Startseite (`#partner-new`) und auf der Partnerseite. Die Reihenfolge entspricht der am 13.12.2026 bereitgestellten Logozeile. Alle neun Logos werden lokal geladen und mit dem Namen beschriftet. Acht Karten führen zum jeweiligen recherchierten Webauftritt. Für „Coexistence – Der Wolfstalk“ war kein eindeutiger offizieller Link auffindbar; die Karte ist daher nicht verlinkt.

## Quellen und Bildmaterial

Die Quellen je Logo und die offiziellen Webauftritte sind in `data/partners-2027.json` dokumentiert. Die beiden höher aufgelösten Originale der Gesellschaft zum Schutz der Wölfe e.V. und der Naturschutzinitiative e.V. stammen aus dem bestehenden Repository. Die sieben weiteren Logos sind unveränderte Ausschnitte der bereitgestellten Vorlage (`archive-source/partnerlogos-2027-vorlage.webp`); die separaten Bilddateien konnten nicht von externen Servern heruntergeladen werden (DNS-/Downloadbeschränkung). Sie werden in ihrem ursprünglichen Seitenverhältnis angezeigt, nicht künstlich vergrößert oder neu gezeichnet. Vor einem Austausch gegen fremde Bilddateien bitte Nutzungsrechte prüfen; für die BUND-Marke siehe https://www.bund.net/ueber-uns/bund-logo/ .

- Allianz Wolf Brandenburg: https://www.allianz-wolf-brandenburg.de/
- Gesellschaft zum Schutz der Wölfe e.V.: https://gzsdw.de/
- Coexistence – Der Wolfstalk: Vorlage, kein verifizierter Webauftritt
- Der Wolfspodcast: https://der-wolfspodcast.podigee.io/
- BUND Landesverband Brandenburg: https://www.bund-brandenburg.de/
- Naturschutzinitiative e.V.: https://naturschutz-initiative.de/
- Martina Zöllner – Unser Planet: https://www.martinazoellner.com/tiere-umwelt/
- Taskforce: Artenschutz: https://www.taskforce-artenschutz.de/
- Freundeskreis freilebender Wölfe e.V.: https://www.freundeskreiswoelfe.de/

## Spendenkonto

Footer: Empfänger, IBAN, Stichwort in dieser Reihenfolge. Die IBAN wurde mit https://naturschutz-initiative.de/mitmachen/spenden/ abgeglichen. Die Freigabe wurde zuvor durch den Auftraggeber erteilt. Keine Änderung der Bankverbindung.

## Tests

`python tools/qa_v17.py`: 21 Chromium-Layout- und Funktionsprüfungen (3 Seiten, 7 Breiten von 320 bis 1920 Pixeln); 26 aktuelle Footer strukturell geprüft. Lokale Ressourcen wurden in den Browser eingebettet. Externe Zielseiten wurden recherchiert, aber ihre Erreichbarkeit aus der Browser-Testumgebung nicht geprüft. Screenshots und maschinenlesbare Ergebnisse: `docs/qa-v1.7/`. Kein produktives Deployment.

## V1.8

Die separate Partnerseite ist nun eine Weiterleitung; die Logozeile ist ausschließlich interne Quelle (`docs/sources/partnerlogos.webp`). Öffentlich werden die neun Logos nur im Partnerabschnitt der Startseite präsentiert. Die Testergebnisse aus V1.7 dokumentieren den damaligen Stand.
