import { MODES } from "./settings.js";

const elements = {
    enabled: document.getElementById("enabled"),
    followSystem: document.getElementById("follow-system"),
    defaultMode: document.getElementById("default-mode"),
    sitePanel: document.getElementById("site-panel"),
    siteHost: document.getElementById("site-host"),
    siteEnabled: document.getElementById("site-enabled"),
    siteScope: document.getElementById("site-scope"),
    siteMode: document.getElementById("site-mode"),
    resetSite: document.getElementById("reset-site"),
    openOptions: document.getElementById("open-options"),
    statusMessage: document.getElementById("status-message"),
};

const state = {
    activeTab: null,
    browserState: null,
    pageState: null,
};

initialize().catch((error) => {
    elements.statusMessage.textContent = "DarkModeFree could not read the active tab.";
    console.error(error);
});

async function initialize() {
    bindEvents();
    await refresh();
}

function bindEvents() {
    elements.enabled.addEventListener("change", async () => {
        await browser.runtime.sendMessage({
            type: "set-global-enabled",
            enabled: elements.enabled.checked,
        });

        await refresh();
    });

    elements.followSystem.addEventListener("change", async () => {
        await browser.runtime.sendMessage({
            type: "set-follow-system",
            followSystem: elements.followSystem.checked,
        });

        await refresh();
    });

    elements.defaultMode.addEventListener("change", async () => {
        await browser.runtime.sendMessage({
            type: "set-default-mode",
            mode: elements.defaultMode.value,
        });

        await refresh();
    });

    elements.siteEnabled.addEventListener("change", async () => {
        const site = state.browserState && state.browserState.site;

        if (!site || !site.hostname) {
            return;
        }

        await browser.runtime.sendMessage({
            type: "set-site-rule",
            hostname: site.hostname,
            mode: elements.siteEnabled.checked ? elements.siteMode.value : MODES.OFF,
        });

        await refresh();
    });

    elements.siteMode.addEventListener("change", async () => {
        const site = state.browserState && state.browserState.site;

        if (!site || !site.hostname) {
            return;
        }

        await browser.runtime.sendMessage({
            type: "set-site-rule",
            hostname: site.hostname,
            mode: elements.siteMode.value,
        });

        await refresh();
    });

    elements.resetSite.addEventListener("click", async () => {
        const site = state.browserState && state.browserState.site;

        if (!site || !site.hostname) {
            return;
        }

        await browser.runtime.sendMessage({
            type: "remove-site-rule",
            hostname: site.hostname,
        });

        await refresh();
    });

    elements.openOptions.addEventListener("click", async () => {
        await browser.runtime.sendMessage({ type: "open-options-page" });
    });
}

async function refresh() {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    state.activeTab = tabs[0] || null;

    const url = state.activeTab && typeof state.activeTab.url === "string"
        ? state.activeTab.url
        : "";

    const [browserState, pageState] = await Promise.all([
        browser.runtime.sendMessage({ type: "get-state", url }),
        state.activeTab && state.activeTab.id
            ? browser.tabs.sendMessage(state.activeTab.id, { type: "get-page-state" }).catch(() => null)
            : Promise.resolve(null),
    ]);

    state.browserState = browserState;
    state.pageState = pageState;

    render();
}

function render() {
    const settings = state.browserState.settings;
    const site = state.browserState.site;
    const supported = Boolean(site.hostname);
    const explicitSiteMode = site.mode;
    const siteEnabled = explicitSiteMode !== MODES.OFF;
    const activeSiteMode = explicitSiteMode && explicitSiteMode !== MODES.OFF
        ? explicitSiteMode
        : settings.defaultMode;

    elements.enabled.checked = settings.enabled;
    elements.followSystem.checked = settings.followSystem;
    elements.defaultMode.value = settings.defaultMode;

    elements.siteHost.textContent = supported
        ? site.hostname
        : "Open a normal website tab to set site-specific rules.";

    elements.siteEnabled.checked = supported && siteEnabled;
    elements.siteEnabled.disabled = !supported;
    elements.siteMode.value = activeSiteMode;
    elements.siteMode.disabled = !supported || !elements.siteEnabled.checked;
    elements.resetSite.disabled = !supported || !explicitSiteMode;

    if (!supported) {
        elements.siteScope.textContent = "Per-site controls are unavailable on this page.";
    } else if (site.matchedRuleHost) {
        elements.siteScope.textContent = `Rule source: ${site.matchedRuleHost}`;
    } else {
        elements.siteScope.textContent = "Using the default mode for this site.";
    }

    elements.statusMessage.textContent = buildStatusMessage(settings, site, state.pageState);
}

function buildStatusMessage(settings, site, pageState) {
    if (!site.hostname) {
        return "DarkModeFree is ready. Open any website to configure this popup.";
    }

    if (!settings.enabled) {
        return "DarkModeFree is off everywhere until you re-enable it.";
    }

    if (settings.followSystem && pageState && pageState.systemDark === false) {
        return "Paused because follow system theme is on and macOS is in light appearance.";
    }

    if (site.mode === MODES.OFF) {
        return `DarkModeFree is disabled on ${site.hostname}.`;
    }

    if (pageState && pageState.status === "already-dark") {
        return `${site.hostname} appears to use a native dark theme, so DarkModeFree stayed off.`;
    }

    if (pageState && pageState.appliedMode === MODES.INVERT) {
        return `Smart invert is active on ${site.hostname}.`;
    }

    if (pageState && pageState.appliedMode === MODES.DYNAMIC) {
        return `Dynamic dark mode is active on ${site.hostname}.`;
    }

    return `DarkModeFree is ready for ${site.hostname}.`;
}
