<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";

type Connection = {
   name: string;
   category?: string;
   connection: number;
   loyalty: number;
   notes: string;
   journalUuid?: string;
};

let { actor: _actor }: { actor: Actor } = $props();
const actor = untrack(() => _actor);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);
const connectionsStore = storeManager.GetRWStore<Connection[]>(actor, "profile.connections");
const profile = CONFIG.SR3E.PROFILE;

onDestroy(() => storeManager.Unsubscribe(actor));

function updateConnection(index: number, field: keyof Connection, value: string | number): void {
   const updated = $connectionsStore.map((connection, connectionIndex) =>
      connectionIndex === index ? { ...connection, [field]: value } : connection,
   );
   connectionsStore.set(updated);
}

let expanded = $state<Record<number, boolean>>({});

// Reads the "category" row of the table at the start of the journal
async function readCategory(uuid: string): Promise<string> {
   const doc: any = await fromUuid(uuid);
   if (!doc) return "";
   const pages: any[] = doc.documentName === "JournalEntry" ? Array.from(doc.pages?.contents ?? []) : [doc];
   for (const page of pages) {
      const html: string = page.text?.content ?? "";
      if (!html) continue;
      const container = document.createElement("div");
      container.innerHTML = html;
      for (const row of Array.from(container.querySelectorAll("tr"))) {
         const cells = row.querySelectorAll("td, th");
         if (cells.length >= 2 && cells[0].textContent?.trim().toLowerCase() === "category") {
            return cells[1].textContent?.trim() ?? "";
         }
      }
   }
   return "";
}
type JournalRef = { name: string; uuid: string; source: string };

const CONNECTION_FOLDERS = new Set(["npc", "npcs", "runner", "runners"]);

// True if the folder or any of its ancestors is named NPCs / Runner
function inConnectionFolder(folder: any): boolean {
   for (let f = folder; f; f = f.folder) {
      if (CONNECTION_FOLDERS.has(String(f.name).trim().toLowerCase())) return true;
   }
   return false;
}

// Journals in NPC/Runner folders, from the world and from all JournalEntry compendiums
async function journalList(): Promise<JournalRef[]> {
   const refs: JournalRef[] = ((game as any).journal?.contents ?? [])
      .filter((j: any) => j.testUserPermission(game.user, "OBSERVER") && inConnectionFolder(j.folder))
      .map((j: any) => ({ name: j.name, uuid: j.uuid, source: "" }));
   for (const pack of (game as any).packs) {
      if (pack.documentName !== "JournalEntry") continue;
      const index = await pack.getIndex({ fields: ["folder"] });
      for (const entry of index) {
         const folder = typeof entry.folder === "string" ? pack.folders?.get(entry.folder) : entry.folder;
         if (!inConnectionFolder(folder)) continue;
         refs.push({ name: entry.name, uuid: entry.uuid ?? `Compendium.${pack.collection}.JournalEntry.${entry._id}`, source: pack.title });
      }
   }
   return refs.sort((a, b) => a.name.localeCompare(b.name));
}

// Search journals by name; an unmatched name creates a plain connection
async function addConnection(): Promise<void> {
   const journals = await journalList();
   const result = await (foundry.applications.api.DialogV2 as any).prompt({
      window: { title: localize(profile.addConnection) },
      content: `<div class="form-group stacked"><input type="text" name="name" autocomplete="off" autofocus placeholder="${localize(profile.searchJournal)}" /><input type="hidden" name="uuid" /><ul class="sr3e-journal-results" style="list-style:none;margin:0;padding:0;max-height:14rem;overflow:auto"></ul></div>`,
      render: (_event: Event, dialog: any) => {
         const root: HTMLElement = dialog.element;
         const nameInput = root.querySelector<HTMLInputElement>('input[name="name"]')!;
         const uuidInput = root.querySelector<HTMLInputElement>('input[name="uuid"]')!;
         const list = root.querySelector<HTMLUListElement>(".sr3e-journal-results")!;
         const refresh = () => {
            uuidInput.value = "";
            const query = nameInput.value.trim().toLowerCase();
            list.replaceChildren();
            if (!query) return;
            for (const ref of journals.filter((j) => j.name.toLowerCase().includes(query)).slice(0, 30)) {
               const item = document.createElement("li");
               item.style.cssText = "cursor:pointer;padding:0.2rem 0.4rem";
               item.textContent = ref.source ? `${ref.name} (${ref.source})` : ref.name;
               item.addEventListener("click", () => {
                  nameInput.value = ref.name;
                  uuidInput.value = ref.uuid;
                  list.replaceChildren(item);
                  item.style.fontWeight = "bold";
               });
               list.append(item);
            }
         };
         nameInput.addEventListener("input", refresh);
      },
      ok: {
         label: localize(profile.addConnection),
         icon: "fa-solid fa-plus",
         callback: (_e: Event, button: HTMLButtonElement) => ({
            name: ((button.form?.elements.namedItem("name") as HTMLInputElement | null)?.value ?? "").trim(),
            uuid: (button.form?.elements.namedItem("uuid") as HTMLInputElement | null)?.value ?? "",
         }),
      },
      rejectClose: false,
      modal: true,
   });
   if (!result) return;

   const match = result.uuid
      ? journals.find((j) => j.uuid === result.uuid)
      : journals.find((j) => j.name.toLowerCase() === result.name.toLowerCase());
   if (match && $connectionsStore.some((c) => c.journalUuid === match.uuid)) return;
   connectionsStore.set([
      ...$connectionsStore,
      { name: match?.name ?? result.name, category: match ? await readCategory(match.uuid) : "", connection: 1, loyalty: 1, notes: "", journalUuid: match?.uuid ?? "" },
   ]);
}
async function onDrop(event: DragEvent): Promise<void> {
   event.preventDefault();
   let data: { uuid?: string } | undefined;
   try {
      data = JSON.parse(event.dataTransfer?.getData("text/plain") ?? "");
   } catch {
      return;
   }
   if (!data?.uuid) return;
   let doc: any = await fromUuid(data.uuid);
   // Actors link through their journal entry; pages through their parent entry
   if (doc?.documentName === "Actor") doc = await fromUuid(doc.system?.journalEntryUuid ?? "");
   else if (doc?.documentName === "JournalEntryPage") doc = doc.parent;
   if (!doc || doc.documentName !== "JournalEntry") {
      ui.notifications?.warn(localize(profile.dropJournalOnly));
      return;
   }
   if ($connectionsStore.some((c) => c.journalUuid === doc.uuid)) return;
   connectionsStore.set([
      ...$connectionsStore,
      { name: doc.name, category: await readCategory(doc.uuid), connection: 1, loyalty: 1, notes: "", journalUuid: doc.uuid },
   ]);
}

async function openJournal(uuid: string): Promise<void> {
   const doc: any = await fromUuid(uuid);
   if (doc) doc.sheet?.render(true);
   else ui.notifications?.warn(localize(profile.journalMissing));
}

async function linkOrCreateJournal(index: number): Promise<void> {
   const journals = await journalList();
   const options = journals
      .map((j) => `<option value="${j.uuid}">${foundry.utils.escapeHTML(j.source ? `${j.name} (${j.source})` : j.name)}</option>`)
      .join("");
   const result = await (foundry.applications.api.DialogV2 as any).wait({
      window: { title: localize(profile.linkJournal) },
      content: `<div class="form-group"><select name="journal">${options}</select></div>`,
      buttons: [
         {
            action: "link",
            label: localize(profile.linkExisting),
            icon: "fa-solid fa-link",
            default: true,
            callback: (_e: Event, button: HTMLButtonElement) => ({
               action: "link",
               uuid: (button.form?.elements.namedItem("journal") as HTMLSelectElement | null)?.value ?? "",
            }),
         },
         {
            action: "create",
            label: localize(profile.createJournal),
            icon: "fa-solid fa-plus",
            callback: () => ({ action: "create", uuid: "" }),
         },
      ],
      rejectClose: false,
      modal: true,
   });
   if (!result) return;

   let uuid = result.uuid as string;
   if (result.action === "create") {
      const current = $connectionsStore[index];
      let folder: any = (game as any).folders?.find(
         (f: any) => f.type === "JournalEntry" && !f.folder && ["npcs", "npc"].includes(f.name.trim().toLowerCase()),
      );
      folder ??= (game as any).folders?.find(
         (f: any) => f.type === "JournalEntry" && ["npcs", "npc"].includes(f.name.trim().toLowerCase()),
      );
      folder ??= await Folder.create({ name: "NPCs", type: "JournalEntry" });
      const created = await JournalEntry.create({
         name: current?.name || localize(profile.connection),
         folder: folder?.id ?? null,
      });
      uuid = (created as any)?.uuid ?? "";
      (created as any)?.sheet?.render(true);
   }
   if (!uuid) return;
   const category = result.action === "link" ? await readCategory(uuid) : "";
   connectionsStore.set(
      $connectionsStore.map((c, i) =>
         i === index ? { ...c, journalUuid: uuid, category: category || c.category || "" } : c,
      ),
   );
}

function removeConnection(index: number): void {
   connectionsStore.set($connectionsStore.filter((_, connectionIndex) => connectionIndex !== index));
}
</script>

<!-- svelte-ignore a11y_no_redundant_roles -->
<section class="runner-connections" role="region" aria-label="connections" ondragover={(e) => e.preventDefault()} ondrop={onDrop}>
   <header class="runner-section-heading">
      <h2>{localize(profile.connections)}</h2>
      <button type="button" onclick={addConnection}>
         <i class="fa-solid fa-plus" aria-hidden="true"></i>
         {localize(profile.addConnection)}
      </button>
   </header>

   {#if $connectionsStore.length}
      <div class="connections-list">
         {#each $connectionsStore as connection, index (index)}
            <article class="connection-card">
               <label>
                  <span>{localize(profile.connectionName)}</span>
                  <input type="text" value={connection.name}
                     onchange={(event) => updateConnection(index, "name", (event.currentTarget as HTMLInputElement).value)} />
               </label>
               <label>
                  <span>{localize(profile.category)}</span>
                  <input type="text" value={connection.category ?? ""}
                     onchange={(event) => updateConnection(index, "category", (event.currentTarget as HTMLInputElement).value)} />
               </label>
               <label>
                  <span>{localize(profile.connection)}</span>
                  <input type="number" min="0" step="1" value={connection.connection}
                     onchange={(event) => updateConnection(index, "connection", Number((event.currentTarget as HTMLInputElement).value))} />
               </label>
               {#if connection.journalUuid}
                  <button type="button" class="connection-link" title={localize(profile.openJournal)}
                     aria-label={localize(profile.openJournal)} onclick={() => openJournal(connection.journalUuid!)}>
                     <i class="fa-solid fa-book-open" aria-hidden="true"></i>
                  </button>
               {:else}
                  <button type="button" class="connection-link" title={localize(profile.linkJournal)}
                     aria-label={localize(profile.linkJournal)} onclick={() => linkOrCreateJournal(index)}>
                     <i class="fa-solid fa-link" aria-hidden="true"></i>
                  </button>
               {/if}
               <button type="button" class="connection-toggle" aria-expanded={!!expanded[index]}
                  title={localize(profile.notes)} aria-label={localize(profile.notes)}
                  onclick={() => (expanded[index] = !expanded[index])}>
                  <i class="fa-solid {expanded[index] ? 'fa-chevron-up' : 'fa-chevron-down'}" aria-hidden="true"></i>
               </button>
               {#if expanded[index]}
                  <label class="connection-notes">
                     <span>{localize(profile.notes)}</span>
                     <textarea rows="3" value={connection.notes}
                        onchange={(event) => updateConnection(index, "notes", (event.currentTarget as HTMLTextAreaElement).value)}></textarea>
                  </label>
               {/if}
               <button type="button" class="connection-remove" aria-label={localize(profile.removeConnection)}
                  title={localize(profile.removeConnection)} onclick={() => removeConnection(index)}>
                  <i class="fa-solid fa-trash" aria-hidden="true"></i>
               </button>
            </article>
         {/each}
      </div>
   {:else}
      <p class="runner-empty-state">{localize(profile.addConnection)}</p>
   {/if}
</section>
