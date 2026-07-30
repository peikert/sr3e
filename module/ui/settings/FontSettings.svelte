<script lang="ts">
import {
    DEFAULT_FONT,
    FONT_LABELS,
    getFont,
    resetFont,
    setFont,
} from "../../services/settings/fontRuntime";
import type { FontChoice } from "../../services/settings/fontRuntime";

let selected = $state<FontChoice>(getFont());

async function updateFont(value: FontChoice): Promise<void> {
    selected = value;
    await setFont(value);
}

async function reset(): Promise<void> {
    await resetFont();
    selected = DEFAULT_FONT;
}
</script>

<fieldset>
    <legend>Font</legend>
    <div class="form-group">
        <label for="sr3e-ui-font">UI Font</label>
        <div class="form-fields">
            <select
                id="sr3e-ui-font"
                value={selected}
                onchange={(event) => updateFont((event.currentTarget as HTMLSelectElement).value as FontChoice)}
            >
                {#each Object.entries(FONT_LABELS) as [value, label]}
                    <option value={value} selected={selected === value}>{label}</option>
                {/each}
            </select>
            <button type="button" onclick={reset}>Reset</button>
        </div>
        <p class="hint">Typeface used across SR3E sheets and UI. Default: {FONT_LABELS[DEFAULT_FONT]}.</p>
    </div>
</fieldset>
