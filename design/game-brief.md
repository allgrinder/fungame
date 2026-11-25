# Game Brief: Saint-Lô 1944

## In your words
Meine Idee ist ein Strategiespiel. Nicht rundenbasiert sondern in Echtzeit. Das Setting ist aus der Vogelperpsektive und zeigt eine Karte relativ deatliert im zweiten Weltkrieg setting.

Auf der Karte gibt es feste Punkte die durch die eigenen Einheiten eingenommen und vertedigt werden müssen aber auch durch den Feind überneommen und verteidgt werden.
Beide Spiele bekommen nachschub und müssen schlauf die einheiten über feste Verbidnungswege delegieren. Vom Prinzip nichts neues sowas eine MIschung aus Galcon
und Company of Heros.

Wichtig ist mir die Grafik. Es soll brutal gut ausehen und ein bisschen wie aaa titel. Der Gegner ist immer der COmputer.Belnder darfst du nutzen aber auch fertige grafiken bei Bedarf holen.

Überlege dir auch wie man das schön realitisch hinbekommt auch die kämpfe und vergleiche dafür wie es früher wirklich war. WIchtig nochmals ist die natürlich und echte landkarte.

1. Seite: Wählbar, mit Alliierten als Standard, Erstmal nur eine Seite
2. Kamera: schräg 50–60°, drehbar, zoombar — Einverstanden
3. Steuerung: Die Mischung aus Abschnitt 2 (Galcon-Anteile + CoH-Eingriffe) — Hört sich gut an
4. Karte: Saint-Lô — Reicht fürs erste

**Pitch:** Normandie, Juli 1944: Du führst US-Truppen über das echte Straßennetz vor Saint-Lô, nimmst Dörfer, Kreuzungen und Höhen und schneidest den Deutschen den Nachschub ab, bevor sie dich einkesseln.

**Genre:** real-time tactics (Galcon × Company of Heroes)

**Controls:** Maus: Knoten klicken → Ziel klicken; Anteil 25/50/75/100 % (Mausrad / 1-4). Rechtsklick abbrechen. WASD/Randscroll, Q/E drehen, Mausrad zoomen. A Artillerie, N Nebel, Leertaste Pause. *(guessed)*

**Question:** Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?

**Hooks:** Echte Landschaft/echte Höhen; Nachschub & Einkesselung entlang der Straßen; Suppression, Heckendeckung, Panzerung nach Winkel.

**Intent:**

## Look and references
- Look: Realistisches 3D (WebGL). Echte Höhen (Copernicus DEM 30 m), Sommergrün/Ocker-Felder, dunkle Heckenwälle, graue Natursteinhäuser mit Schieferdach, tiefstehende Sonne mit weichen Schatten, Dunst, leicht entsättigtes Grading mit warmen Lichtern. Signature: Rauch, Leuchtspur und bleibende Krater. Jede Einheit eigenes 3D-Modell (Sherman, Panzer IV, MG-Trupp, Schützen). Every figure drawn, no emoji, no plain circles.
- References: Company of Heroes (Deckung, Suppression, Schlachtfeld-Look), Galcon (Anteile senden), Saving Private Ryan / Band of Brothers (Grading).
- View: 3D · Camera: schräg 50–60°, schwenken, drehen, zoomen.

## First minute
Kamerafahrt über die Hecken auf das US-Startdorf, kurzer Hinweis. Spieler klickt sein Dorf, dann die nahe Kreuzung: ein Trupp fährt los und nimmt sie ein (Fahne wechselt). Die zweite Sendung trifft an einer Hecke auf ein deutsches MG und wird niedergehalten — erst ein Sherman bricht die Stellung. *(inferred (strong))*

## Challenge
Ab ca. Minute 2 greifen die Deutschen die Kreuzung an; ab Minute 4 kommt ein Panzer IV (frontal stark, Flanke verwundbar). Verliert man die Vire-Brücke, ist der Nachschub abgeschnitten. *(guessed)*

## Core loop
- Nachschub läuft am eigenen Kartenrand ein, mehr pro verbundenem gehaltenem Knoten.
- Anteile über Straßen zu Knoten schicken; dort kämpfen die Einheiten autonom (Deckung, Suppression).
- Eingenommener Knoten bringt Nachschub/Sicht; abgeschnittener Knoten verliert Moral und Munition.
- Bis eine Seite ihr HQ oder alle Knoten verliert.

## Goal & fail state
- Sieg: deutsches HQ (Saint-Lô) einnehmen oder alle Knoten halten. *(guessed)*
- Niederlage: eigenes HQ fällt oder alle Knoten verloren.

## Features
- [x] Echtes Höhenmodell nördlich von Saint-Lô (Vire-Tal, Höhenzüge)
- [x] Straßen/Hecken/Dörfer aus OSM (Fallback: handgezeichnet, gekennzeichnet)
- [x] 6–8 Knoten auf dem Straßennetz, Einnahme, Nachschub, Einkesselung
- [x] 3 Einheitentypen je Seite (Schützen, MG, Panzer) mit eigenen Modellen
- [x] Gefechte: Deckung, Suppression, Winkelpanzerung, sichtbare Verluste
- [x] KI-Gegner, der Knoten bewertet und angreift/verteidigt
- [x] Artillerie & Nebel auf Abklingzeit
- [x] Grafik: Schatten, Dunst, Rauch/Feuer, Leuchtspur, Krater

## Your systems
- Nachschub über feste Verbindungswege · in the slice
- Feste Punkte einnehmen und verteidigen · in the slice
- Realistische Kämpfe · in the slice
- Computergegner · in the slice
- Spielbare Deutsche · later

## Keep
-

## Avoid
- rundenbasiert
- verfassungsfeindliche Symbole (nur Balkenkreuz)
- Company of Heroes' / Galcon's Grafiken, Namen oder UI kopiert

## Out of scope
- spielbare deutsche Seite: grow it
- weitere Karten (Ardennen, Arnheim): grow it
- Mehrspieler: needs a server
- Nebel des Krieges / Aufklärung: change it after play

## Build order
1. Ausschnitt: Gelände, Knoten, Nachschub, 3 Einheiten je Seite, Gefechte, KI, Sieg/Niederlage
2. Grafik-Feinschliff und Sound
3. Größere Karte, Artillerie/Luft ausbauen

---
**Kill condition:** Wenn das Verteilen nach zwei Tuning-Runden keine echten Entscheidungen erzeugt.

**Who it's for / what they feel:** WW2-Strategiefans, die Kommandogefühl ohne Mikromanagement wollen.

**Games you love / don't:** Company of Heroes (Gefechte), Galcon (Verteilen).
