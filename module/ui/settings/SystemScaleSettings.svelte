<script lang="ts">
import {
    DEFAULT_REM_SIZE_PX,
    MAX_REM_SIZE_PX,
    MIN_REM_SIZE_PX,
    getRemSize,
    resetRemSize,
    setRemSize,
} from "../../services/settings/remSizeRuntime";
import {
    DEFAULT_TOKEN_NAME_SIZE,
    MAX_TOKEN_NAME_SIZE,
    MIN_TOKEN_NAME_SIZE,
    getTokenNameSize,
    resetTokenNameSize,
    setTokenNameSize,
} from "../../services/settings/tokenNameSizeRuntime";

let remSize = $state(getRemSize());
let tokenNameSize = $state(getTokenNameSize());

async function updateRemSize(value: unknown): Promise<void> {
    remSize = Number(value);
    await setRemSize(remSize);
    remSize = getRemSize();
}

async function reset(): Promise<void> {
    await resetRemSize();
    remSize = DEFAULT_REM_SIZE_PX;
}

async function updateTokenNameSize(value: unknown): Promise<void> {
    tokenNameSize = Number(value);
    await setTokenNameSize(tokenNameSize);
    tokenNameSize = getTokenNameSize();
}

async function resetTokenNames(): Promise<void> {
    await resetTokenNameSize();
    tokenNameSize = DEFAULT_TOKEN_NAME_SIZE;
}
</script>

<fieldset>
    <legend>System Scale</legend>
    <div class="form-group">
        <label for="sr3e-rem-size">REM Size</label>
        <div class="form-fields sr3e-rem-size-fields">
            <input
                id="sr3e-rem-size"
                type="range"
                min={MIN_REM_SIZE_PX}
                max={MAX_REM_SIZE_PX}
                step="1"
                value={remSize}
                oninput={(event) => updateRemSize((event.currentTarget as HTMLInputElement).value)}
            />
            <span>{remSize}px</span>
            <button type="button" onclick={reset}>Reset</button>
        </div>
        <p class="hint">Defines 1rem for SR3E UI. Default: {DEFAULT_REM_SIZE_PX}px.</p>
    </div>
    <div class="form-group">
        <label for="sr3e-token-name-size">Token Name Size</label>
        <div class="form-fields sr3e-rem-size-fields">
            <input
                id="sr3e-token-name-size"
                type="range"
                min={MIN_TOKEN_NAME_SIZE}
                max={MAX_TOKEN_NAME_SIZE}
                step="1"
                value={tokenNameSize}
                oninput={(event) => updateTokenNameSize((event.currentTarget as HTMLInputElement).value)}
            />
            <span>{tokenNameSize}px</span>
            <button type="button" onclick={resetTokenNames}>Reset</button>
        </div>
        <p class="hint">Sets the name size for all tokens. Default: {DEFAULT_TOKEN_NAME_SIZE}px.</p>
    </div>
</fieldset>

<style>
    .sr3e-rem-size-fields {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 3.5rem auto;
        align-items: center;
        gap: 0.5rem;
    }
</style>
