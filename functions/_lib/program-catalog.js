// Auto-synchronisiert aus data/program.json & data/event.json (durch tools/build.py)
// Keine erfundenen Programmpunkte – ausschließlich freigegebene 2027-Programmdaten.

export const PROGRAM_CATALOG = {
  "year": 2027,
  "start": "2027-06-11",
  "end": "2027-06-18",
  "legalVersions": {
    "terms": "2027.1",
    "privacy": "2027.1",
    "orgNotes": "2027.1"
  },
  "categories": [
    {
      "id": "wanderung",
      "label": "Wanderungen & Exkursionen"
    },
    {
      "id": "fachvortrag",
      "label": "Fachvorträge"
    },
    {
      "id": "diskussion",
      "label": "Diskussionsrunden"
    },
    {
      "id": "kunstausstellung",
      "label": "Kunstausstellung"
    },
    {
      "id": "austausch",
      "label": "Interdisziplinärer Austausch"
    }
  ],
  "days": [
    {
      "date": "2027-06-11",
      "weekday": "Freitag",
      "dateLabel": "11. Juni 2027",
      "title": "Anreise und Eröffnungsdialoge",
      "location": "Basecamp – Großes Kaminzimmer",
      "items": [
        {
          "id": "2027-06-11-projektvorstellung",
          "title": "Projektvorstellung",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-11-fachaustausch",
          "title": "Moderierter fachlicher Austausch",
          "category": "austausch",
          "publicBookable": true
        },
        {
          "id": "2027-06-11-eroeffnungsdialoge",
          "title": "Eröffnungsdialoge",
          "category": "diskussion",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-12",
      "weekday": "Samstag",
      "dateLabel": "12. Juni 2027",
      "title": "Kunst, Artenschutz und interdisziplinärer Austausch",
      "location": "Basecamp – Großes Kaminzimmer",
      "items": [
        {
          "id": "2027-06-12-vernissage",
          "title": "Vernissage zur Kunstausstellung",
          "category": "kunstausstellung",
          "publicBookable": true
        },
        {
          "id": "2027-06-12-eroeffnung-kunst",
          "title": "Eröffnung der Kunstausstellung durch Kurator und Künstler*innen",
          "category": "kunstausstellung",
          "publicBookable": true
        },
        {
          "id": "2027-06-12-impulsvortraege",
          "title": "Impulsvorträge der beteiligten Vereine und Verbände",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-12-fachaustausch",
          "title": "Moderierter interdisziplinärer Fachaustausch",
          "category": "austausch",
          "publicBookable": true
        },
        {
          "id": "2027-06-12-publikumsdiskussion",
          "title": "Diskussion mit Publikumsbeteiligung",
          "category": "diskussion",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-13",
      "weekday": "Sonntag",
      "dateLabel": "13. Juni 2027",
      "title": "Gefühle und Stimmungen in der Mensch-Wolf-Beziehung",
      "location": "Kurhaus – Kleiner Kursaal und Foyer",
      "items": [
        {
          "id": "2027-06-13-fachvortrag",
          "title": "Fachvortrag",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-13-lesung",
          "title": "Lesung",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-13-filmpremiere",
          "title": "Filmpremiere",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-13-podiumsdiskussion",
          "title": "Podiumsdiskussion",
          "category": "diskussion",
          "publicBookable": true
        },
        {
          "id": "2027-06-13-kunst-foyer",
          "title": "Begleitende Kunstausstellung im Foyer",
          "category": "kunstausstellung",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-14",
      "weekday": "Montag",
      "dateLabel": "14. Juni 2027",
      "title": "Exkursion, Jägerschaft und regionale Politik",
      "location": "Basecamp und Exkursionsgebiet",
      "items": [
        {
          "id": "2027-06-14-exkursion",
          "title": "Geführte Exkursion",
          "category": "wanderung",
          "publicBookable": true
        },
        {
          "id": "2027-06-14-dialog-jaegerschaft-politik",
          "title": "Dialogformate mit der Jägerschaft und regionalen Politik",
          "category": "diskussion",
          "publicBookable": true
        },
        {
          "id": "2027-06-14-fachvortraege-gespraeche",
          "title": "Fachvorträge und Gesprächsformate",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-14-monitoring-euskirchen",
          "title": "Monitoring der Kreisjägerschaft Euskirchen",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-14-zukunft-wolf",
          "title": "Zukünftiger Umgang mit dem polarisierenden Thema Wolf",
          "category": "diskussion",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-15",
      "weekday": "Dienstag",
      "dateLabel": "15. Juni 2027",
      "title": "Thementag: Herdenschutz",
      "location": "Basecamp – Großes Kaminzimmer",
      "items": [
        {
          "id": "2027-06-15-expertenvortraege",
          "title": "Expertenvorträge",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-15-fachaustausch-herdenschutz",
          "title": "Fachlicher Austausch",
          "category": "austausch",
          "publicBookable": true
        },
        {
          "id": "2027-06-15-filmvorfuehrung",
          "title": "Filmvorführung",
          "category": "fachvortrag",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-16",
      "weekday": "Mittwoch",
      "dateLabel": "16. Juni 2027",
      "title": "Naturerlebnis und gemeinsamer Austausch",
      "location": "Basecamp und Exkursionsgebiet",
      "items": [
        {
          "id": "2027-06-16-exkursion",
          "title": "Geführte Exkursion",
          "category": "wanderung",
          "publicBookable": true
        },
        {
          "id": "2027-06-16-lagerfeuer",
          "title": "Gemeinsames Lagerfeuer",
          "category": "austausch",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-17",
      "weekday": "Donnerstag",
      "dateLabel": "17. Juni 2027",
      "title": "Zwischen Wolf und Hund – vergleichende Verhaltensbetrachtungen",
      "location": "Basecamp – Großes Kaminzimmer",
      "items": [
        {
          "id": "2027-06-17-verhalten-wolf-hund",
          "title": "Vergleichende Verhaltensbetrachtungen von Wolf und Hund",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-17-wolfshybriden",
          "title": "Themenschwerpunkt Wolfshybriden",
          "category": "fachvortrag",
          "publicBookable": true
        },
        {
          "id": "2027-06-17-fortbildung-austausch",
          "title": "Fortbildungsmöglichkeit für Hundetrainer und weitere Interessierte",
          "category": "austausch",
          "publicBookable": true
        }
      ]
    },
    {
      "date": "2027-06-18",
      "weekday": "Freitag",
      "dateLabel": "18. Juni 2027",
      "title": "Gemeinsamer Abschluss",
      "location": "",
      "items": [
        {
          "id": "2027-06-18-fruehstueck",
          "title": "Gemeinsames Frühstück",
          "category": "austausch",
          "publicBookable": true
        },
        {
          "id": "2027-06-18-verabschiedung",
          "title": "Verabschiedung",
          "category": "austausch",
          "publicBookable": true
        }
      ]
    }
  ]
};

export const VALID_DAY_DATES = new Set(PROGRAM_CATALOG.days.map((d) => d.date));
export const DAY_BY_DATE = new Map(PROGRAM_CATALOG.days.map((d) => [d.date, d]));
export const BOOKABLE_ITEMS_BY_ID = new Map();
export const BOOKABLE_ITEM_IDS_BY_DAY = new Map();

for (const day of PROGRAM_CATALOG.days) {
  const ids = [];
  for (const item of day.items) {
    if (!item.publicBookable) continue;
    BOOKABLE_ITEMS_BY_ID.set(item.id, {
      ...item,
      dayDate: day.date,
      weekday: day.weekday,
      dateLabel: day.dateLabel,
      dayTitle: day.title
    });
    ids.push(item.id);
  }
  BOOKABLE_ITEM_IDS_BY_DAY.set(day.date, ids);
}
