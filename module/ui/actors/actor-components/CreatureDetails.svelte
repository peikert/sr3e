<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { FLAGS } from "../../../constants/flags";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import CreaturePowers from "./CreaturePowers.svelte";

let { actor: actorProp }: { actor: Actor } = $props();
const actor = untrack(() => actorProp);
const stores = StoreManager.Instance;
stores.Subscribe(actor);
onDestroy(() => stores.Unsubscribe(actor));

const editMode = stores.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
const category = stores.GetRWStore<string>(actor, "creature.category");
const kind = stores.GetRWStore<string>(actor, "creature.kind");
const variant = stores.GetRWStore<string>(actor, "creature.variant");
const awakening = stores.GetRWStore<string>(actor, "creature.awakening");
const nature = stores.GetRWStore<string>(actor, "creature.nature");
const state = stores.GetRWStore<string>(actor, "creature.state");
const force = stores.GetRWStore<number>(actor, "creature.force");
const p = CONFIG.SR3E.PROFILE;
const kindListId = `creature-kinds-${actor.id}`;

const categories = [
   { value: "metahuman", label: p.creatureMetahuman },
   { value: "critter", label: p.creatureCritter },
   { value: "spirit", label: p.creatureSpirit },
];
const awakenings = [
   { value: "auto", label: p.creatureAuto },
   { value: "awakened", label: p.creatureAwakened },
   { value: "mundane", label: p.creatureMundane },
];
const natures = [
   { value: "unspecified", label: p.creatureUnspecified },
   { value: "physical", label: p.creaturePhysical },
   { value: "dual", label: p.creatureDual },
   { value: "astral", label: p.creatureAstral },
];
const states = [
   { value: "unspecified", label: p.creatureUnspecified },
   { value: "physical", label: p.creaturePhysical },
   { value: "perceiving", label: p.creaturePerceiving },
   { value: "projecting", label: p.creatureProjecting },
   { value: "astral", label: p.creatureAstral },
   { value: "materialized", label: p.creatureMaterialized },
];

type Field = "category" | "kind" | "variant" | "awakening" | "nature" | "state" | "force";

async function save(field: Field, event: Event): Promise<void> {
   const input = event.currentTarget as HTMLInputElement | HTMLSelectElement;
   if (field !== "state" && !$editMode) return;
   if (!input.checkValidity()) {
      input.reportValidity();
      return;
   }
   const value = field === "force" ? Number(input.value) : input.value.trim();
   try {
      await actor.update({ [`system.creature.${field}`]: value }, { render: false });
   } catch (error) {
      console.error(`SR3E | Could not update creature ${field}`, error);
      ui.notifications.error(localize(p.creatureSaveError));
      const current = actor.system?.creature?.[field];
      input.value = String(current ?? "");
   }
}
</script>

<label class="runner-field">
   <span>{localize(p.creatureCategory)}</span>
   <select value={$category ?? "metahuman"} disabled={!$editMode} onchange={(e) => void save("category", e)}>
      {#each categories as option}<option value={option.value}>{localize(option.label)}</option>{/each}
   </select>
</label>
{#if $category !== "metahuman"}
   <label class="runner-field">
      <span>{localize(p.creatureKind)}</span>
      <input type="text" list={$category === "spirit" ? kindListId : undefined} value={$kind ?? ""} readonly={!$editMode} onchange={(e) => void save("kind", e)} />
   </label>
   <datalist id={kindListId}>
      <option value="Nature Spirit"></option>
      <option value="Elemental"></option>
      <option value="Watcher"></option>
      <option value="Loa"></option>
      <option value="Toxic Spirit"></option>
      <option value="Spirit of the Elements"></option>
   </datalist>
   <label class="runner-field">
      <span>{localize(p.creatureVariant)}</span>
      <input type="text" value={$variant ?? ""} readonly={!$editMode} onchange={(e) => void save("variant", e)} />
   </label>
{/if}
<label class="runner-field">
   <span>{localize(p.creatureAwakening)}</span>
   <select value={$awakening ?? "auto"} disabled={!$editMode} onchange={(e) => void save("awakening", e)}>
      {#each awakenings as option}<option value={option.value}>{localize(option.label)}</option>{/each}
   </select>
</label>
<label class="runner-field">
   <span>{localize(p.creatureNature)}</span>
   <select value={$nature ?? "unspecified"} disabled={!$editMode} onchange={(e) => void save("nature", e)}>
      {#each natures as option}<option value={option.value}>{localize(option.label)}</option>{/each}
   </select>
</label>
<label class="runner-field">
   <span>{localize(p.creatureState)}</span>
   <select value={$state ?? "unspecified"} onchange={(e) => void save("state", e)}>
      {#each states as option}<option value={option.value}>{localize(option.label)}</option>{/each}
   </select>
</label>
{#if $category === "spirit"}
   <label class="runner-field">
      <span>{localize(p.creatureForce)}</span>
      <input type="number" min="0" step="1" required value={$force ?? 0} readonly={!$editMode} onchange={(e) => void save("force", e)} />
   </label>
{/if}
{#if ($category ?? "metahuman") !== "metahuman"}
   <CreaturePowers {actor} />
{/if}
