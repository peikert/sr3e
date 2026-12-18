<script lang="ts">
   import { localize } from "../../../services/utilities";
   import { KarmaDistributionService } from "../../../services/karma/KarmaDistributionService";
   import { listSkillCatalogEntries, skillCatalogUuid } from "../../../services/skills/skillCatalog";
   import { postRollRequest, ROLL_REQUEST_ATTRIBUTES } from "../../../services/rolls/rollRequest";

   const gm = CONFIG.SR3E.GMSCREEN;
   const actors = KarmaDistributionService.Instance().getCharacterActors();
   const skills = listSkillCatalogEntries()
      .map((item) => ({ id: item.id as string, name: item.name ?? "", uuid: skillCatalogUuid(item as never) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name));

   let kind = $state<"skill" | "attribute">("skill");
   let skillId = $state(skills[0]?.id ?? "");
   let attributeKey = $state<string>(ROLL_REQUEST_ATTRIBUTES[0]);
   let hidden = $state(false);
   let openRoll = $state(false);
   let targetNumber = $state(4);
   let allPlayers = $state(true);
   let selectedActorIds = $state<string[]>([]);

   const canSend = $derived(
      (kind === "skill" ? !!skillId : !!attributeKey) && (allPlayers || selectedActorIds.length > 0)
   );

   function toggleActor(id: string, checked: boolean): void {
      selectedActorIds = checked ? [...selectedActorIds, id] : selectedActorIds.filter((x) => x !== id);
   }

   async function send(): Promise<void> {
      if (!canSend) return;
      const skill = skills.find((s) => s.id === skillId);
      const isSkill = kind === "skill";
      await postRollRequest({
         kind,
         key: isSkill ? (skill?.uuid ?? "") : attributeKey,
         name: isSkill ? (skill?.name ?? "") : attributeKey,
         label: isSkill
            ? (skill?.name ?? "")
            : localize((CONFIG.SR3E.ATTRIBUTES as Record<string, string>)[attributeKey] as string),
         hidden,
         targetNumber: openRoll ? null : Math.max(2, Math.floor(targetNumber) || 4),
         actorIds: allPlayers ? null : selectedActorIds,
      });
   }
</script>

<div class="karma-manager">
   <div class="karma-manager__toolbar">
      <select bind:value={kind} aria-label="Type">
         <option value="skill">{localize(gm.rollRequestSkill)}</option>
         <option value="attribute">{localize(gm.rollRequestAttribute)}</option>
      </select>
      {#if kind === "skill"}
         <select bind:value={skillId}>
            {#each skills as skill (skill.id)}
               <option value={skill.id}>{skill.name}</option>
            {/each}
         </select>
      {:else}
         <select bind:value={attributeKey}>
            {#each ROLL_REQUEST_ATTRIBUTES as key (key)}
               <option value={key}>{localize((CONFIG.SR3E.ATTRIBUTES as Record<string, string>)[key] as string)}</option>
            {/each}
         </select>
      {/if}
      <label><input type="checkbox" bind:checked={openRoll} /> {localize(gm.rollRequestOpenRoll)}</label>
      {#if !openRoll}
         <label>{localize(gm.rollRequestTargetNumber)} <input type="number" min="2" bind:value={targetNumber} style="width: 4rem" /></label>
      {/if}
      <label><input type="checkbox" bind:checked={hidden} /> {localize(gm.rollRequestHiddenOption)}</label>
      <button type="button" onclick={send} disabled={!canSend}>{localize(gm.rollRequestSend)}</button>
   </div>

   <div class="roll-request__targets">
      <strong>{localize(gm.rollRequestTarget)}:</strong>
      <label><input type="checkbox" bind:checked={allPlayers} /> {localize(gm.rollRequestAllPlayers)}</label>
      {#if !allPlayers}
         {#each actors as actor (actor.id)}
            <label>
               <input
                  type="checkbox"
                  checked={selectedActorIds.includes(actor.id!)}
                  onchange={(e) => toggleActor(actor.id!, e.currentTarget.checked)}
               />
               {actor.name}
            </label>
         {/each}
      {/if}
   </div>
</div>

<style>
   .roll-request__targets {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-top: 0.75rem;
   }
</style>
