const engine = new window.DarkModeFreeThemeEngine(document);
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
const THEME_ATTRIBUTE_FILTER = ["class", "style", "data-theme", "data-color-mode", "data-bs-theme", "theme", "color-theme"];
const THEME_HOST_SELECTOR = "[data-theme], [data-color-mode], [data-bs-theme], [theme], [color-theme], #app, #root, #__next, #__nuxt";

let currentState = null;
let pageState = createPageState();
let currentUrl = location.href;
let applyStateTimer = 0;
let themeObserver = null;
const observedThemeTargets = new Set();

initialize();

browser.runtime.onMessage.addListener((message) => {
    if (!message || typeof message.type !== "string") {
        return undefined;
    }

    if (message.type === "settings-updated") {
        return refreshState();
    }

    if (message.type === "get-page-state") {
        return Promise.resolve(pageState);
    }

    return undefined;
});

systemTheme.addEventListener("change", () => {
    applyState();
});

document.addEventListener("readystatechange", () => {
    observeThemeTargets();

    if (document.readyState === "interactive" || document.readyState === "complete") {
        scheduleApplyState();
    }
});

window.addEventListener("load", () => {
    observeThemeTargets();
    scheduleApplyState(180);
});

window.addEventListener("popstate", onNavigation);
window.addEventListener("hashchange", onNavigation);
wrapHistoryMethod("pushState");
wrapHistoryMethod("replaceState");

async function initialize() {
    observeThemeTargets();
    await refreshState();
}

async function refreshState() {
    try {
        currentState = await browser.runtime.sendMessage({
            type: "get-state",
            url: location.href,
        });

        applyState();
    } catch (error) {
        console.debug("DarkModeFree could not refresh page settings.", error);
    }

    return pageState;
}

function applyState() {
    if (!currentState || !currentState.settings) {
        return;
    }

    const settings = currentState.settings;
    const site = currentState.site || {
        hostname: "",
        matchedRuleHost: "",
        mode: null,
    };

    const systemDark = systemTheme.matches;
    const hasExplicitSiteMode = typeof site.mode === "string";
    const requestedMode = site.mode || settings.defaultMode;
    const inspection = inspectNativeDarkPage();
    const supported = Boolean(site.hostname);

    let status = "active";
    let appliedMode = requestedMode;

    if (!settings.enabled) {
        status = "disabled";
        appliedMode = "off";
        engine.clear();
    } else if (settings.followSystem && !systemDark) {
        status = "system-light";
        appliedMode = "off";
        engine.clear();
    } else if (requestedMode === "off") {
        status = "site-off";
        appliedMode = "off";
        engine.clear();
    } else if (!hasExplicitSiteMode && inspection.isDarkPage) {
        status = "already-dark";
        appliedMode = "off";
        engine.clear();
    } else if (requestedMode === "invert") {
        status = "active";
        appliedMode = "invert";
        engine.setPageDark(false);
        if (engine.getMode() !== "invert") {
            engine.apply("invert");
        }
    } else {
        status = "active";
        appliedMode = "dynamic";
        engine.setPageDark(false);
        if (engine.getMode() !== "dynamic") {
            engine.apply("dynamic");
        }
    }

    pageState = createPageState({
        url: location.href,
        hostname: site.hostname,
        matchedRuleHost: site.matchedRuleHost,
        siteRuleMode: site.mode,
        requestedMode,
        appliedMode,
        status,
        pageAlreadyDark: inspection.isDarkPage,
        supported,
        globalEnabled: settings.enabled,
        followSystem: settings.followSystem,
        systemDark,
    });
}

function inspectNativeDarkPage() {
    return engine.inspectPage({
        skipVisualAnalysis: engine.isActive(),
    });
}

function scheduleApplyState(delay = 72) {
    if (applyStateTimer) {
        window.clearTimeout(applyStateTimer);
    }

    applyStateTimer = window.setTimeout(() => {
        applyStateTimer = 0;
        applyState();
    }, delay);
}

function observeThemeTargets() {
    if (!themeObserver && document.documentElement) {
        themeObserver = new MutationObserver((records) => {
            let shouldRefresh = false;

            for (const record of records) {
                if (record.type === "childList") {
                    observeThemeTargets();

                    if (hasThemeRelevantAddition(record.addedNodes)) {
                        shouldRefresh = true;
                    }

                    continue;
                }

                if (record.type === "attributes") {
                    shouldRefresh = true;
                }
            }

            if (shouldRefresh) {
                scheduleApplyState();
            }
        });
    }

    observeThemeTarget(document.documentElement, true);
    observeThemeTarget(document.body, true);
    observeThemeTarget(document.getElementById("app"));
    observeThemeTarget(document.getElementById("root"));
    observeThemeTarget(document.getElementById("__next"));
    observeThemeTarget(document.getElementById("__nuxt"));
    observeThemeTarget(document.querySelector("[data-theme]"));
    observeThemeTarget(document.querySelector("[data-color-mode]"));
    observeThemeTarget(document.querySelector("[data-bs-theme]"));
}

function observeThemeTarget(target, watchChildList = false) {
    if (!themeObserver || !(target instanceof Element) || observedThemeTargets.has(target)) {
        return;
    }

    observedThemeTargets.add(target);
    themeObserver.observe(target, {
        attributes: true,
        attributeFilter: THEME_ATTRIBUTE_FILTER,
        childList: watchChildList,
    });
}

function hasThemeRelevantAddition(nodes) {
    for (const node of nodes) {
        if (!(node instanceof Element)) {
            continue;
        }

        if (isThemeRelevantElement(node) || node.querySelector(THEME_HOST_SELECTOR)) {
            return true;
        }
    }

    return false;
}

function isThemeRelevantElement(element) {
    return element.matches(THEME_HOST_SELECTOR);
}

function onNavigation() {
    if (location.href === currentUrl) {
        return;
    }

    currentUrl = location.href;
    refreshState();
}

function wrapHistoryMethod(methodName) {
    const originalMethod = history[methodName];

    history[methodName] = function(...args) {
        const result = originalMethod.apply(this, args);
        queueMicrotask(onNavigation);
        return result;
    };
}

function createPageState(overrides = {}) {
    return {
        url: location.href,
        hostname: "",
        matchedRuleHost: "",
        siteRuleMode: null,
        requestedMode: "dynamic",
        appliedMode: "off",
        status: "loading",
        pageAlreadyDark: false,
        supported: false,
        globalEnabled: true,
        followSystem: true,
        systemDark: systemTheme.matches,
        ...overrides,
    };
}
