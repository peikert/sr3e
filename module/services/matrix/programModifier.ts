import { totalNumber } from "../../models/common/modifiableNumber";

export function programTargetNumberModifier(source: unknown): number {
    const value = totalNumber(source);
    return value === 0 ? 0 : -Math.abs(value);
}
