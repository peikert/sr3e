export const MATRIX_SUBSYSTEMS = ["access", "control", "index", "file", "periphery"] as const;
export type MatrixSubsystem = (typeof MATRIX_SUBSYSTEMS)[number];

export type MatrixEntryClass = "easy" | "average" | "difficult";
export type MatrixSecurityCode = "blue" | "green" | "orange" | "red";
export type MatrixAlarmState = "none" | "passive" | "active";
export type MatrixReactionMode = "manual" | "supported" | "automatic";

export type RatedValue = {
    value: number;
    source: "rolled" | "manual";
    formula: string;
};

export type MatrixRatings = {
    securityValue: RatedValue;
    subsystems: Record<MatrixSubsystem, RatedValue>;
};

export type MatrixNetworkNode = {
    id: string;
    kind: "host" | "subsystem" | "file" | "database" | "access" | "slave" | "device" | "other";
    name: string;
    description: string;
    securityNotes: string;
    hiddenFromPlayers: boolean;
    directHostEntry?: boolean;
    image?: string;
    fileLinkTarget?: { hostId: string; nodeId: string };
};

export type MatrixNetworkConnection = {
    id: string;
    fromNodeId: string;
    toNodeId: string;
    label: string;
};

export type MatrixIcConfiguration = {
    id: string;
    name: string;
    rating: number;
    category: "white" | "grey" | "black" | "custom";
    activation: string;
    notes: string;
};

export type MatrixSecurityTrigger = {
    id: string;
    threshold: number;
    alarmState?: Exclude<MatrixAlarmState, "none">;
    activateIcIds: string[];
    description: string;
};

export type MatrixPendingReaction = {
    accountKey: string;
    triggerId: string;
};

export type MatrixHost = {
    id: string;
    name: string;
    gridId?: string;
    description: string;
    operator: string;
    location: string;
    purpose: string;
    gmNotes: string;
    entryClass: MatrixEntryClass;
    securityCode: MatrixSecurityCode;
    ratings: MatrixRatings;
    linkedHostIds: string[];
    networkNodes: MatrixNetworkNode[];
    networkConnections: MatrixNetworkConnection[];
    ic: MatrixIcConfiguration[];
    triggers: MatrixSecurityTrigger[];
    profileId: string;
    updatedAt: number;
    image?: string;
};

export type MatrixGrid = {
    id: string;
    name: string;
};

export type MatrixSecurityProfile = {
    id: string;
    name: string;
    description: string;
    securityCode?: MatrixSecurityCode;
    entryClass?: MatrixEntryClass;
    triggers: MatrixSecurityTrigger[];
    ic: MatrixIcConfiguration[];
};

export type MatrixHostRunState = {
    alarmState: MatrixAlarmState;
    subsystemBonus: number;
    accounts: Record<string, number>;
    activeIcIds: string[];
    pendingReactions: MatrixPendingReaction[];
};

export type MatrixSecurityEvent = {
    id: string;
    timestamp: number;
    round: string;
    hostId: string;
    accountKey: string;
    userName: string;
    matrixAction: string;
    result: string;
    securityImpact: number;
    reaction: string;
    icId: string;
    alarmStateAfter: MatrixAlarmState;
    gmNote: string;
};

export type MatrixRun = {
    id: string;
    name: string;
    status: "draft" | "active" | "completed";
    hostIds: string[];
    currentHostId: string;
    reactionMode: MatrixReactionMode;
    hostStates: Record<string, MatrixHostRunState>;
    gridAccounts?: Record<string, Record<string, number>>;
    events: MatrixSecurityEvent[];
    startedAt?: number;
    completedAt?: number;
    resetAt?: number;
    navigation?: MatrixNavigation;
};

export type MatrixNavigation = {
    knownHostIds: string[];
    knownLinks: Array<{ from: string; to: string }>;
    locations: Record<string, string>;
    participantActorIds?: string[];
    knownNetworkNodes?: Array<{ hostId: string; nodeId: string }>;
    readFiles?: Array<{ hostId: string; nodeId: string }>;
};
