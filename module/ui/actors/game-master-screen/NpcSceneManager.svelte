<script lang="ts">
   import { onDestroy } from "svelte";
   import { calculateHealthPenalty } from "../../../services/health/healthPenalty";
   import { serializeByKey } from "../../../services/writeQueue";

   const t = (key: string) => game.i18n.localize(`sr3e.npcScene.${key}`);
   type Track = "stun" | "physical" | "overflow";
   type Row = {
      id: string;
      sceneId: string;
      name: string;
      img: string;
      actor: Actor;
      stun: number;
      physical: number;
      overflow: number;
      statuses: Set<string>;
   };

   let rows = $state<Row[]>([]);
   let sceneName = $state("");
   let busy = $state<string[]>([]);
   let alive = true;

   function refresh(): void {
      if (!alive) return;
      const scene = canvas?.ready ? canvas.scene : null;
      sceneName = scene?.name ?? "";
      rows = (scene?.tokens.contents ?? []).flatMap((token) => {
         const actor = token.actor;
         if (!actor || actor.type !== "character" || actor.hasPlayerOwner) return [];
         const health = actor.system.health as {
            stun: { value: number };
            physical: { value: number };
            overflow: { value: number };
         };
         return [{
            id: token.id!,
            sceneId: scene!.id!,
            name: token.name ?? actor.name ?? "",
            img: token.texture.src ?? actor.img ?? "",
            actor,
            stun: health.stun.value,
            physical: health.physical.value,
            overflow: health.overflow.value,
            statuses: new Set(actor.statuses),
         }];
      });
   }

   const events = [
      "canvasReady", "createToken", "updateToken", "deleteToken",
      "updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "updateUser",
   ];
   const hooks = events.map((event) => ({
      event,
      id: Hooks.on(event, () => queueMicrotask(refresh)),
   }));
   hooks.push({ event: "canvasTearDown", id: Hooks.on("canvasTearDown", () => {
      sceneName = "";
      rows = [];
   }) });
   refresh();
   onDestroy(() => {
      alive = false;
      for (const { event, id } of hooks) Hooks.off(event, id);
   });

   async function run(row: Row, operation: () => Promise<unknown>): Promise<void> {
      if (busy.includes(row.id)) return;
      busy = [...busy, row.id];
      try {
         await operation();
      } catch (error) {
         console.error("SR3E | NPC scene update failed", error);
         ui.notifications?.error(t("updateError"));
      } finally {
         busy = busy.filter((id) => id !== row.id);
         refresh();
      }
   }

   async function changeDamage(row: Row, track: Track, input: HTMLInputElement): Promise<void> {
      const value = input.valueAsNumber;
      if (!Number.isInteger(value) || value < 0 || (track !== "overflow" && value > 10)) {
         ui.notifications?.warn(t("invalidDamage"));
         input.value = String(row[track]);
         return;
      }
      await run(row, () => serializeByKey(`actor-write:${row.actor.uuid}`, async () => {
         const health = row.actor.system.health as {
            stun: { value: number };
            physical: { value: number };
            overflow: { value: number };
         };
         if (track !== "overflow" && health.overflow.value > 0 && value < 10) {
            ui.notifications?.warn(t("overflowFirst"));
            return;
         }
         const stun = track === "stun" ? value : health.stun.value;
         const physical = track === "physical" ? value : health.physical.value;
         const overflow = track === "overflow" ? value : health.overflow.value;
         const finalStun = overflow > 0 ? 10 : stun;
         const finalPhysical = overflow > 0 ? 10 : physical;
         const update: Record<string, number> = {
            [`system.health.${track}.value`]: value,
            "system.health.penalty.value": calculateHealthPenalty(finalStun, finalPhysical),
         };
         if (overflow > 0) {
            update["system.health.stun.value"] = 10;
            update["system.health.physical.value"] = 10;
         }
         await row.actor.update(update);
      }));
      const currentHealth = row.actor.system.health as Record<Track, { value: number }>;
      input.value = String(currentHealth[track].value);
   }

   async function toggleStatus(row: Row, id: string): Promise<void> {
      await run(row, () => row.actor.toggleStatusEffect(id, { active: !row.statuses.has(id) }));
   }

   async function pingToken(row: Row, broadcast: boolean): Promise<void> {
      try {
         if (!canvas.ready || canvas.scene?.id !== row.sceneId) {
            ui.notifications?.warn(t("pingUnavailable"));
            return;
         }
         const token = canvas.tokens.get(row.id);
         if (!token) {
            ui.notifications?.warn(t("pingUnavailable"));
            return;
         }
         if (broadcast && token.document.hidden) {
            const confirmed = await foundry.applications.api.DialogV2.confirm({
               window: { title: t("pingHiddenTitle") },
               content: `<p>${t("pingHiddenConfirm")}</p>`,
            });
            if (!confirmed) return;
         }
         if (!canvas.ready || canvas.scene?.id !== row.sceneId || canvas.tokens.get(row.id) !== token) {
            ui.notifications?.warn(t("pingUnavailable"));
            return;
         }
         const center = token.center;
         await canvas.animatePan({ x: center.x, y: center.y });
         if (!canvas.ready || canvas.scene?.id !== row.sceneId || canvas.tokens.get(row.id) !== token) {
            ui.notifications?.warn(t("pingUnavailable"));
            return;
         }
         const position = token.center;
         if (broadcast) {
            const options = { pull: false, style: "pulse" };
            await canvas.ping(position, options);
         } else {
            await canvas.controls.drawPing(position, { user: game.user });
         }
      } catch (error) {
         console.error("SR3E | NPC ping failed", error);
         ui.notifications?.error(t("pingError"));
      }
   }
</script>

<section class="npc-scene">
   {#if !sceneName}
      <p>{t("noScene")}</p>
   {:else}
      <h3>{sceneName}</h3>
      {#if rows.length === 0}
         <p>{t("empty")}</p>
      {:else}
         <div class="npc-scene__table-wrap">
            <table class="npc-scene__table">
               <thead>
                  <tr>
                     <th>{t("npc")}</th>
                     <th>{t("stun")}</th>
                     <th>{t("physical")}</th>
                     <th>{t("overflow")}</th>
                     <th>{t("statuses")}</th>
                  </tr>
               </thead>
               <tbody>
                  {#each rows as row (row.id)}
                     <tr>
                        <td>
                           <div class="npc-scene__identity">
                              <img src={row.img} alt="" />
                              <span class="npc-scene__identity-name">{row.name}</span>
                              <button type="button" class="npc-scene__ping" title={t("pingLocal")}
                                 aria-label={`${row.name}: ${t("pingLocal")}`}
                                 onclick={() => pingToken(row, false)}><i class="fa-solid fa-location-crosshairs"></i></button>
                              <button type="button" class="npc-scene__ping" title={t("pingAll")}
                                 aria-label={`${row.name}: ${t("pingAll")}`}
                                 onclick={() => pingToken(row, true)}><i class="fa-solid fa-bullhorn"></i></button>
                           </div>
                        </td>
                        {#each ["stun", "physical", "overflow"] as track}
                           {@const key = track as Track}
                           <td>
                              <input type="number" min="0" max={key === "overflow" ? undefined : 10} step="1"
                                 value={row[key]} disabled={busy.includes(row.id)}
                                 aria-label={`${row.name}: ${t(key)}`}
                                 onchange={(event) => changeDamage(row, key, event.currentTarget)} />
                           </td>
                        {/each}
                        <td>
                           <div class="npc-scene__active-statuses">
                              {#each Array.from(row.statuses) as statusId (statusId)}
                                 {@const status = CONFIG.statusEffects.find((effect) => effect.id === statusId)}
                                 <span title={game.i18n.localize(status?.name ?? statusId)}>
                                    {#if status?.img}<img src={status.img} alt="" />{/if}
                                    {game.i18n.localize(status?.name ?? statusId)}
                                 </span>
                              {/each}
                           </div>
                           <details>
                              <summary>{t("statuses")} ({row.statuses.size})</summary>
                              <div class="npc-scene__statuses">
                                 {#each CONFIG.statusEffects as status (status.id)}
                                    <button type="button" class:active={row.statuses.has(status.id)}
                                       aria-pressed={row.statuses.has(status.id)}
                                       disabled={busy.includes(row.id)}
                                       onclick={() => toggleStatus(row, status.id)}>
                                       {#if status.img}<img src={status.img} alt="" />{/if}
                                       {game.i18n.localize(status.name ?? status.id)}
                                    </button>
                                 {/each}
                              </div>
                           </details>
                        </td>
                     </tr>
                  {/each}
               </tbody>
            </table>
         </div>
      {/if}
   {/if}
</section>
