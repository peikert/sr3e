export function languageReadWriteRating(language: number, purchased: number): number {
    return Math.max(Math.floor(language / 2), purchased);
}

export function prepareLanguageReadWrite(language: number, readwrite: {
    value: number;
    purchasedValue: number | null;
}): void {
    readwrite.purchasedValue ??= readwrite.value;
    readwrite.value = languageReadWriteRating(language, readwrite.purchasedValue);
}
