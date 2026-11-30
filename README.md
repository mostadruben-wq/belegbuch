# belegbuch

Belege, Kassenbons und Rechnungen für die Selbstständigkeit erfassen: abfotografieren, automatisch auslesen lassen, prüfen, fertig. Mit Jahresübersicht, EÜR-Vorschau und CSV-Export für Steuer und Steuerberater.

## Funktionen

- **Scannen:** Foto aufnehmen oder Datei/PDF wählen. Datum, Händler, Betrag, MwSt-Satz, Zahlart, Belegnummer und Kategorie werden per Texterkennung (Tesseract, läuft direkt im Browser) vorausgefüllt.
- **Erfassen:** Ausgaben und Einnahmen, 16 EÜR-nahe Kategorien, MwSt 19 / 7 / 0 % oder gemischt, Netto/Vorsteuer werden berechnet.
- **Bewirtung:** Anlass und Teilnehmer, 70 % absetzbar.
- **Hinweise:** GWG-Grenze (800 € netto), Pflichtangaben ab 250 € brutto.
- **Übersicht:** Einnahmen, Ausgaben, Gewinn, USt-Zahllast, Monatsverlauf, Kategorien, offene Punkte (ohne Foto, ungeprüft …).
- **Export:** Belegliste (CSV), EÜR-Übersicht (CSV), alle Belegfotos als ZIP (nach Belegnummer benannt).
- **Datensicherung:** Sicherung als JSON (inkl. Fotos) erstellen und wiederherstellen.
- **Rechnungen schreiben:** Briefpapier (PDF) einmal hochladen, die App setzt Anschrift, Rechnungsdaten und Positionen nach DIN 5008 darauf. Kunden mit automatischer Kundennummer, Positionen frei änderbar (verschieben, duplizieren, löschen), fortlaufende Rechnungsnummern, Vorschau, PDF teilen. Beim Zahlungseingang wird die Rechnung als Einnahme mit PDF in die Belege übernommen.
- **Kleinunternehmer-Modus** (§ 19 UStG).
- **PWA:** offline nutzbar, auf dem iPhone über „Zum Home-Bildschirm“ installierbar.

## Daten

Alle Belege und Fotos bleiben lokal im Browser (IndexedDB) auf deinem Gerät. Es gibt keinen Server und kein Konto. Deshalb regelmäßig unter **Mehr → Sicherung erstellen** eine Sicherung anlegen (z. B. in iCloud Drive).

## Auf GitHub Pages veröffentlichen

1. Neues Repository anlegen, z. B. `belegbuch`.
2. Alle Dateien aus diesem Ordner hochladen (inkl. Ordner `icons/` und der Datei `.nojekyll`).
3. **Settings → Pages → Branch: `main` / `(root)`** → Save.
4. Nach ca. 1 Minute läuft die App unter `https://<dein-name>.github.io/belegbuch/`.
5. Auf dem iPhone in Safari öffnen → Teilen → **Zum Home-Bildschirm**.

Die Texterkennung lädt beim ersten Scan einmalig die deutschen Sprachdaten (ca. 2 MB), danach funktioniert sie auch offline.

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | App-Oberfläche |
| `styles.css` | Design (Apple-Look, hell/dunkel) |
| `app.js` | App-Logik, Speicher, Texterkennung, Export |
| `sw.js` | Service Worker für Offline-Nutzung |
| `manifest.webmanifest` | PWA-Einstellungen |
| `icons/` | App-Icons |

Hinweis: Die Auswertungen sind eine Hilfe für die Buchhaltung und keine Steuerberatung.
