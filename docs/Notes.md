


npm run build

Version 
package.json



## Dice Pools Settings
- Öffne den GM-Screen (Actor-Sheet vom Typ GameMasterScreen), der die Svelte-App lädt: GameMasterScreenSheet.ts.
- Wechsle im oberen Reiter von Karma auf Dice Pools: GameMasterScreenApp.svelte:20.
- In der Tabelle siehst du pro Charakter die Pools inkl. athletics und social: PoolManager.svelte:52.
- Aktiviere pro Pool den Switch in der Zeile des Charakters. Anzeige ist (verfügbar/max), bei nicht vorhandenem Pool steht (-): PoolRow.svelte:118.
- Klicke Refresh Selected, um nur die ausgewählten Pools zurückzusetzen (spent = 0): PoolRow.svelte:78.