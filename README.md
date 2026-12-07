# Lernpfad

Schlanke, offline-fähige Lern-App im Duolingo-Stil – mit **deinen eigenen Inhalten**.
Du importierst eine Lernpaket-Datei (`.lernpfad.json`), die App macht daraus einen Lernpfad mit
Zusammenfassungen, interaktiven Aufgaben, Checkpoints, Wiederholung (Leitner-System) und Streak.

- Keine KI, kein Server, kein Konto, keine Netzwerkzugriffe auf Inhalte
- Reines HTML/CSS/JavaScript (ES-Module), **kein Framework, kein Build-Schritt**
- PWA: installierbar, läuft vollständig offline, Daten in IndexedDB
- Lernstand per Datei zwischen Handy und Tablet übertragen (wird zusammengeführt, nie überschrieben)
- **Quellen:** Verweise auf Buch, Arbeitsheft oder Lernzettel – mit markiertem Originaltext und Seitenfoto
- **Erklär-Gans:** optional erklärt eine Gans in Sprechblasen die Themen in einfachen Worten
- **Karteikarten wie bei Anki:** Kartensets im Lernpfad oder als eigenes Paket (z. B. Vokabeln)
  - Richtung und Abfrage (umdrehen oder eintippen mit Zeichenvergleich) pro Set einstellbar
  - Planung mit Nochmal / Schwer / Gut / Einfach

---

## Ordnerstruktur

```
index.html              Einstieg (lädt Bibliotheken + js/app.js)
styles.css              Design (Hell/Dunkel über CSS-Variablen)
sw.js                   Service Worker (Offline-Cache, Update-Hinweis)
version.js              App-Version – bei jeder Änderung erhöhen!
manifest.webmanifest    PWA-Manifest
icons/                  App-Icons (SVG + PNG, inkl. maskable)
vendor/                 markdown-it, DOMPurify, KaTeX (+ woff2-Schriften) – lokal, kein CDN
beispiel.lernpfad.json  Beispielpaket mit allen Aufgabentypen
js/
  app.js                Router, Kopfzeile, Theme, Service Worker, Runden starten/auswerten
  db.js                 IndexedDB (Pakete, Fortschritt, Einstellungen)
  validate.js           strenge Validierung (Lernpaket + Lernstand)
  check.js              Text- und Zahlvergleich, Mischen
  progress.js           Freischaltung, Sterne, Streak, Zusammenführen
  review.js             Leitner-Boxen
  render.js             Markdown + KaTeX + Assets, DOMPurify, SVG-Bereinigung
  session.js            Aufgaben-Runde (Prüfen, Feedback, Wiederholen, Fehler melden)
  importer.js           Import/Export-Abläufe
  transfer.js           Teilen (Web Share API / Capacitor) und Download
  ui.js                 DOM-Helfer, Dialoge, Toasts, Zurück-Taste, Bild-Zoom
  store.js              App-Zustand, Akzentfarbe, Erklär-Gans an/aus
  screens/              Bibliothek, Pfad, Lektion, Ergebnis, Einstellungen, Zusammenfassung, Quellen
  tasks/                ein Modul pro Aufgabentyp (single, multi, truefalse, cloze, input, order, match, flashcard)
tests/                  Unit-Tests (Node) und End-to-End-Test (Playwright)
tools/make_beispiel.py  erzeugt beispiel.lernpfad.json neu
```

---

## Lokal testen

Ein Service Worker funktioniert nur über `http://localhost` oder `https://`, nicht per Doppelklick auf
`index.html` (`file://`). Darum einen kleinen Webserver im App-Ordner starten:

```bash
cd lernpfad
python -m http.server 8080        # bzw. python3 -m http.server 8080
```

Dann im Browser **http://localhost:8080** öffnen. Auf der leeren Startseite gibt es den Button
„Beispielpaket laden“.

> Tipp: Wenn du lokal Dateien änderst, erhöhe `version.js` oder aktiviere in den Chrome-DevTools
> unter *Application → Service Workers* „Update on reload“. Sonst liefert der Service Worker die
> gecachte Version aus.

### Tests

```bash
npm test                 # Unit-Tests (Node ≥ 20): Validator, Antwortprüfung, Leitner, Zusammenführen, SW-Dateiliste
npm i -D playwright && npx playwright install chromium
npm run test:e2e         # End-to-End im echten Chromium (startet einen eigenen Server)
```

Der End-to-End-Test spielt die App komplett durch:
- Import und Ablehnung kaputter Dateien
- alle Aufgabentypen inklusive falscher Antworten, Hinweis, Buch-Symbol und Zurück-Taste
- „Fehler melden“, Sterne, Schnelltest und Wiederholung
- Lernstand-Austausch zwischen zwei Geräten
- Offline-Betrieb und den Update-Hinweis

---

## Auf GitHub Pages veröffentlichen

1. Auf GitHub ein neues Repository anlegen, z. B. `lernpfad`.
2. Den **Inhalt** dieses Ordners hochladen, sodass `index.html` direkt im Repository-Wurzelverzeichnis
   liegt. Das geht über „Add file → Upload files“ oder per Git:
   ```bash
   git init && git add . && git commit -m "Lernpfad"
   git branch -M main
   git remote add origin https://github.com/<dein-name>/lernpfad.git
   git push -u origin main
   ```
   Die Datei `.nojekyll` gehört mit dazu.
3. Im Repository unter **Settings → Pages**: *Source* = „Deploy from a branch“,
   *Branch* = `main`, Ordner `/ (root)`, dann „Save“.
4. Nach ein bis zwei Minuten läuft die App unter `https://<dein-name>.github.io/lernpfad/`.
   Alle Pfade sind relativ, ein Unterordner ist also kein Problem.

### Updates ausrollen

1. Dateien ändern.
2. **`version.js` erhöhen**, z. B. `'1.0.0'` → `'1.0.1'`.
3. Hochladen bzw. pushen.

Beim nächsten Öffnen lädt der Service Worker die neue Version im Hintergrund. Unten erscheint dann
„Neue Version verfügbar – Neu laden“. Die App prüft außerdem bei jedem Zurückkehren in die App und
alle 30 Minuten, ob es ein Update gibt. Solange das nicht bestätigt ist, bleibt der Hinweis bei jedem
Start sichtbar. Die App bleibt also nie unbemerkt auf einer alten Version hängen.

> Wichtig: Ohne Erhöhung von `version.js` erkennt der Service Worker die Änderung nicht.
> Wer eine **neue Datei** hinzufügt, muss sie in `sw.js` in die Liste `FILES` eintragen. `npm test`
> prüft das.

---

## Auf dem Android-Handy installieren

1. Die GitHub-Pages-Adresse in **Chrome** öffnen.
2. Menü **⋮ → „App installieren“**. Bei manchen Versionen heißt der Eintrag „Zum Startbildschirm
   hinzufügen“ → „Installieren“.
3. Lernpfad erscheint wie eine normale App (eigenes Fenster, eigenes Icon) und läuft danach komplett
   offline.

Beim ersten Start fragt die App dauerhaften Speicher an (`navigator.storage.persist()`). Für
installierte Apps gewährt Chrome das in der Regel automatisch.

## Lernstand übertragen (Handy ↔ Tablet)

**Exportieren** über eine der beiden Funktionen:
- *Bibliothek → ⋯ am Paket → „Lernstand speichern“* (ein Paket)
- *Einstellungen → „Alles sichern“* (alle Pakete)

Auf Android öffnet sich das Teilen-Menü, z. B. für Quick Share, Google Drive oder einen Messenger.
Am PC wird die Datei heruntergeladen.

**Importieren** auf dem anderen Gerät: *„+“ → „Datei auswählen“*. Die App erkennt selbst, ob es ein
Lernpaket oder ein Lernstand ist, und führt den Fortschritt zusammen:
- **Lektionen:** Erledigt bleibt erledigt, es zählen die höheren Sterne, ein bestandener Checkpoint
  bleibt bestanden.
- **Wiederholung:** Pro Aufgabe gewinnt der Stand mit dem neueren `updatedAt`.
- **Streak:** Die aktiven Tage beider Geräte werden vereinigt.

Anschließend erscheint eine Zusammenfassung, etwa „3 Lektionen und 12 Wiederholungsstände
übernommen“.

> **Hinweis zu Chrome auf Android:** Das Teilen-Menü von Chrome nimmt nur bestimmte Dateitypen an,
> `.json` gehört nicht dazu. Die App teilt die Datei dann automatisch als Text mit der Endung
> `….json.txt`. Der Import akzeptiert das, denn er erkennt den Inhalt unabhängig von der Endung. In der
> Capacitor-APK gibt es diese Einschränkung nicht. Lehnt das Gerät das Teilen ganz ab, lädt die App die
> Datei stattdessen herunter.

**Paket teilen** (⋯ → „Paket teilen“) verschickt nur das Lernpaket, ohne deinen Fortschritt, z. B. an
Freunde.

---

## Optional: APK mit Capacitor bauen

Der Code braucht dafür keinen Umbau:
- Ohne Service Worker lädt die App ihre Dateien lokal aus der APK.
- Teilen läuft über die nativen Plugins `@capacitor/filesystem` und `@capacitor/share`.

Voraussetzungen sind Node.js, Android Studio (mit Android-SDK) und JDK 17 oder neuer.

```bash
mkdir lernpfad-android && cd lernpfad-android
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/filesystem @capacitor/share
npx cap init Lernpfad de.lernpfad.app --web-dir www

# App-Dateien in www/ kopieren (bei jedem Update wiederholen)
mkdir -p www
cp -r ../lernpfad/{index.html,styles.css,sw.js,version.js,manifest.webmanifest,beispiel.lernpfad.json,js,vendor,icons} www/

npx cap add android
npx cap sync android
npx cap open android      # in Android Studio: Build → Build App Bundle(s) / APK(s) → Build APK(s)
# oder ohne Android Studio-Oberfläche:
cd android && ./gradlew assembleDebug   # → android/app/build/outputs/apk/debug/app-debug.apk
```

Nach Änderungen an der App die Dateien erneut nach `www/` kopieren, `npx cap sync android` ausführen
und neu bauen. Das App-Icon der APK stellst du in Android Studio über *Image Asset* ein (Vorlage:
`icons/icon-maskable-512.png`).

> Ehrlicher Hinweis: Die Capacitor-Weiche ist eingebaut (`js/transfer.js`, `js/app.js`), aber hier
> nicht auf einem echten Gerät getestet, denn in dieser Umgebung gab es kein Android-SDK.
> Falls das Teilen in der APK nicht klappt, ist `shareNative()` in `js/transfer.js` die Stelle dafür.

---

## Bedienung in Kürze

| Bildschirm | Was du dort tust |
|---|---|
| **Bibliothek** | Paket öffnen. „+“ importiert eine Datei oder eingefügten JSON-Text. Das ⋯-Menü bietet: Lernstand speichern, Paket teilen, Fortschritt zurücksetzen, Paket löschen. |
| **Lernpfad** | Knoten antippen. Der aktuelle Knoten pulsiert, erledigte zeigen 1–3 Sterne, Checkpoints sind größer. Oben stehen „Wiederholen (n fällig)“ und „Schnelltest“ (15 zufällige Aufgaben aus allen freigeschalteten Lektionen). |
| **Lektion** | Erst die Zusammenfassung, dann „Das Wichtigste“, dann „Aufgaben starten“. |
| **Aufgaben** | Oben: „X“ zum Abbrechen und das 📖-Symbol für die Zusammenfassung. Unten: „Prüfen“, danach die Feedback-Leiste mit Lösung, Erklärung, 🏳 „Fehler melden“ und „Weiter“. Am PC gehen auch die Tasten Enter, A–F, 1–6, W/F sowie G/N. |
| **Einstellungen** | Design (Hell/Dunkel/System), Erklär-Gans, alle Lektionen freischalten, alles sichern, App-Version. |

**Fehler melden:** Das Fahnen-Symbol in der Feedback-Leiste öffnet ein Textfeld für deine Anmerkung.
Danach kopiert die App diese Angaben in die Zwischenablage, damit du sie zur Korrektur weitergeben
kannst:
- Paket-ID und Version
- Aufgaben-ID
- Aufgabentext
- deine Antwort und die hinterlegte Lösung
- deine Anmerkung

---

## Quellen und Erklär-Gans

**Quellen:** Steht in einer Zusammenfassung ein Chip wie 📖 *Buch S. 42*, öffnet Antippen die Quelle:
- das Seitenfoto mit eingerahmten Bereichen (antippen zum Vergrößern und Zoomen),
- darunter den Originaltext mit `==markierten==` Stellen.

Eine Quelle kann Foto, Text oder beides haben.

**Erklär-Gans:** In den Einstellungen einschalten (Standard: aus). Dann zeigt eine Gans:
- die eigens dafür geschriebenen Abschnitte der Zusammenfassung (`> [!gans] …`),
- Hinweise,
- die Erklärung nach dem Prüfen.

Ist sie aus, sind die Gans-Abschnitte ausgeblendet; die Zusammenfassung ist trotzdem vollständig. Die Gans ist eine eigene Zeichnung (`icons/gans.svg`).

Auf dem Lernpfad steht bei eingeschalteter Gans außerdem eine **3D-Gans** (three.js, `js/gans3d.js`, aus einfachen Formen gebaut) neben der aktuellen Lektion:
- Nach einer abgeschlossenen Lektion watschelt sie zur nächsten.
- Im Stand schaut sie sich um oder pickt.
- three.js wird nur geladen, wenn die Gans eingeschaltet ist.
- Ohne WebGL steht dort die 2D-Gans.
- Bei „Bewegung reduzieren“ springt sie ohne Laufanimation an ihren Platz.

## Karteikarten

Kartensets (`decks`) stehen im Lernpfad oben unter „Karteikarten“. Ein Paket darf auch **nur** aus Kartensets bestehen, z. B. für Vokabeln.

**Pro Set einstellbar:**
- Richtung: Vorderseite → Rückseite, umgekehrt oder beide. Jede Richtung wird getrennt geplant, wie die Rückwärtskarten bei Anki.
- Antwort: **Umdrehen** oder **Eintippen**.
- Neue Karten pro Tag (Standard 20).

Die Einstellungen gelten pro Gerät und wandern mit dem Lernstand mit.

**Eintippen:**
- Die App vergleicht Zeichen für Zeichen (längste gemeinsame Teilfolge, Groß/klein egal).
- Passendes wird grün, Fehlendes rot unterstrichen, Überzähliges rot durchgestrichen. Vergisst man bei „to give up“ das „to“, ist nur „to“ rot.
- Teile in Klammern sind optional; Alternativen kommen über `accept`.
- Karten mit Formeln oder Bildern auf der Antwortseite werden umgedreht statt eingetippt.

**Bewerten:**
- Nach dem Umdrehen oder Prüfen bewertest du mit Nochmal / Schwer / Gut / Einfach. Unter den Knöpfen steht, wann die Karte wiederkommt.
- Beim Eintippen ist die passende Bewertung vorausgewählt: richtig → Gut, fast richtig → Schwer, sonst Nochmal.
- „Nochmal“ bringt die Karte drei Karten später erneut.
- Die Abstände wachsen wie bei Anki (vereinfachtes SM-2 mit Leichtigkeitsfaktor). Für neue Karten gilt: Schwer = 1 Tag, Gut = 2 Tage, Einfach = 4 Tage.

**Außerdem:**
- „Freies Üben“ geht alle Karten durch, ohne die Planung zu verändern.
- Hat ein Paket mehrere Sets, gibt es im Pfad „Alle Sets lernen“: eine Runde mit den fälligen und neuen Karten aus allen Sets, jedes mit seinem eigenen Modus und Tageslimit. Dazu kommt „Alle frei üben“. Über „Richtung“ lässt sich für alle Sets gemeinsam festlegen: wie im Set eingestellt, nur Vorderseite → Rückseite, nur umgekehrt oder beide. Die Wahl wird als `deckPrefs["*"]` gespeichert und wandert mit dem Lernstand mit.
- „Alle Karten“ zeigt die Liste mit Status.
- Tastatur am PC (auch Handy-Tastatur):
  - Das erste Enter prüft bzw. zeigt die Antwort.
  - Erst das zweite Enter übernimmt die vorgeschlagene Bewertung.
  - 1–4 bewertet direkt.

## Logik im Detail

### Freischaltung

Lektionen werden der Reihe nach freigeschaltet. Ein Checkpoint gilt als bestanden, wenn mindestens
`passPercent` % der Aufgaben beim ersten Versuch richtig waren (Standard 80). Erst dann öffnet sich die
nächste Einheit.

### Sterne

| Sterne | Bedingung |
|---|---|
| 3 | alles beim ersten Versuch richtig |
| 2 | ab 80 % beim ersten Versuch richtig |
| 1 | Lektion abgeschlossen |

Bei erneutem Spielen werden bessere Sterne übernommen, schlechtere nicht.

### Falsche Antworten in einer Lektion

Sie kommen am Ende der Lektion noch einmal, bis sie richtig sind.

### Leitner-Wiederholung

- **Box 1:** Hier landet jede falsch beantwortete Aufgabe, egal ob in Lektion, Wiederholung oder
  Schnelltest. Ebenso jede Flashcard einer abgeschlossenen Lektion.
- **Abstände:** Box 1–5 bedeuten 1, 2, 4, 8 und 16 Tage. Eine neu in Box 1 gelegte Aufgabe ist also
  **ab dem nächsten Tag** fällig.
- **Richtig:** eine Box weiter. Wer nach Box 5 noch einmal richtig antwortet, hat die Aufgabe
  gemeistert.
- **Falsch:** zurück in Box 1.
- **Rundengröße:** höchstens 20 Aufgaben, die am längsten fälligen zuerst.

### Streak

Er zählt jeden Tag, an dem eine Lektion, ein Checkpoint-Versuch oder eine Wiederholungsrunde
abgeschlossen wurde. Solange du heute noch nichts gemacht hast, bleibt der Streak von gestern stehen;
die Flamme ist dann blasser.

### Import

- **Strenge Prüfung:** Fehlerhafte Dateien werden nicht importiert. Die App zeigt eine Fehlerliste mit
  Pfadangaben, die sich kopieren lässt, z. B.
  `units[0].lessons[2].tasks[3].answer: Index 4, aber nur 3 Optionen`.
- **Nur Warnungen, kein Import-Stopp:**
  - unbekannte Felder
  - Formelfehler
  - nicht wohlgeformte SVGs
  - externe Bilder
  - rohes HTML
- **Versionen:**
  - Gleiche `id` mit höherer `version`: Das Paket wird aktualisiert, der Fortschritt bleibt für alle IDs
    erhalten, die es weiterhin gibt.
  - Gleiche oder niedrigere Version: Die App fragt nach, ob sie ersetzen soll.

### Sicherheit

- Alles gerenderte HTML läuft durch DOMPurify. Rohes HTML in Markdown wird nicht ausgeführt.
- Aus SVGs werden `<script>`, `foreignObject`, `on*`-Attribute und externe `href`s entfernt.
  Angezeigt werden sie zusätzlich als `<img>`, wo Skripte grundsätzlich nicht laufen.
- Kein `eval`.
- Eine Content-Security-Policy erlaubt nur Dateien der App selbst; Bilder kommen nur aus `data:`-URLs.

### Wo ich die Spezifikation ausgelegt habe

- **Checkpoint mit `"tasks": []`:** Das Beispiel im Format ist eine Abkürzung; es gilt die Regel
  „mindestens 1 Aufgabe“.
- **Lernstand mit gleicher Version und identischem Paketinhalt:** keine Rückfrage, nur der Fortschritt
  wird zusammengeführt. Bei abweichendem Inhalt oder älterer Version fragt die App, ob sie das Paket
  ersetzen soll. Der Fortschritt wird in jedem Fall zusammengeführt.
- **Nicht bestandener Checkpoint:** 0 Sterne und nicht erledigt. Der Bestwert wird trotzdem gespeichert
  und der Versuch zählt für den Streak.
- **Flashcards:** „Nicht gewusst“ zählt wie eine falsche Antwort. Die Karte kommt am Ende der Lektion
  noch einmal und landet in Box 1.
- **Schnelltest:** keine Sterne, kein Streak, falsch beantwortete Aufgaben werden nicht wiederholt,
  wandern aber in die Wiederholung.
- **Wiederholungsrunde:** Falsch beantwortete Aufgaben kommen am Ende der Runde noch einmal. Für die
  Leitner-Box zählt nur die erste Antwort.
- **`cloze` mit `choices`:** Die Antwort-Chips werden immer gemischt, denn sonst stünde die richtige
  Antwort oft an erster Stelle.
- **`match`:**
  - Gleich lautende rechte Seiten sind erlaubt, z. B. bei Kategorien.
  - Gleich lautende linke Seiten sind ein Fehler, weil man sie nicht unterscheiden könnte.
  - `order` und `match` mischen so, dass die Ausgangslage nie schon die Lösung ist.
- **Zahl-Eingabe:** Eine angehängte Einheit, z. B. „4 g“, wird toleriert. Tausendertrennzeichen nicht.

---

## Dateiformate

### Lernpaket (`"format": "lernpfad"`, `formatVersion` 1)

Wie in der Spezifikation beschrieben. `beispiel.lernpfad.json` zeigt alle Aufgabentypen, Formeln, eine
SVG-Grafik, ein PNG, Merke-Boxen, eine Tabelle, einen Codeblock, zwei Checkpoints, Quellen mit einer
(erfundenen) Schulbuchseite sowie Gans-Abschnitte. Neu erzeugen mit:

```bash
python3 tools/make_beispiel.py
```

#### Erweiterungen: Quellen, Markierung, Erklär-Gans

Diese Felder sind optional und abwärtskompatibel; `formatVersion` bleibt 1.

```json
"sources": {
  "buch-s42-arten": {
    "title": "Mathematik 10, S. 42",
    "kind": "buch",
    "text": "… spricht man von ==linearem Wachstum==. …",
    "image": "buch-s42",
    "marks": [{ "x": 6.3, "y": 13.7, "w": 87.4, "h": 12.9 }]
  }
}
```

- **`title`:** Pflicht.
- **`kind`:** eines von `buch`, `arbeitsheft`, `lernzettel`, `mitschrift`, `tafelbild`, `folie`, `sonstiges`. Bestimmt das Symbol.
- **`text`:** Markdown-Auszug aus dem Original; `==…==` markiert Stellen.
- **`image`:** Asset-ID des Seitenfotos.
- **`marks`:** Rechtecke in Prozent der Bildgröße (`x`, `y` = linke obere Ecke). Nur zusammen mit `image`.
- **Verweis im Text:** `[Buch S. 42](quelle:buch-s42-arten)`. Erlaubt in allen Markdown-Feldern.
- **Gans-Abschnitt in `summary`:** ein Zitat, das mit `[!gans]` beginnt:
  ```
  > [!gans]
  > Stell dir vor, …
  ```

Der Validator prüft:
- ob verwiesene Quellen und Bilder existieren,
- ob die Rahmen innerhalb des Bildes liegen.

#### Erweiterung: Kartensets (`decks`)

```json
"decks": [{
  "id": "unit-1", "title": "Unit 1: Growing up",
  "labels": { "front": "Englisch", "back": "Deutsch" },
  "defaults": { "direction": "both", "mode": "type" },
  "cards": [
    { "id": "give-up", "front": "to give up", "back": "aufgeben", "note": "*Don't give up!*" },
    { "id": "take-care", "front": "to take care of", "back": "sich kümmern um",
      "accept": { "back": ["sich kümmern um", "sorgen für"] } }
  ]
}]
```

- **Pflicht:** `id`, `title` und `cards` (mindestens 1). Jede Karte braucht `id`, `front` und `back` (Markdown).
- **Optional am Set:**
  - `description`
  - `labels`: Namen der Seiten
  - `defaults.direction`: `front-back`, `back-front` oder `both`
  - `defaults.mode`: `flip` oder `type`
- **Optional an der Karte:**
  - `accept`: erlaubte Eingaben je Seite
  - `note`: z. B. ein Beispielsatz, wird nach der Antwort gezeigt
  - `hint`
- **`units` entfällt**, wenn das Paket Kartensets enthält und keine Lektionen haben soll.
- **Im Lernstand** stehen die Kartenstände unter `progress.cards`, Schlüssel `"<set-id>/<karten-id>/<f|r>"`, mit `due`, `interval`, `ease`, `reps`, `lapses`, `introduced` und `updatedAt`. Die Set-Einstellungen stehen unter `progress.deckPrefs`. Beim Zusammenführen gewinnt jeweils der neuere `updatedAt`.

### Lernstand (`"format": "lernpfad-stand"`, `formatVersion` 1)

```json
{
  "format": "lernpfad-stand",
  "formatVersion": 1,
  "exportedAt": "2026-11-30T18:00:00.000Z",
  "packages": [
    {
      "package": { "format": "lernpfad", "...": "vollständiges Lernpaket" },
      "progress": {
        "lessons": {
          "<lektions-id>": { "done": true, "stars": 2, "passed": true, "bestPercent": 85.7, "updatedAt": "<ISO-Zeit>" }
        },
        "review": {
          "<aufgaben-id>": { "box": 3, "due": "2026-12-04", "mastered": false, "updatedAt": "<ISO-Zeit>" }
        }
      }
    }
  ],
  "activeDays": ["2026-11-29", "2026-11-30"]
}
```

Die Felder im Einzelnen:
- **`passed`:** nur bei Checkpoints.
- **`bestPercent`:** optional.
- **`mastered`:** optional, Standard `false`.
- **Dateiname:** `<paket-id>_lernstand_<JJJJ-MM-TT>.json` bzw. `lernpfad_alles_<JJJJ-MM-TT>.json`.

---

## Bibliotheken (in `vendor/`, lokal)

| Bibliothek | Version | Lizenz |
|---|---|---|
| [markdown-it](https://github.com/markdown-it/markdown-it) | 14.1.0 | MIT |
| [KaTeX](https://katex.org) | 0.16.22 | MIT; nur die woff2-Schriften sind enthalten, die CSS ist entsprechend gekürzt |
| [DOMPurify](https://github.com/cure53/DOMPurify) | 3.2.6 | Apache-2.0 oder MPL-2.0 |
| [three.js](https://threejs.org) | 0.170.0 | MIT (nur für die 3D-Gans) |

Die Lizenztexte liegen in `vendor/LICENSE.*`.
