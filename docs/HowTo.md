# HowTo: NPC-Prototypes und Tokens

Anleitung für Gamemaster, um schnell NPCs (z. B. Ganger, Konzernsicherheit) aus Vorlagen zu erzeugen, ohne jeden Charakter neu anzulegen.

## Konzept

- **Prototype (Template):** Ein Actor, der einmal vollständig gebaut wird (Attribute, Skills, Cyberware, Ausrüstung).
- **Token:** Beim Ziehen auf die Karte entsteht eine eigene Kopie der Daten. Schaden an einem Token trifft weder andere Tokens noch den Prototype.
- **Zufallsbild:** Foundry wählt pro Token ein zufälliges Bild aus einem Ordner (Wildcard).

## 1. Bilder ablegen

Bilder gehören **nicht** in den Systemordner, sondern in die Foundry-Userdata. Dort überstehen sie Systemupdates und gelten für alle Welten und Runs.

```
FoundryVTT/Data/assets/sr3e/npcs/<archetyp>/
```

Beispiel:

```
assets/sr3e/npcs/gang/
    ork01-Token.png
    ork01-Profile.png
    human02-Token.png
    human02-Profile.png
```

Regeln:

- Dateiname endet auf `Token` (Token-Bild) oder `Profile` (Artwork).
- Jede Datei braucht einen eigenen Namen vor `Token`/`Profile`. Mehrere Dateien mit exakt gleichem Namen sind nicht möglich.
- Ein Unterordner pro Archetyp (`gang`, `cop`, `decker`, ...).
- Groß- und Kleinschreibung zählt (`Token` ist nicht `token`).
- Ein einheitliches Format pro Ordner (hier PNG).

## 2. Prototype-Actor anlegen

1. Actor vom Typ Character anlegen und vollständig ausstatten.
2. **Profilbild:** Auf das Actor-Bild im Sheet klicken und ein `...Profile.png` wählen. Das Artwork bleibt für alle Tokens dieses Prototypes gleich.
3. Den Actor in ein **Compendium** legen, damit er run-übergreifend nutzbar ist:
   - Mitgeliefert: Pack im System (schreibgeschützt).
   - Eigene Archetypen: Welt-Compendium oder Modul.
   - Import: Rechtsklick auf den Eintrag im Compendium, dann **Import**.

## 3. Prototype Token konfigurieren

Im Sheet-Header den Button **Prototype Token** öffnen.

**Reiter Identity**

- **Link Actor Data** ausschalten. Das ist entscheidend: Nur so hat jedes Token eigene Daten.
- Name, z. B. „Ganger“.
- Display Name nach Wunsch, z. B. „Hovered by Owner“, damit Spieler Namen nicht sehen.
- Disposition, z. B. Hostile.

**Reiter Appearance**

- Bildpfad mit Sternchen eintragen:
  ```
  assets/sr3e/npcs/gang/*Token.png
  ```
- **Randomize Wildcard Images** aktivieren.
- Pfad ohne führenden Slash und ohne `Data/`.
- Mit **Save** bestätigen.

## 4. Token platzieren

- Den Prototype aus der Actor-Liste oder aus dem Compendium auf die Karte ziehen.
- Jedes Token erhält ein zufälliges Bild und eigene Daten.
- Bereits platzierte Tokens behalten ihr Bild. Für ein neues Zufallsbild das Token neu ziehen.
- Nie mit einem verknüpften Token am Prototype selbst spielen, sonst geht der Schaden aufs Original.

## 5. Wiederkehrende NPCs

Wird ein Token wichtig, den Prototype als eigenen Actor in die Welt importieren (Rechtsklick im Compendium, **Import**) und dort individuell anpassen.

## 6. Zufallsnamen und Merkmale

Rollable Tables im Compendium (Namen, Haarfarbe, usw.) werden derzeit manuell gewürfelt und beim Token eingetragen.

## 7. NPCs einer Szene verwalten

Im Spielleiter-Bogen zeigt der Reiter **Szenen-NPCs** die Character-Tokens der geöffneten Szene, deren Actor keinen Spielerbesitzer hat. Tokens mit Spielerbesitz fehlen auch dann, wenn sie einen NPC darstellen. Andere Actor-Typen werden nicht angezeigt.

Geistigen, körperlichen und überzähligen Schaden kannst du direkt als Anzahl Schadenskästchen eingeben. Um bei überzähligem Schaden einen der beiden Zustandsmonitore zu heilen, setze zuerst den überzähligen Schaden auf 0. Aktive Statuseffekte stehen in der Zeile; über **Statuseffekte** lassen sie sich setzen und entfernen.

Neben dem NPC-Namen zentriert das Fadenkreuz die Karte auf dem Token und pingt es nur für dich an. Das Megafon pingt für alle auf der Szene; bei versteckten Tokens erscheint vorher eine Warnung, weil der Ping die Position verraten kann.

Bei unverknüpften Tokens betreffen Änderungen nur das jeweilige Token. Verknüpfte Tokens teilen dagegen die Actor-Daten und damit auch Schaden und Status.

## Fehlersuche

| Problem | Lösung |
|---|---|
| Immer dasselbe Bild | Muster ohne `*`, gleiche Dateinamen oder **Randomize Wildcard Images** nicht aktiv. |
| Neues Muster greift nicht | Token neu auf die Karte ziehen, bestehende behalten ihr Bild. |
| Schaden trifft alle Tokens | **Link Actor Data** ist noch aktiv. |
| Bildliste prüfen | In der Konsole (F12): `await game.actors.getName("Ganger").getTokenImages()` |
