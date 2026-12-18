export const MATRIX_UTILITY_TYPES = [
    "readWrite", "decrypt", "browse", "scan", "deception", "commlink", "analysis", "spoof",
] as const;
export type MatrixUtilityType = (typeof MATRIX_UTILITY_TYPES)[number];

export type MatrixOperation = {
    id: string;
    target: MatrixOperationTarget;
    subsystem: "access" | "control" | "index" | "file" | "periphery" | "special" | "none";
    action: "free" | "simple" | "complex";
    utility: MatrixUtilityType | "none";
    source?: "navigation";
};

export const MATRIX_OPERATION_TARGETS = [
    "host", "file", "access", "device", "ic", "icon", "decker", "commlink", "subsystem", "grid", "deck",
] as const;
export type MatrixOperationTarget = (typeof MATRIX_OPERATION_TARGETS)[number];

export const MATRIX_OPERATIONS: readonly MatrixOperation[] = [
    { id: "editFile", target: "file", subsystem: "file", utility: "readWrite", action: "simple" },
    { id: "decryptFile", target: "file", subsystem: "file", utility: "decrypt", action: "simple" },
    { id: "locateFile", target: "file", subsystem: "index", utility: "browse", action: "complex" },
    { id: "download", target: "file", subsystem: "file", utility: "readWrite", action: "simple" },
    { id: "upload", target: "file", subsystem: "file", utility: "readWrite", action: "simple" },
    { id: "locateDecker", target: "decker", subsystem: "index", utility: "scan", action: "complex" },
    { id: "logoff", target: "host", subsystem: "access", utility: "deception", action: "complex" },
    { id: "tapCall", target: "commlink", subsystem: "special", utility: "commlink", action: "complex" },
    { id: "makeCall", target: "commlink", subsystem: "file", utility: "commlink", action: "complex" },
    { id: "analyzeHost", target: "host", subsystem: "control", utility: "analysis", action: "complex" },
    { id: "searchResource", target: "host", subsystem: "index", utility: "browse", action: "complex" },
    { id: "analyzeIc", target: "ic", subsystem: "control", utility: "analysis", action: "free" },
    { id: "analyzeIcon", target: "icon", subsystem: "control", utility: "analysis", action: "free" },
    { id: "locateIc", target: "ic", subsystem: "index", utility: "analysis", action: "complex" },
    { id: "locateHost", target: "host", subsystem: "index", utility: "browse", action: "complex", source: "navigation" },
    { id: "locateGrid", target: "grid", subsystem: "index", utility: "browse", action: "complex", source: "navigation" },
    { id: "logonHost", target: "host", subsystem: "access", utility: "deception", action: "complex" },
    { id: "logonLtg", target: "grid", subsystem: "access", utility: "deception", action: "complex" },
    { id: "logonRtg", target: "grid", subsystem: "access", utility: "deception", action: "complex" },
    { id: "null", target: "host", subsystem: "control", utility: "deception", action: "complex" },
    { id: "editPeripheral", target: "device", subsystem: "periphery", utility: "spoof", action: "complex" },
    { id: "decryptPeripheral", target: "device", subsystem: "periphery", utility: "decrypt", action: "simple" },
    { id: "locatePeripheral", target: "device", subsystem: "index", utility: "browse", action: "complex" },
    { id: "controlPeripheral", target: "device", subsystem: "periphery", utility: "spoof", action: "complex" },
    { id: "monitorPeripheral", target: "device", subsystem: "periphery", utility: "spoof", action: "simple" },
    { id: "analyzeSecurity", target: "host", subsystem: "control", utility: "analysis", action: "simple" },
    { id: "swapMemory", target: "deck", subsystem: "none", utility: "none", action: "simple" },
    { id: "analyzeSubsystem", target: "subsystem", subsystem: "special", utility: "analysis", action: "simple" },
    { id: "logonAccess", target: "access", subsystem: "access", utility: "deception", action: "complex" },
    { id: "logonDevice", target: "device", subsystem: "access", utility: "deception", action: "complex" },
    { id: "decryptAccess", target: "access", subsystem: "access", utility: "decrypt", action: "simple" },
    { id: "locateAccess", target: "access", subsystem: "index", utility: "browse", action: "complex" },
];

export function matrixOperationsForTarget(target: MatrixOperationTarget): MatrixOperation[] {
    return MATRIX_OPERATIONS.filter((operation) => operation.target === target);
}
