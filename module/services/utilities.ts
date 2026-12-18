export async function pickImagePath(current?: string, displayMode?: "list" | "tiles"): Promise<string> {
	return new Promise((resolve) => {
		const FP = foundry.applications.apps.FilePicker.implementation;
		const picker = new FP({ type: "image", current, ...(displayMode ? { displayMode } : {}) } as never);
		picker.callback = (path: string) => resolve(path);
		// @ts-ignore - render exists on picker
		picker.render({ force: true });
	});
}

export async function openFilePicker(document: Actor | Item): Promise<string> {
	const path = await pickImagePath(document.img as string);
	// @ts-ignore - img exists on Actor and Item at runtime
	document.update({ img: path });
	return path;
}

export function localize(key: string): string {
	return game.i18n.localize(key);
}
export function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, (character) => {
		switch (character) {
			case "&": return "&amp;";
			case "<": return "&lt;";
			case ">": return "&gt;";
			case '"': return "&quot;";
			case "'": return "&#39;";
			default: return character;
		}
	});
}
