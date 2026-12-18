type QuantifiedItem = {
    type?: string;
    system: {
        quantity?: number;
        portability?: { weight?: number };
    };
};

export function gadgetQuantity(item: QuantifiedItem): number {
    return item.type === "gadget" ? item.system.quantity ?? 1 : 1;
}

export function inventoryItemWeight(item: QuantifiedItem): number {
    return (item.system.portability?.weight ?? 0) * gadgetQuantity(item);
}
