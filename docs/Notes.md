


npm run build

Version 
package.json



## Dice Pools Settings
- Öffne den GM-Screen (Actor-Sheet vom Typ GameMasterScreen), der die Svelte-App lädt: GameMasterScreenSheet.ts.
- Wechsle im oberen Reiter von Karma auf Dice Pools: GameMasterScreenApp.svelte:20.
- In der Tabelle siehst du pro Charakter die Pools inkl. athletics und social: PoolManager.svelte:52.
- Aktiviere pro Pool den Switch in der Zeile des Charakters. Anzeige ist (verfügbar/max), bei nicht vorhandenem Pool steht (-): PoolRow.svelte:118.
- Klicke Refresh Selected, um nur die ausgewählten Pools zurückzusetzen (spent = 0): PoolRow.svelte:78.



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
