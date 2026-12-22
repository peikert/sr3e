# SR3E – Entwicklungsstand

Diese Übersicht fasst umgesetzte Funktionen und bekannte offene Arbeiten rund um das SR3E-System und die zugehörigen Werkzeuge zusammen. „Umgesetzt“ bedeutet nicht automatisch, dass jede Regel bereits vollständig automatisiert oder am Spieltisch getestet ist; Einschränkungen sind entsprechend vermerkt.

## Umgesetzt

### SR3E-System für Foundry VTT

- **Charaktere und Bögen**
  - Charaktere können unabhängig von den Erschaffungsregeln frei bearbeitet werden.
  - Geführte Charaktererschaffung mit Prioritäten, Metatyp- und Magieauswahl sowie Verwaltung von Attributs- und Fertigkeitspunkten.
  - Charakterbogen mit konfigurierbaren Bereichen, überarbeitetem Layout und angepassten Farben und Kontrasten.
  - Charakterbild und Tokenbild lassen sich direkt auswählen.
  - NPC können als Connections verknüpft werden.
  - Connection drag and drop.
  - Notizfelder sind verfügbar.
  - Druckansicht für Runner und Charaktere.
- **Attribute, Fertigkeiten und Ausrüstung**
  - Würfelpools inklusive Karma-Pool-Verwaltung, Zurückgeben einzelner Karma-Würfel und Zurücksetzen ausgewählter Pools.
  - Fertigkeiten, Spezialisierungen, Skills für Items und Zauber sowie Verbindungen.
  - Cyberware, Bioware, Rüstung, Waffen, Munition und weitere Ausrüstung als Foundry-Objekte.
  - Bioware mit Bio-Index.
  - Tragkraft wird berechnet und angezeigt.
  - Gegenstände lassen sich per Drag & Drop, Suchfeld oder durch die Spielleitung in Charakterbögen übernehmen.
  - Waffen- und Munitionsfunktionen, darunter Feuermodi, Munitionstypen und Waffen-Makros für die Hotbar.
- **Karma und Finanzen**
  - Karma ausgeben und verteilen sowie Karma-Pool-Würfel verbrennen.
  - Einkäufe, Schulden, Zinsen, wiederkehrende Zahlungen und Transaktionen verwalten.
  - Credit-Stick-Transfers mit Bestätigung im Chat.
  - Je nach Vorgang sind Zustimmung oder manuelle Schritte durch Spielende bzw. Spielleitung erforderlich.
- **Kampf und Proben**
  - Combat Tracker für Spielleitung und Spielende; Spielende können ihren Zug beenden.
  - Bewegungsbegrenzung im Kampf sowie überarbeitete Schadensanzeige.
  - Geführte Abläufe für vergleichende Proben, Verteidigung und Schadenswiderstand; Schadensberechnung und -anwendung.
  - Karma-Neuwürfe und Poolverwaltung im Probenablauf.
  - Reichweiten- und Rückstoßmodifikatoren für passende Angriffe.
  - Schadenswiderstand mit Rüstung, Munition und Feuermodi sowie Aufstufung durch Netto-Erfolge.
  - Spielleitung kann offene und geheime Fertigkeitsproben anfordern und für Spielende würfeln.
- **Magie**
  - Zauber und Adeptenkräfte als Objekte; Zauberentzug ist integriert.
  - Spruchabwehr und Abschirmung können zugeteilt und verwaltet werden. Probe, Würfelverbrauch und Ablauf am Ende der Handlung benötigen teilweise weiterhin manuelle Schritte; siehe [Notes.md](./Notes.md).
- **Matrix**
  - Matrix-Hosts, Ressourcen, Runs, Navigation und Matrix-Szeneneditor.
  - Hosts und Verbindungen können vorbereitet und für einen Run freigegeben werden; Matrixkarten lassen sich mit Szenen synchronisieren.
  - Matrixdeck-Konsole mit Programmverwaltung und Vorbereitung von Systemoperationen.
  - Persona- und Hostdarstellung einschließlich Datenverbindungen auf der Szene.
  - Die Regelunterstützung ist teilweise automatisiert. Sicherheitsproben, Erfolgsvergleiche und Operationsfolgen werden nicht durchgehend automatisch abgewickelt; Einzelheiten stehen in [Notes.md](./Notes.md).
- **Spielwelt und Spielleitung**
  - Interaktive Seattle-Karte mit importierten POIs und Navigationsmenü.
  - Journal-Einträge für NPCs, Orte, Hausregeln und weitere Inhalte.
  - Token-Bibliothek und NPC-Token-Vorlagen.
  - NPC-Charaktere können mit zufälliger Prioritätenvergabe erstellt werden.
  - Eigene Fahrzeugbögen und Garage mit Zustandsmonitor und Rigger-Aktionen; Fahrproben sind verfügbar. Fahrzeugangriffe und Schadenszuordnung sind noch zu prüfen (siehe offene Punkte).
  - Geister und Critter: Charaktere können als Metamensch, Critter oder Geist geführt werden; passende Details und Kräfte lassen sich im Bogen verwalten.
  - Beute von Tokens: Die Spielleitung kann Token zur Plünderung freigeben. Spielende können Gegenstände zwischen dem freigegebenen Token und ihrem eigenen Inventar übertragen.
  - Loot-Boxen: Die Spielleitung kann gemeinsame Beute-Actors erstellen, den Zugriff für Spielende festlegen und Einladungen im Chat verschicken.
  - Credits können zwischen Tokens und Spielern übertragen werden.
  - Schulden und Darlehn können angelegt werden.
  - Credsticks können wie Ojekte behandelt werden.
  - Zufallsinventar: Inventarprofile aus den Würfeltabellen des SR3 Compendiums erzeugen passende Gegenstände oder Geldbeträge; vorhandene Einträge werden berücksichtigt.
  - Spielleitungswerkzeuge für Zeitverwaltung, Würfelproben und Pools sowie ein News-/Broadcast-Werkzeug.
- **Effekte und Anzeige**
  - Active Effects lassen sich bearbeiten und einsehen.
  - Systemskalierung, Farben, Schrift und Fokusverhalten können angepasst werden.
  - Gesundheitsstrafen und visuelle Zustandsanzeigen unterstützen die Verwaltung von Charakteren.
  - Einführender Systemleitfaden.
  - Bei der anzeige von den würfel im Chat wäre es gut wenn man die pool würfel mit einer leichten hintergrundfarbe versehen könnte damit man pool und skill würfel besser unterscheiden kann.
### SR3 Compendium

Das Compendium-Projekt wandelt eine Obsidian-Sammlung für Shadowrun 3 in ein installierbares Foundry-VTT-Modul um.

- Obsidian-Notizen als Journal-Kompendium importieren.
- Kompendien für Items, Metatypen, Fertigkeiten, Zauber, Adeptenkräfte, Matrixprogramme und weitere Regeln erstellen.
- Fahrzeuge und Drohnen als Actors importieren.
- Markdown-Tabellen in Würfeltabellen und Zufallsinventarprofile umwandeln.
- Bilder, stabile `poi_id`-Verknüpfungen, Ordnerstrukturen und vorhandenes Material unterstützen.
- Makro zum Kopieren von Items aus Kompendium-Unterordnern sowie Build-, Watch-, Distributions- und Installationsbefehle.

### Weitere Werkzeuge

- **Background Adjustment:** Foundry-Modul zur szenenweisen Anpassung von Helligkeit, Kontrast, Sättigung und Transparenz.
- **Universal Token Generator:** Lokale Windows-Anwendung auf Basis von Python und PySide6 zum Erstellen runder Charakter-Tokens. Unterstützt Dateiimport und Drag & Drop, automatische und manuelle Bildausschnitte, Rahmenvarianten, Stapelverarbeitung, Galerie und portable Builds. Bildverarbeitung und Inferenz laufen lokal.

## Offen und zu prüfen

### Kampf, Munition und Fahrzeuge

- Vollständigen Ablauf eines Waffenangriffs gegen ein Fahrzeug testen.
- Prüfen, ob beim Widerstand eines Fahrzeugs dessen Body statt der Charakter-Konstitution verwendet wird.
- Prüfen, ob Fahrzeugschaden im Fahrzeug-Zustandsmonitor statt in `system.health` landet.
- Regelverhalten und Tests für Sondermunition und Ziele vervollständigen:
  - Explosivgeschosse: Fehlzündung, wenn alle Würfel der Angriffsprobe eine 1 zeigen.
  - Barrieren: Explosiv (doppelter Barrieren-TN, halbe Schadensstufe), Flechette (doppelte Barrierenstufe) und APDS (halbe Barrierenstufe).
  - Gelmunition: aufhaltende Wirkung mit TN in Höhe des vollen Powerniveaus.
  - Dermalpanzerung gegen den Flechette-Schadensstufen-Bonus.
  - Flechette gegen Fahrzeuge: Verdoppelung der Fahrzeugpanzerung.
  - Hohlspitz: prüfen, ob Ballistik- und Stoßpanzerung nur bei gepanzerten Zielen addiert werden.
- Nach dem Combat-Refactor den TypeScript- und Teststatus prüfen; veralteten Code in `procedures/resistanceSetup.ts` mit `orchestration/resistanceHandler.ts` zusammenführen oder entfernen.

### Matrix und Regelautomatisierung

- Matrix-Regeln am Spieltisch testen und verbleibende manuelle Schritte dokumentieren.
- Sicherheitsproben, Erfolgsvergleiche und Operationsfolgen gegebenenfalls weiter automatisieren.

### Sonstige offene Punkte

- Statistiken ergänzen.
- Verhalten beim Skill-Katalog-Import klären, wenn referenzierte Fertigkeiten fehlen.
- Status und Regelumsetzung von Schadenskompensator, Dermalpanzerung, Reflexbooster, Smartgun und Thraumerdämpfer prüfen.
- Sichtbarkeit von Würfelergebnissen (öffentlich oder privat) klären.
- Um Charakter zwischen runs zu verschieben : Character Backup und Export. Character Import prüfen. Was passiert mit fehlenden Items, Links und Abhängigkeiten?



Credstick duplizieren sich immer noch wenn man sie zwichen Tokens oder Loot-Kisten verschiebt.