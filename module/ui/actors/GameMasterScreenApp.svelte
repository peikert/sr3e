<script lang="ts">
   import SheetCard from "../common-components/SheetCard.svelte";
   import KarmaManager from "./game-master-screen/KarmaManager.svelte";
   import TimeManager from "./game-master-screen/TimeManager.svelte";
   import PoolManager from "./game-master-screen/PoolManager.svelte";
   import EditModeManager from "./game-master-screen/EditModeManager.svelte";
   import RollRequestManager from "./game-master-screen/RollRequestManager.svelte";
   import NpcSceneManager from "./game-master-screen/NpcSceneManager.svelte";
   import { localize } from "../../services/utilities";

   let activeTab = $state<"karma" | "pools" | "edit" | "roll" | "npc">("karma");
</script>

<div class="game-master-screen">
   <SheetCard>
      <div class="game-master-screen__panel game-master-screen__panel--primary">
         <div class="skills-register">
            <button
               type="button"
               class="skills-register-tab"
               class:active={activeTab === "karma"}
               onclick={() => (activeTab = "karma")}
            ><span>Karma</span></button>
            <button
               type="button"
               class="skills-register-tab"
               class:active={activeTab === "pools"}
               onclick={() => (activeTab = "pools")}
            ><span>Dice Pools</span></button>
            <button
               type="button"
               class="skills-register-tab"
               class:active={activeTab === "edit"}
               onclick={() => (activeTab = "edit")}
            ><span>Edit Mode</span></button>
            <button
               type="button"
               class="skills-register-tab"
               class:active={activeTab === "roll"}
               onclick={() => (activeTab = "roll")}
            ><span>{localize(CONFIG.SR3E.GMSCREEN.rollRequestTab)}</span></button>
            {#if game.user?.isGM}
               <button
                  type="button"
                  class="skills-register-tab"
                  class:active={activeTab === "npc"}
                  onclick={() => (activeTab = "npc")}
               ><span>{localize("sr3e.npcScene.tab")}</span></button>
            {/if}
         </div>
         <div class="skills-content">
            <div class="skills-content-inner">
               {#if activeTab === "karma"}
                  <KarmaManager />
               {:else if activeTab === "pools"}
                  <PoolManager />
               {:else if activeTab === "roll"}
                  <RollRequestManager />
               {:else if activeTab === "npc" && game.user?.isGM}
                  <NpcSceneManager />
               {:else}
                  <EditModeManager />
               {/if}
            </div>
         </div>
      </div>
   </SheetCard>
   <SheetCard>
      <div class="game-master-screen__panel">
         <TimeManager />
      </div>
   </SheetCard>
</div>
