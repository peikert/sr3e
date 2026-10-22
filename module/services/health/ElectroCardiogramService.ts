/**
 * ElectroCardiogramService - Orchestrates ECG canvas animation and health integration.
 * Manages canvas resizing, device pixel ratio scaling, and damage-to-pace mapping.
 */

import { CardiogramAnimationService, type EcgAnimatorOptions } from "./CardiogramAnimationService";
import { calculateHealthPenalty } from "./healthPenalty";

function toHexColor(color: string, fallback: string): string {
	const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
	if (hex) {
		const value = hex[1]!.length === 3
			? hex[1]!.split("").map((digit) => digit + digit).join("")
			: hex[1]!;
		return `#${value}`;
	}

	const rgb = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
	if (!rgb) return fallback;

	return `#${rgb.slice(1, 4)
		.map((channel) => Math.min(255, Number(channel)).toString(16).padStart(2, "0"))
		.join("")}`;
}

function blendHexColors(start: string, end: string, amount: number): string {
	const t = Math.min(1, Math.max(0, amount));
	const channel = (offset: number): string => {
		const from = Number.parseInt(start.slice(offset, offset + 2), 16);
		const to = Number.parseInt(end.slice(offset, offset + 2), 16);
		return Math.round(from + (to - from) * t).toString(16).padStart(2, "0");
	};
	return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const DAMAGE_THRESHOLDS = [1, 3, 6, 10] as const;
const DEFAULT_SEVERITY_COLORS = ["#8acb75", "#e3cf58", "#ed913f", "#e34b55"] as const;

export interface ElectroCardiogramServiceOptions {
	highlightColor?: string;
	accentColor?: string;
}

/**
 * Service to manage ECG visualization tied to character health state.
 */
export class ElectroCardiogramService {
	private ecgCanvas: HTMLCanvasElement;
	private ecgPointCanvas: HTMLCanvasElement;
	private ctxLine: CanvasRenderingContext2D;
	private ctxPoint: CanvasRenderingContext2D;
	private resizeObserver: ResizeObserver;
	private isResizing: boolean = false;
	private readonly highlightColor: string;
	private readonly accentColor: string;
	private readonly severityColors: readonly string[];
	private readonly containerElement: HTMLElement;

	public ecgAnimator: CardiogramAnimationService;

	constructor(
		ecgCanvas: HTMLCanvasElement,
		ecgPointCanvas: HTMLCanvasElement,
		containerElement: HTMLElement,
		options: ElectroCardiogramServiceOptions = {}
	) {
		this.ecgCanvas = ecgCanvas;
		this.ecgPointCanvas = ecgPointCanvas;
		this.containerElement = containerElement;

		this.ctxLine = ecgCanvas.getContext("2d")!;
		this.ctxPoint = ecgPointCanvas.getContext("2d")!;

		// Get colors from CSS variables or use defaults
		const computedStyle = getComputedStyle(document.documentElement);
		this.highlightColor = toHexColor(options.highlightColor
			?? (computedStyle.getPropertyValue("--health-highlight-color-primary").trim() || "#4bd0ff"), "#4bd0ff");
		this.accentColor = toHexColor(options.accentColor
			?? (computedStyle.getPropertyValue("--accent-color-tertiary").trim() || "#0066ff"), "#0066ff");
		this.severityColors = DEFAULT_SEVERITY_COLORS.map((fallback, index) => {
			const severity = ["light", "medium", "serious", "deadly"][index]!;
			return toHexColor(
				computedStyle.getPropertyValue(`--health-severity-${severity}-color`).trim() || fallback,
				fallback
			);
		});

		// Initialize the animator
		const animatorOptions: EcgAnimatorOptions = {
			freq: 1.5,
			amp: 20,
			lineWidth: 2,
			bottomColor: this.highlightColor,
			topColor: this.accentColor,
		};

		this.ecgAnimator = new CardiogramAnimationService(
			ecgCanvas,
			ecgPointCanvas,
			animatorOptions
		);
		containerElement.style.setProperty("--ecg-health-color", this.highlightColor);

		// Setup resize observer
		this.resizeObserver = new ResizeObserver(() => {
			if (this.isResizing) return;
			this.isResizing = true;

			requestAnimationFrame(() => {
				this.resizeCanvas();
				this.isResizing = false;
			});
		});

		this.resizeObserver.observe(containerElement);

		// Initial resize
		this.resizeCanvas();

		// Start animation
		this.ecgAnimator.start();
	}

	/**
	 * Resize canvases to match display size with device pixel ratio scaling.
	 */
	private resizeCanvas(): void {
		const wRatio = window.devicePixelRatio || 1;

		// Store animation state
		const wasAnimating = this.ecgAnimator.isAnimating;

		// Temporarily stop animation during resize
		if (wasAnimating) {
			this.ecgAnimator.stop();
		}

		const resize = (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void => {
			const displayWidth = canvas.offsetWidth;
			const displayHeight = canvas.offsetHeight;
			const width = displayWidth * wRatio;
			const height = displayHeight * wRatio;

			// Only resize if dimensions actually changed
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}

			// Reset transform and apply scaling
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.scale(wRatio, wRatio);
		};

		resize(this.ecgCanvas, this.ctxLine);
		resize(this.ecgPointCanvas, this.ctxPoint);

		// Update animator dimensions
		this.ecgAnimator.updateDimensions(
			this.ecgCanvas.offsetWidth,
			this.ecgCanvas.offsetHeight
		);

		// Restart animation if it was running
		if (wasAnimating) {
			setTimeout(() => {
				this.ecgAnimator.start();
			}, 10);
		}
	}

	/**
	 * Calculate penalty modifier based on damage levels.
	 * Also updates ECG pace to reflect health state.
	 *
	 * Stun and physical are competing independent tracks — the higher of the two drives the ECG:
	 * - 0–9: smooth per-box escalation (healthy → frantic)
	 * - 10:  row fully filled — KO threshold, slow unconscious heartbeat
	 */
	calculatePenalty(stun: number, physical: number, overflow = 0, body = 0): number {
		this.setEcgForDamage(stun, physical);
		this.setEcgColor(stun, physical, overflow, body);
		return calculateHealthPenalty(stun, physical);
	}

	private setEcgColor(stun: number, physical: number, overflow: number, body: number): void {
		const damage = Math.max(stun, physical);
		let lineColor = this.highlightColor;
		for (let index = 0; index < DAMAGE_THRESHOLDS.length; index++) {
			const threshold = DAMAGE_THRESHOLDS[index]!;
			if (damage <= threshold) {
				const previousThreshold = index === 0 ? 0 : DAMAGE_THRESHOLDS[index - 1]!;
				const previousColor = index === 0 ? this.highlightColor : this.severityColors[index - 1]!;
				const progress = (damage - previousThreshold) / (threshold - previousThreshold);
				lineColor = blendHexColors(previousColor, this.severityColors[index]!, progress);
				break;
			}
			lineColor = this.severityColors[index]!;
		}
		if (overflow > 0) {
			const overflowProgress = Math.min(1, overflow / Math.max(body, 1));
			lineColor = blendHexColors(this.severityColors[3]!, "#ff334d", overflowProgress);
		}
		const peakColor = blendHexColors(this.accentColor, lineColor, 0.75);

		this.ecgAnimator.setBottomColor(lineColor);
		this.ecgAnimator.setTopColor(peakColor);
		this.containerElement.style.setProperty("--ecg-health-color", lineColor);
	}

	/**
	 * Set ECG pace driven by whichever track (stun or physical) is higher.
	 * Each track independently escalates 0–9, with 10 (all boxes filled) as KO (slow).
	 */
	private setEcgForDamage(stun: number, physical: number): void {
		const degree = Math.max(stun, physical);

		if (degree >= 10) {
			// All boxes filled — KO, slow heartbeat
			this.setPace(1, 8);
			return;
		}

		// Boxes 0–9: smooth per-box escalation
		const t = degree / 10;
		this.setPace(1.5 + t * 8.5, 20 + t * 20);
	}

	/**
	 * Set ECG animation frequency and amplitude.
	 */
	private setPace(freq: number, amp: number): void {
		this.ecgAnimator.setFrequency(freq);
		this.ecgAnimator.setAmplitude(amp);
	}

	/**
	 * Display flatline (character death).
	 */
	flatline(): void {
		this.ecgAnimator.flatline();
	}

	/**
	 * Resume normal ECG animation.
	 */
	resume(): void {
		this.ecgAnimator.resume();
	}

	/**
	 * Clean up resources.
	 */
	destroy(): void {
		this.ecgAnimator.stop();
		this.resizeObserver.disconnect();
	}
}

export default ElectroCardiogramService;
