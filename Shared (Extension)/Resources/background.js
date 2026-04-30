import {
    getSettings,
    normalizeDefaultMode,
    normalizeDomainRuleHost,
    normalizeRuleMode,
    resolveSiteRule,
    saveSettings,
    updateSettings,
} from "./settings.js";

initialize().catch((error) => {
    console.error("DarkModeFree failed to initialize.", error);
});

browser.runtime.onInstalled.addListener(() => {
    initialize();
});

if (browser.runtime.onStartup) {
    browser.runtime.onStartup.addListener(() => {
        initialize();
    });
}

browser.runtime.onMessage.addListener((message) => {
    if (!message || typeof message.type !== "string") {
        return undefined;
    }

    switch (message.type) {
    case "get-state":
        return getState(message.url);
    case "get-site-rules":
        return getSiteRules();
    case "set-global-enabled":
        return setGlobalEnabled(message.enabled);
    case "set-follow-system":
        return setFollowSystem(message.followSystem);
    case "set-default-mode":
        return setDefaultMode(message.mode);
    case "set-site-rule":
        return setSiteRule(message.hostname, message.mode);
    case "remove-site-rule":
        return removeSiteRule(message.hostname);
    case "open-options-page":
        return openOptionsPage();
    default:
        return undefined;
    }
});

async function initialize() {
    const settings = await getSettings();
    await saveSettings(settings);
}

async function getState(url) {
    const settings = await getSettings();

    return {
        settings,
        site: url ? resolveSiteRule(settings, url) : {
            hostname: "",
            matchedRuleHost: "",
            mode: null,
        },
    };
}

async function getSiteRules() {
    const settings = await getSettings();

    return {
        siteRules: settings.siteRules,
    };
}

async function setGlobalEnabled(enabled) {
    return mutateSettings((settings) => {
        settings.enabled = Boolean(enabled);
        return settings;
    });
}

async function setFollowSystem(followSystem) {
    return mutateSettings((settings) => {
        settings.followSystem = Boolean(followSystem);
        return settings;
    });
}

async function setDefaultMode(mode) {
    const normalizedMode = normalizeDefaultMode(mode);

    return mutateSettings((settings) => {
        settings.defaultMode = normalizedMode;
        return settings;
    });
}

async function setSiteRule(hostname, mode) {
    const normalizedHostname = normalizeDomainRuleHost(hostname);
    const normalizedMode = normalizeRuleMode(mode);

    if (!normalizedHostname || !normalizedMode) {
        return {
            ok: false,
            error: "Invalid site rule.",
        };
    }

    return mutateSettings((settings) => {
        settings.siteRules[normalizedHostname] = normalizedMode;
        return settings;
    });
}

async function removeSiteRule(hostname) {
    const normalizedHostname = normalizeDomainRuleHost(hostname);

    if (!normalizedHostname) {
        return {
            ok: false,
            error: "Invalid site rule.",
        };
    }

    return mutateSettings((settings) => {
        delete settings.siteRules[normalizedHostname];
        return settings;
    });
}

async function openOptionsPage() {
    await browser.runtime.openOptionsPage();

    return {
        ok: true,
    };
}

async function mutateSettings(mutator) {
    const settings = await updateSettings(mutator);
    await broadcastSettingsUpdated();

    return {
        ok: true,
        settings,
    };
}

async function broadcastSettingsUpdated() {
    const tabs = await browser.tabs.query({});

    await Promise.all(tabs.map((tab) => {
        if (!tab.id) {
            return Promise.resolve();
        }

        return browser.tabs.sendMessage(tab.id, { type: "settings-updated" }).catch(() => undefined);
    }));
}
