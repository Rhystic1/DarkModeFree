export const STORAGE_KEY = "darkModeFree.settings";

export const MODES = Object.freeze({
    DYNAMIC: "dynamic",
    INVERT: "invert",
    OFF: "off",
});

export const DEFAULT_SETTINGS = Object.freeze({
    version: 1,
    enabled: true,
    followSystem: true,
    defaultMode: MODES.DYNAMIC,
    siteRules: {},
});

const VALID_RULE_MODES = new Set(Object.values(MODES));
const VALID_DEFAULT_MODES = new Set([MODES.DYNAMIC, MODES.INVERT]);

export async function getSettings() {
    const stored = await browser.storage.local.get(STORAGE_KEY);
    return normalizeSettings(stored[STORAGE_KEY]);
}

export async function saveSettings(settings) {
    const normalized = normalizeSettings(settings);
    await browser.storage.local.set({ [STORAGE_KEY]: normalized });
    return normalized;
}

export async function updateSettings(mutator) {
    const current = await getSettings();
    const next = await mutator(clone(current));
    return saveSettings(next);
}

export function normalizeSettings(input) {
    const candidate = input && typeof input === "object" ? input : {};
    const siteRules = {};

    const sourceRules = candidate.siteRules && typeof candidate.siteRules === "object"
        ? candidate.siteRules
        : {};

    for (const [rawHost, rawMode] of Object.entries(sourceRules)) {
        const hostname = normalizeDomainRuleHost(rawHost);
        const mode = normalizeRuleMode(rawMode);

        if (hostname && mode) {
            siteRules[hostname] = mode;
        }
    }

    return {
        version: DEFAULT_SETTINGS.version,
        enabled: candidate.enabled !== false,
        followSystem: candidate.followSystem !== false,
        defaultMode: normalizeDefaultMode(candidate.defaultMode),
        siteRules,
    };
}

export function normalizeDefaultMode(mode) {
    return VALID_DEFAULT_MODES.has(mode) ? mode : DEFAULT_SETTINGS.defaultMode;
}

export function normalizeRuleMode(mode) {
    return VALID_RULE_MODES.has(mode) ? mode : null;
}

export function getHostnameFromUrl(urlString) {
    if (typeof urlString !== "string" || !urlString) {
        return "";
    }

    try {
        const url = new URL(urlString);

        if (!isSupportedProtocol(url.protocol)) {
            return "";
        }

        return normalizeDomainRuleHost(url.hostname);
    } catch (error) {
        return "";
    }
}

export function resolveSiteRule(settings, urlString) {
    const hostname = getHostnameFromUrl(urlString);

    if (!hostname) {
        return {
            hostname: "",
            matchedRuleHost: "",
            mode: null,
        };
    }

    const candidates = getHostnameCandidates(hostname);
    const siteRules = normalizeSettings(settings).siteRules;

    for (const candidate of candidates) {
        if (Object.prototype.hasOwnProperty.call(siteRules, candidate)) {
            return {
                hostname,
                matchedRuleHost: candidate,
                mode: siteRules[candidate],
            };
        }
    }

    return {
        hostname,
        matchedRuleHost: "",
        mode: null,
    };
}

export function normalizeDomainRuleHost(value) {
    if (typeof value !== "string") {
        return "";
    }

    let hostname = value.trim().toLowerCase();

    if (!hostname) {
        return "";
    }

    if (hostname.includes("://")) {
        try {
            hostname = new URL(hostname).hostname.toLowerCase();
        } catch (error) {
            return "";
        }
    }

    hostname = hostname.replace(/^\.+|\.+$/g, "");
    hostname = hostname.replace(/:(\d+)$/, "");

    if (!hostname || hostname.includes("/") || hostname.includes("..")) {
        return "";
    }

    if (hostname === "localhost") {
        return hostname;
    }

    if (isIPv4(hostname)) {
        return hostname;
    }

    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(hostname)) {
        return "";
    }

    return hostname;
}

export function getHostnameCandidates(hostname) {
    const normalized = normalizeDomainRuleHost(hostname);

    if (!normalized) {
        return [];
    }

    if (normalized === "localhost" || isIPv4(normalized) || !normalized.includes(".")) {
        return [normalized];
    }

    const labels = normalized.split(".");
    const candidates = [];

    for (let index = 0; index < labels.length - 1; index += 1) {
        const candidate = labels.slice(index).join(".");

        if (index > 0 && looksLikePublicSuffix(candidate)) {
            continue;
        }

        candidates.push(candidate);
    }

    return candidates;
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function isSupportedProtocol(protocol) {
    return protocol === "http:" || protocol === "https:";
}

function isIPv4(hostname) {
    return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname);
}

function looksLikePublicSuffix(candidate) {
    const labels = candidate.split(".");

    if (labels.length !== 2) {
        return false;
    }

    return labels[0].length <= 3 && labels[1].length === 2;
}
