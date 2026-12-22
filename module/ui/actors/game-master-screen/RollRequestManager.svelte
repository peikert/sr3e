<script lang="ts">
   import { localize } from "../../../services/utilities";
   import { listSkillCatalogEntries, skillCatalogUuid, type SkillCategory } from "../../../services/skills/skillCatalog";
   import { getAssignedPlayerCharacters, postControlledTokenRollRequests, postRollRequest, ROLL_REQUEST_ATTRIBUTES, type RollRequestFlag } from "../../../services/rolls/rollRequest";

   const gm = CONFIG.SR3E.GMSCREEN;
   const actors = getAssignedPlayerCharacters();
   const skills = listSkillCatalogEntries()
      .map((item) => {
         const system = item.system as Record<string, any>;
         const skillType = system.skillType as SkillCategory;
         const skillData = system[`${skillType}Skill`];
         return {
            id: item.id as string,
            name: item.name ?? "",
            uuid: skillCatalogUuid(item as never) ?? "",
            skillType,
            linkedAttribute: skillData?.linkedAttribute ?? "",
            specializationOptions: system.specializationOptions ?? [],
         };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

   let kind = $state<"skill" | "attribute">("skill");
   let skillId = $state(skills[0]?.id ?? "");
   let skillSearch = $state("");
   let specialization = $state("");
   let customSpecialization = $state("");
   let attributeKey = $state<string>(ROLL_REQUEST_ATTRIBUTES[0]);
   let hidden = $state(false);
   let openRoll = $state(false);
   let targetNumber = $state(4);
   let targetMode = $state<"all" | "players" | "tokens">("all");
   let selectedActorIds = $state<string[]>([]);

   const canSend = $derived(
      (kind === "skill"
         ? !!skillId && (specialization !== "__custom" || !!customSpecialization.trim())
         : !!attributeKey)
      && (targetMode !== "players" || selectedActorIds.length > 0)
   );
   const filteredSkills = $derived(
      skills.filter((skill) => skill.name.toLocaleLowerCase().includes(skillSearch.trim().toLocaleLowerCase()))
   );
   const specializationChoices = $derived(
      skills.find((skill) => skill.id === skillId)?.specializationOptions ?? []
   );

   function searchSkills(value: string): void {
      skillSearch = value;
      const matches = skills.filter((skill) => skill.name.toLocaleLowerCase().includes(value.trim().toLocaleLowerCase()));
      if (!matches.some((skill) => skill.id === skillId)) {
         skillId = matches[0]?.id ?? "";
         specialization = "";
         customSpecialization = "";
      }
   }

   function toggleActor(id: string, checked: boolean): void {
      selectedActorIds = checked ? [...selectedActorIds, id] : selectedActorIds.filter((x) => x !== id);
   }

   async function send(): Promise<void> {
      if (!canSend) return;
      const skill = skills.find((s) => s.id === skillId);
      const isSkill = kind === "skill";
      const requestedSpecialization = specialization === "__custom"
         ? customSpecialization.trim()
         : specialization;
      const request: RollRequestFlag = {
         kind,
         key: isSkill ? (skill?.uuid ?? "") : attributeKey,
         name: isSkill ? (skill?.name ?? "") : attributeKey,
         ...(isSkill ? { skillType: skill?.skillType, linkedAttribute: skill?.linkedAttribute } : {}),
         label: isSkill
            ? `${skill?.name ?? ""}${requestedSpecialization ? ` (${requestedSpecialization})` : ""}`
            : localize((CONFIG.SR3E.ATTRIBUTES as Record<string, string>)[attributeKey] as string),
         ...(isSkill && requestedSpecialization ? { specialization: requestedSpecialization } : {}),
         hidden,
         targetNumber: openRoll ? null : Math.max(2, Math.floor(targetNumber) || 4),
         actorIds: targetMode === "players" ? selectedActorIds : null,
      };
      if (targetMode === "tokens") await postControlledTokenRollRequests(request);
      else await postRollRequest(request);
   }
</script>

<div class="karma-manager">
   <div class="karma-manager__toolbar">
      <select bind:value={kind} aria-label="Type">
         <option value="skill">{localize(gm.rollRequestSkill)}</option>
         <option value="attribute">{localize(gm.rollRequestAttribute)}</option>
      </select>
      {#if kind === "skill"}
         <input
            type="search"
            aria-label={localize(gm.rollRequestSkillSearch)}
            placeholder={localize(gm.rollRequestSkillSearch)}
            value={skillSearch}
            oninput={(event) => searchSkills(event.currentTarget.value)}
         />
         <select
            bind:value={skillId}
            aria-label={localize(gm.rollRequestSkill)}
            onchange={() => {
               specialization = "";
               customSpecialization = "";
            }}
         >
            {#each filteredSkills as skill (skill.id)}
               <option value={skill.id}>{skill.name}</option>
            {/each}
         </select>
         <select
            bind:value={specialization}
            aria-label={localize(gm.rollRequestSpecialization)}
            onchange={() => (customSpecialization = "")}
         >
            <option value="">{localize(gm.rollRequestNoSpecialization)}</option>
            {#each specializationChoices as choice (choice)}
               <option value={choice}>{choice}</option>
            {/each}
            <option value="__custom">{localize(gm.rollRequestCustomSpecialization)}</option>
         </select>
         {#if specialization === "__custom"}
            <input
               type="text"
               aria-label={localize(gm.rollRequestCustomSpecialization)}
               placeholder={localize(gm.rollRequestCustomSpecialization)}
               bind:value={customSpecialization}
            />
         {/if}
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
      <label><input type="radio" name="roll-request-target" value="all" bind:group={targetMode} /> {localize(gm.rollRequestAllPlayers)}</label>
      <label><input type="radio" name="roll-request-target" value="players" bind:group={targetMode} /> {localize(gm.rollRequestSelectedPlayers)}</label>
      <label><input type="radio" name="roll-request-target" value="tokens" bind:group={targetMode} /> {localize(gm.rollRequestSelectedTokens)}</label>
      {#if targetMode === "tokens"}
         <span>{localize(gm.rollRequestTokenRouting)}</span>
      {/if}
      {#if targetMode === "players"}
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
