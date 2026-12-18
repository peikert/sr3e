type FloatingMenuParams = {
	anchor: HTMLElement | undefined;
	align?: "left" | "right";
};

const MARGIN = 4;

// Moves the node to <body> and positions it fixed next to its anchor, so it overlays
// the layout instead of growing the row/section it was opened from.
export function floatingMenu(node: HTMLElement, params: FloatingMenuParams) {
	let current = params;
	document.body.appendChild(node);
	node.style.position = "fixed";
	node.style.zIndex = "10000";

	function place(): void {
		const anchor = current.anchor;
		if (!anchor) return;
		const rect = anchor.getBoundingClientRect();
		const width = node.offsetWidth;
		const height = node.offsetHeight;

		let left = current.align === "left" ? rect.left : rect.right - width;
		left = Math.max(MARGIN, Math.min(left, window.innerWidth - width - MARGIN));

		const spaceBelow = window.innerHeight - rect.bottom;
		const openUp = spaceBelow < height + MARGIN && rect.top > spaceBelow;
		let top = openUp ? rect.top - height - MARGIN : rect.bottom + MARGIN;
		top = Math.max(MARGIN, Math.min(top, window.innerHeight - height - MARGIN));

		node.style.left = `${left}px`;
		node.style.top = `${top}px`;
	}

	place();
	window.addEventListener("resize", place);

	return {
		update(next: FloatingMenuParams) {
			current = next;
			place();
		},
		destroy() {
			window.removeEventListener("resize", place);
			node.remove();
		},
	};
}
