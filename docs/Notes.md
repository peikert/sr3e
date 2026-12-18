


npm run build

## Runner drucken

Im Drei-Punkte-Menü des Charakterbogens **Druckansicht** wählen und in der Vorschau **Drucken / als PDF speichern** anklicken. Mit **Tokenbild drucken** kann das Tokenbild oben auf der ersten Seite ergänzt werden; standardmäßig bleibt es ausgeschaltet. Falls der Foundry-Client keinen Druckdialog öffnet, **HTML herunterladen** wählen und die Datei zum Drucken oder PDF-Speichern in einem Browser öffnen. Das Tokenbild in der HTML-Datei verweist auf die ursprüngliche Bilddatei und benötigt beim Öffnen Zugriff darauf. Die schwarz-weiße Ansicht enthält den aktuellen gespeicherten Stand aller Charakterbereiche, auch ausgeblendeter Reiter. Schäden, verfügbare Pools und Munition entsprechen dem Stand beim Öffnen; für einen neueren Stand die Vorschau erneut öffnen. Änderungen auf Papier werden nicht zurückgeschrieben.

Fertigkeiten beginnen auf einer neuen Seite; weitere Bereiche fließen nach verfügbarem Platz. Connections zeigen nur Name und Stufe. Das direkt verknüpfte Runner-Journal sowie Garagenfahrzeuge werden nur bei ausreichender Berechtigung einbezogen. Fehlende oder nicht zugängliche Inhalte und nichttextuelle Journal-Seiten werden gekennzeichnet. Die Vorschau gibt Journaltexte, aber keine Bilder oder andere Medien aus.

Waffen und Munition zeigen kompakt die gespeicherten Spielwerte, darunter Schaden, Feuermodi, vorhandene Reichweiten und den Füllstand geladener Magazine. Nicht eingetragene Reichweiten werden nicht berechnet; eine fehlende verknüpfte Munition wird gekennzeichnet.

## Matrixdeck-Konsole

- Im Matrix-Reiter des Charakterbogens öffnet das Bildschirm-Symbol das verschiebbare Deckfenster. Zum Würfeln muss der Charakterbogen geöffnet und das betreffende Deck eingestöpselt sein.
- Programmen wird im jeweiligen Programmbogen eine Größe in Mp gegeben. Im Deckfenster können nicht zugeordnete Programme auf der Speicherbank abgelegt und von dort in den Aktivspeicher geladen werden. Die Anzeige zählt nur Programme, keine gespeicherten Dateien. Größen- oder Kapazitätsänderungen können nachträglich eine Überbelegung verursachen; diese wird angezeigt.
- Das Laden und Entladen aktualisiert den Status sofort. Die Spielleitung verwaltet die tatsächliche Ladezeit und die Handlung für den Speicheraustausch manuell.
- Für eine Systemoperation werden Computerfertigkeit, gegebenenfalls Spezialisierung, Subsystemstufe und optional ein aktives Utility gewählt. Der zugehörige Mindestwurfmodifikator wird aus dem Programmbogen übernommen. Spezialfälle und weitere Modifikatoren werden mit der Spielleitung festgelegt.
- Die Probe wird im vorhandenen Probeneditor durchgeführt. Der Hackingpool wird angeboten; der Editor berücksichtigt die Handlungskosten. Sicherheitsprobe, Erfolgsvergleich, Sicherheitskonto und Operationsfolgen werden nicht automatisch abgewickelt.

### Hostziele und Matrix-Szene

- Im Cyberdeck-Bogen unter „Persona“ ein eigenes Persona-Bild auswählen. Bei einem Deck auf einem Welt-Charakter erstellt „Persona-Token auf Szene erstellen“ ein mit dem Charakter verknüpftes Token in der Mitte der geöffneten Szene. Ohne Persona-Bild wird das Charakterbild verwendet. Das Token kann frei mit den normalen Token-Werkzeugen bewegt werden und wird bei Hostwechseln nicht verschoben. Auf einer dem Run zugeordneten Matrix-Szene verbindet ein andersfarbiges Datenband die sichtbare Persona automatisch mit ihrem aktuellen, freigegebenen Host; beim erfolgreichen Hostwechsel wechselt das Band das Ziel. Vor dem Login oder ohne sichtbares Host-Token erscheint kein Band. Die Verbindung ist für Betrachter der Szene sichtbar, wenn beide Tokens sichtbar sind; die aktuelle Spielleitung synchronisiert sie. Eine spätere Änderung des Persona-Bildes gilt für neu erstellte Tokens. Zum Erstellen und Bewegen gelten die Foundry-Berechtigungen.
- **Matrix-Szeneneditor:** Als Spielleitung eine Szene öffnen, in der Szenensteuerung „Matrix-Szeneneditor“ und dann „Matrix-Aktionen“ wählen. Mit Rechtsklick auf eine freie Stelle das Menü zum Platzieren eines neuen oder vorhandenen Hosts oder einer Ressource öffnen; anschließend den Menüpunkt mit Linksklick auswählen. Ressourcen gehören jeweils zu einem Host und sind zunächst verborgen. Vorbereitete Positionen und Verbindungen können schon vor einem Run angelegt werden; das Layout liegt in einem GM-privaten Journaleintrag, nicht als verdeckte Szenentokens.
- Mit Rechtsklick auf einen Host das Aktionsmenü öffnen und „Hosts verbinden“ auswählen. Anschließend den Zielhost mit Linksklick bestätigen; Rechtsklick bricht die Zielauswahl ab. Ein Pfeil kennzeichnet die Richtung. Mit Rechtsklick auf ein Datenband öffnet sich dessen Menü zum Freigeben oder Entfernen. Hosts und Ressourcen werden im Aktionen-Werkzeug per Linksklick gezogen; währenddessen folgen Symbol, Beschriftung und Verbindungen der Maus. Auf freier Fläche mit links ziehen, um mehrere Symbole mit einem Auswahlrahmen zu markieren; Shift fügt der Auswahl weitere Symbole hinzu. Rechtsklick auf eine Mehrfachauswahl bietet Gruppenaktionen zum Löschen aus dieser Szene sowie zum Freigeben oder Verbergen von Hosts und Ressourcen; einzelne Symbole haben keine Löschaktion. Löschen entfernt nur ihre Platzierungen aus dieser Szene, nicht die Host-/Ressourcendaten. Hostfreigaben gelten für den Run; Ressourcen-Sichtbarkeit wird am gemeinsam genutzten Host gespeichert und wirkt daher auch in anderen Szenen. Verborgene Hosts können nicht verborgen werden, solange ein Decker dort ist. Per Doppelklick oder über das Hostmenü lässt sich der Host im Manager bearbeiten. Bestehende Hostdaten können weltweit in mehreren Szenen verwendet werden; Änderungen an ihren Verbindungen wirken sich auf alle Verwendungen aus.
- „Run zuordnen oder erstellen“ verbindet die vorbereitete Szene mit einem aktiven Run oder erstellt einen neuen Run aus den platzierten Hosts. Über das Hostmenü kann der Host freigegeben werden; über das Menü eines Datenbands die Verbindung. Dazu müssen beide Hosts vorher freigegeben sein. Das Menü einer Ressource schaltet deren Sichtbarkeit um. Ein leerer Kreis am Symbol kennzeichnet im Editor ein verborgenes Element, ein ausgefüllter Kreis ein freigegebenes; graue Datenbänder sind verborgen, grüne freigegeben. Sichtbare Ressourcen setzen einen freigegebenen Host voraus.
- Nur freigegebene Hosts, sichtbare Ressourcen und freigegebene Verbindungen werden in die öffentliche Szene übertragen. Für editorverwaltete Karten Positionen im Matrix-Werkzeug ändern: Eine Synchronisierung stellt die gespeicherten Editorpositionen wieder her. Die Szene kann über „Run zuordnen oder erstellen“ einem anderen aktiven oder neuen Run zugeordnet werden, auch wenn der alte Run gelöscht wurde. Nach Bestätigung werden dessen Matrix-Host-, Ressourcen- und Persona-Tokens aus dieser Szene gelöscht; das Layout und der alte Run bleiben erhalten. Freigaben lassen sich im Editor nur hinzufügen; Charakterzuordnung und Wechselbestätigung erfolgen weiterhin im Host-Manager.
- Die Spielleitung erstellt im Matrix-Host-Manager Hosts und speichert deren gerichtete Verbindungen im Host-Bereich. Im Run-Bereich legt sie einen Run an und gibt unter „Matrix-Navigation“ zuerst Hosts und anschließend deren vorhandene Verbindungen für die gesamte Gruppe frei. Eine Verbindung A → B erlaubt nicht automatisch B → A.
- Hosts sind Item-Dokumente mit eigenem Host-Bogen und werden im Item-Ordner „Matrix“ angelegt. Beim Start verschiebt die aktive Spielleitung bestehende Hosts aus dem obersten Item-Verzeichnis dorthin; bereits einsortierte Hosts bleiben in ihren Ordnern. Grids und Runs liegen in Journaleinträgen, Ressourcen in ihren Hosts.
- Dort wird jeder Charakter mit einem freigegebenen Einstiegshost zum Run hinzugefügt. Seine Position ist unabhängig von der der anderen Decker. Der bisherige „Aktueller Host“-Wähler des Managers steuert weiterhin die GM-Ansicht und verschiebt keinen Decker.
- Im Run unter „Matrix-Navigation“ auf „Matrixkarte auf dieser Szene synchronisieren“ klicken. Für platzierte Hosts entstehen Icons für die nicht verborgenen Netzwerkknoten. Linien verbinden freigegebene Hosts, jeden Host mit seinen sichtbaren Ressourcen sowie sichtbar verbundene Ressourcen. Die Symbole lassen sich im Aktionen-Werkzeug per Linksklick ziehen; die Linien folgen ihnen. Die Sichtbarkeit der Ressourcen wird im Host-Bereich geändert und anschließend gespeichert.
- Das privat installierte Tokenpaket unter `systems/sr3e/textures/matrix/private-pack` wird automatisch als Standard verwendet, wenn alle benötigten Dateien vorhanden sind. Andernfalls wird das Paket unter `assets/sr3e/matrix_token` gesucht und zuletzt auf die mitgelieferten SVGs zurückgegriffen. Ein explizit gespeicherter Ordner beziehungsweise ein explizit leeres Feld unter „Matrix-Navigation“ hat Vorrang vor der automatischen Auswahl. Bestehende Szenentokens nach einer Umstellung über „Matrixkarte auf dieser Szene synchronisieren“ aktualisieren. Für Hosts und Ressourcen können im Host-Bereich unter „Token-Bild“ individuelle Bilder ausgewählt werden; anschließend den Host speichern. Das private Paket wird nicht über Git verteilt. System-Updates können den privaten Systemordner ersetzen; die Kopie unter `assets` und das Foundry-Datenverzeichnis separat sichern.
- Individuell im Manager ausgewählte Bilder werden auf bestehende Kartentokens übertragen. Direkt im Token konfigurierte Bilder bleiben erhalten, solange kein individuelles Bild im Manager festgelegt ist. Bereits vorhandene Tokens mit mitgelieferten Standard-Icons werden auf die Paket-Standards umgestellt. Die Matrixkarte verarbeitet vorhandene Hintergrundbilder nicht und zeichnet Ressourcen nur zur Darstellung.
-
- Im Deckfenster wählt der Spieler einen direkt erreichbaren Host oder übernimmt ein mit T anvisiertes Host-Token. Er bereitet die Einloggen-Probe vor und beantragt anschließend den Wechsel. Die Spielleitung prüft Probe und Sicherheitsprobe und bestätigt oder lehnt den Antrag im Manager ab. Erst die Bestätigung ändert den gespeicherten Standort; eventuell vorhandene Persona-Tokens werden zum Ziel bewegt.
- Der Mindestwurf wird weiterhin manuell eingegeben; Hostwerte, Sicherheitskonto und verdeckte Netzwerkdaten werden nicht automatisch an Spieler übertragen. Andere Operationen beziehen sich im Probeneditor auf den aktuellen Host. Die sichtbare Tokenposition ist nur eine Darstellung; der Standort im Run ist maßgeblich.
- Wenn ein Persona-Token existiert, muss sein Zielhost auf derselben Szene platziert sein. Ist das beim Bestätigen nicht der Fall, ist der Standort trotzdem gespeichert; nach Platzierung des Host-Tokens lässt sich die Persona-Position im Manager synchronisieren. Tokens werden beim Abschluss des Runs nicht automatisch gelöscht.
- Änderungen an gespeicherten Hostverbindungen können freigegebene Verbindungen ungültig machen. Bei Problemen nach einem unterbrochenen Dokument-Update stehen im Manager Funktionen zur erneuten Synchronisierung der Spieleransichten und Persona-Positionen bereit. Zum Run hinzufügen lassen sich Welt-Charaktere.

Version 
package.json



## Dice Pools Settings
- Öffne den GM-Screen (Actor-Sheet vom Typ GameMasterScreen), der die Svelte-App lädt: GameMasterScreenSheet.ts.
- Wechsle im oberen Reiter von Karma auf Dice Pools: GameMasterScreenApp.svelte:20.
- In der Tabelle siehst du pro Charakter die Pools inkl. athletics und social: PoolManager.svelte:52.
- Aktiviere pro Pool den Switch in der Zeile des Charakters. Anzeige ist (verfügbar/max), bei nicht vorhandenem Pool steht (-): PoolRow.svelte:118.
- Klicke Refresh Selected, um nur die ausgewählten Pools zurückzusetzen (spent = 0): PoolRow.svelte:78.

## Spruchabwehr und Abschirmung
- Öffne den Charakterbogen des verteidigenden Magiers und wechsle zum Reiter **Grimoire**. Oben neben der Zauberauswahl findest du **Spruchabwehr / Abschirmung**. Der Knopf wird nur angezeigt, wenn beim Charakter ein Magieattribut größer als 0 eingetragen ist.
- Im Dialog werden aktuell für den Benutzer sichtbare, nicht feindliche Charakter-Tokens der aktuellen Szene aufgeführt; das eigene Token des Magiers kann unabhängig von Sichtbarkeit und Disposition ebenfalls ausgewählt werden. Bereits aufgedeckte, aber nicht mehr sichtbare andere Tokens erscheinen nicht in der Auswahl. Bereits geschützte unsichtbare Ziele bleiben anonym erhalten und können entfernt werden. Ebene, Reichweite und Blickfeld werden derzeit nicht abgefragt oder als Voraussetzung geprüft.
- **Spruchabwehr:** Die Hexerei- und Zauberpoolwürfel werden einmal für alle ausgewählten Ziele gemeinsam reserviert. Maximal können so viele Ziele gewählt werden, wie der Hexereistufe entspricht. Die eigenständige Spruchabwehrprobe und der Abzug von Angriffserfolgen müssen derzeit noch manuell vor der Widerstandsprobe abgewickelt werden; die reservierten Würfel werden dabei noch nicht automatisch verbraucht.
- **Metatechniken:** Im Charakterbogen den Bearbeitungsmodus einschalten, im Grimoire unter **Metatechnik** einen Eintrag aus dem Item-Katalog auswählen und mit **Add from catalog** hinzufügen. Katalogeinträge vom Typ `metamagical_technique` und `metamagic` werden angeboten. Die Abschirmung aus dem vorhandenen Katalog wird automatisch erkannt; bei anderen Einträgen kann im Item-Bogen **Abschirmung** ausdrücklich ausgewählt werden. Weitere Metatechniken sind nicht automatisiert. Einträge lassen sich in der Tabelle bearbeiten oder löschen.
- **Abschirmung** erscheint im Verteidigungsdialog, wenn der Charakter eine Metatechnik mit der Auswahl **Abschirmung** besitzt. Die Zahl der Ziele darf den Initiatengrad nicht übersteigen; dieser wird im Bearbeitungsmodus unter **Allgemein** eingetragen. Die zusätzlichen Widerstandswürfel gelten für jedes geschützte Ziel. Bei anvisierten Zielen wird der Angriffsmindestwurf erhöht; Abschirmungen mehrerer Magier werden addiert. Nicht vergleichende Zauber auf mehrere Ziele mit unterschiedlichen Aufschlägen müssen derzeit einzeln gewirkt werden. Das Ende der Abschirmung bei der nächsten Handlung wird noch nicht automatisch abgewickelt.
- Ein zuvor per Makro gesetztes Flag `sr3e.hasShielding` schaltet Abschirmung aus Kompatibilitätsgründen weiterhin frei, auch wenn der Metatechnik-Eintrag gelöscht wird.
- Vor dem Löschen oder Ändern der Abschirmungs-Metatechnik eine aktive Abschirmung im Verteidigungsdialog aufheben; vorhandene Schutzkonfigurationen werden dadurch noch nicht automatisch entfernt.
- Die Schutzart wird auf dem Charakter des Magiers gespeichert. Geschützte Tokens erhalten den passenden Status Effect. Die automatische Spruchabwehrprobe ist noch nicht integriert.
- Aktive Schutzarten werden im Grimoire angezeigt und können dort direkt einzeln beendet werden; dadurch werden ihre unbenutzten Reservierungen freigegeben und die Status Effect Icons entfernt. Alternativ lassen sie sich im Konfigurationsdialog abwählen. Verbrauchte Poolwürfel werden beim Pool-Refresh zurückgesetzt. Die Abschirmung endet aktuell noch nicht automatisch bei der nächsten Handlung und muss manuell aufgehoben werden. Beide Schutzarten können gleichzeitig aktiv sein, aber ein Magier darf dasselbe Ziel nur einer Schutzart zuordnen.



## Anpassung der Character Sheets Aufteilung in styles\character.scss

### Profilbreite – in character.scss, Zeile 81, in .character-sheet-layout:

```
grid-template-columns: minmax(14rem, 1.2fr) repeat(7, minmax(0, 1fr));
```

Die erste Angabe ist die Profilspalte. Für eine feste Breite schreibst du dort z. B. 14rem. Mit minmax(12rem, 1.2fr) wächst sie mit dem Bogen mit. Die maximale Bildgröße steht weiter unten bei .profile-img-btn { width: min(100%, 12rem); }.

### Breite des Bogens
Breite des Bogens – in CharacterSheet.ts, Zeile 37:
```
position: { width: 1250, height: 760 },
```
