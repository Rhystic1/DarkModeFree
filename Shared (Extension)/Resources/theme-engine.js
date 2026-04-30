(function() {
    const STYLE_ID = "dmf-engine-style";
    const MODE_ATTR = "data-dmf-mode";
    const ACTIVE_ATTR = "data-dmf-active";
    const PAGE_DARK_ATTR = "data-dmf-page-dark";

    const MEDIA_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "PICTURE", "OBJECT", "EMBED", "IFRAME"]);
    const SURFACE_TAGS = new Set(["ARTICLE", "ASIDE", "BUTTON", "CARD", "CODE", "DETAILS", "DIV", "FIELDSET", "FOOTER", "FORM", "HEADER", "LI", "MAIN", "NAV", "PRE", "SECTION", "SUMMARY", "TD", "TH"]);

    const STYLE_RULES = [
        ["data-dmf-bg", "--dmf-bg"],
        ["data-dmf-color", "--dmf-color"],
        ["data-dmf-border", "--dmf-border"],
        ["data-dmf-fill", "--dmf-fill"],
        ["data-dmf-stroke", "--dmf-stroke"],
    ];
    const THEME_SIGNAL_ATTRIBUTES = ["data-theme", "data-color-mode", "data-bs-theme", "theme", "color-theme"];
    const ENGINE_OBSERVED_ATTRIBUTES = ["class", "style", "hidden", "data-theme", "data-color-mode", "data-bs-theme", "theme", "color-theme"];

    const BASE_STYLE = `
        :root[data-dmf-active="1"] {
            color-scheme: dark !important;
            --dmf-page-bg: rgb(17, 19, 24);
            --dmf-page-surface: rgb(26, 30, 36);
            --dmf-page-text: rgb(233, 236, 240);
            --dmf-page-muted: rgb(167, 175, 188);
            --dmf-page-border: rgba(112, 123, 142, 0.55);
            --dmf-page-link: rgb(135, 181, 255);
            --dmf-page-selection: rgba(72, 118, 199, 0.48);
        }

        :root[data-dmf-active="1"][data-dmf-mode="dynamic"],
        :root[data-dmf-active="1"][data-dmf-mode="dynamic"] body {
            background-color: var(--dmf-page-bg) !important;
            color: var(--dmf-page-text) !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="dynamic"] body {
            min-height: 100vh;
            accent-color: rgb(114, 166, 255);
            caret-color: var(--dmf-page-text);
        }

        :root[data-dmf-active="1"][data-dmf-mode="dynamic"] a:not([data-dmf-color]) {
            color: var(--dmf-page-link) !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="dynamic"] :is(input, textarea, select, button) {
            background-color: var(--dmf-page-surface) !important;
            color: var(--dmf-page-text) !important;
            border-color: var(--dmf-page-border) !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="dynamic"] :is(input, textarea)::placeholder {
            color: var(--dmf-page-muted) !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="dynamic"] ::selection {
            background-color: var(--dmf-page-selection) !important;
            color: rgb(255, 255, 255) !important;
        }

        :root[data-dmf-active="1"] [data-dmf-bg] {
            background-color: var(--dmf-bg) !important;
        }

        :root[data-dmf-active="1"] [data-dmf-color] {
            color: var(--dmf-color) !important;
            -webkit-text-fill-color: var(--dmf-color) !important;
        }

        :root[data-dmf-active="1"] [data-dmf-border] {
            border-color: var(--dmf-border) !important;
            outline-color: var(--dmf-border) !important;
        }

        :root[data-dmf-active="1"] [data-dmf-fill] {
            fill: var(--dmf-fill) !important;
        }

        :root[data-dmf-active="1"] [data-dmf-stroke] {
            stroke: var(--dmf-stroke) !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="invert"] {
            background: rgb(17, 19, 24) !important;
            filter: invert(1) hue-rotate(180deg) !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="invert"] body {
            background: transparent !important;
        }

        :root[data-dmf-active="1"][data-dmf-mode="invert"] :is(img, picture, video, canvas, iframe, object, embed, svg, [style*="background-image"], [data-dmf-noinvert]) {
            filter: invert(1) hue-rotate(180deg) !important;
        }
    `;

    class DarkModeFreeThemeEngine {
        constructor(doc) {
            this.document = doc;
            this.currentMode = "off";
            this.observer = null;
            this.pendingRoots = new Set();
            this.processScheduled = false;
            this.processPendingRoots = this.processPendingRoots.bind(this);
        }

        apply(mode) {
            this.ensureStyle();

            if (mode === "invert") {
                this.disconnectObserver();
                this.clearDynamicMarks();
                this.setMode("invert");
                return;
            }

            if (mode === "dynamic") {
                this.setMode("dynamic");
                this.observe();
                this.queueRoot(this.document.documentElement);
                return;
            }

            this.clear();
        }

        clear() {
            this.currentMode = "off";
            this.disconnectObserver();
            this.clearDynamicMarks();

            const root = this.document.documentElement;

            if (!root) {
                return;
            }

            root.removeAttribute(MODE_ATTR);
            root.removeAttribute(ACTIVE_ATTR);
            root.removeAttribute(PAGE_DARK_ATTR);
        }

        isActive() {
            const root = this.document.documentElement;
            return Boolean(root && root.getAttribute(ACTIVE_ATTR) === "1");
        }

        getMode() {
            return this.currentMode;
        }

        inspectPage(options = {}) {
            const skipVisualAnalysis = Boolean(options.skipVisualAnalysis);
            const nodes = getThemeInspectionNodes(this.document);
            const hasNativeDarkSignal = detectNativeDarkThemeSignal(getThemeSignalNodes(this.document));

            if (skipVisualAnalysis) {
                return {
                    background: null,
                    text: null,
                    hasNativeDarkSignal,
                    usedVisualAnalysis: false,
                    isDarkPage: hasNativeDarkSignal,
                };
            }

            let background = null;
            let text = null;
            let prefersDarkControls = false;

            for (const node of nodes) {
                const computed = getComputedStyle(node);

                if (!shouldInspectThemeNode(node, computed)) {
                    continue;
                }

                const backgroundColor = parseColor(computed.backgroundColor);
                const textColor = parseColor(computed.color);

                if (computed.colorScheme && computed.colorScheme.includes("dark")) {
                    prefersDarkControls = true;
                }

                if (backgroundColor && backgroundColor.a > 0.12) {
                    if (!background || getLuminance(backgroundColor) < getLuminance(background)) {
                        background = backgroundColor;
                    }
                }

                if (textColor && textColor.a > 0.12) {
                    if (!text || getLuminance(textColor) > getLuminance(text)) {
                        text = textColor;
                    }
                }
            }

            if (!background) {
                background = { r: 255, g: 255, b: 255, a: 1 };
            }

            if (!text) {
                text = { r: 0, g: 0, b: 0, a: 1 };
            }

            const backgroundLuminance = getLuminance(background);
            const textLuminance = getLuminance(text);
            const isDarkPage = backgroundLuminance < 0.28 && textLuminance > 0.62;
            const isLikelyDarkPage = prefersDarkControls && backgroundLuminance < 0.36 && textLuminance > 0.55;

            return {
                background,
                text,
                hasNativeDarkSignal,
                usedVisualAnalysis: true,
                isDarkPage: hasNativeDarkSignal || isDarkPage || isLikelyDarkPage,
            };
        }

        setPageDark(isDarkPage) {
            const root = this.document.documentElement;

            if (!root) {
                return;
            }

            root.toggleAttribute(PAGE_DARK_ATTR, Boolean(isDarkPage));
        }

        ensureStyle() {
            if (this.document.getElementById(STYLE_ID)) {
                return;
            }

            const style = this.document.createElement("style");
            style.id = STYLE_ID;
            style.textContent = BASE_STYLE;

            const parent = this.document.head || this.document.documentElement;

            if (parent) {
                parent.append(style);
            }
        }

        setMode(mode) {
            const root = this.document.documentElement;

            if (!root) {
                return;
            }

            this.currentMode = mode;
            root.setAttribute(ACTIVE_ATTR, "1");
            root.setAttribute(MODE_ATTR, mode);
        }

        withSuspendedStyles(callback) {
            const root = this.document.documentElement;

            if (!root || root.getAttribute(ACTIVE_ATTR) !== "1") {
                return callback();
            }

            root.removeAttribute(ACTIVE_ATTR);

            try {
                return callback();
            } finally {
                root.setAttribute(ACTIVE_ATTR, "1");
            }
        }

        observe() {
            if (this.observer || !this.document.documentElement) {
                return;
            }

            this.observer = new MutationObserver((records) => {
                for (const record of records) {
                    if (record.type === "attributes" && record.target instanceof Element) {
                        this.queueRoot(record.target);
                    }

                    if (record.type === "childList") {
                        for (const node of record.addedNodes) {
                            if (node instanceof Element) {
                                this.queueRoot(node);
                            }
                        }
                    }
                }
            });

            this.observer.observe(this.document.documentElement, {
                subtree: true,
                childList: true,
                attributes: true,
                attributeFilter: ENGINE_OBSERVED_ATTRIBUTES,
            });
        }

        disconnectObserver() {
            if (this.observer) {
                this.observer.disconnect();
                this.observer = null;
            }

            this.pendingRoots.clear();
            this.processScheduled = false;
        }

        queueRoot(root) {
            if (this.currentMode !== "dynamic" || !(root instanceof Element)) {
                return;
            }

            this.pendingRoots.add(root);

            if (this.processScheduled) {
                return;
            }

            this.processScheduled = true;

            if (typeof window.requestIdleCallback === "function") {
                window.requestIdleCallback(this.processPendingRoots, { timeout: 150 });
                return;
            }

            window.setTimeout(this.processPendingRoots, 32);
        }

        processPendingRoots() {
            this.processScheduled = false;

            if (this.currentMode !== "dynamic") {
                return;
            }

            const roots = Array.from(this.pendingRoots);
            this.pendingRoots.clear();

            this.withSuspendedStyles(() => {
                for (const root of roots) {
                    this.walk(root, (element) => {
                        this.processElement(element);
                    });
                }
            });
        }

        walk(root, visitor) {
            if (!(root instanceof Element)) {
                return;
            }

            visitor(root);

            const walker = this.document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            let current = walker.nextNode();

            while (current) {
                visitor(current);
                current = walker.nextNode();
            }
        }

        processElement(element) {
            if (!element.isConnected) {
                return;
            }

            if (element instanceof SVGElement) {
                this.processSvgElement(element);
                return;
            }

            if (!(element instanceof HTMLElement) || MEDIA_TAGS.has(element.tagName)) {
                return;
            }

            const computed = getComputedStyle(element);
            const backgroundColor = parseColor(computed.backgroundColor);
            const textColor = parseColor(computed.color);
            const borderColor = parseColor(computed.borderTopColor);
            const hasBackgroundImage = computed.backgroundImage && computed.backgroundImage !== "none";
            const borderWidth = Math.max(
                parseFloat(computed.borderTopWidth) || 0,
                parseFloat(computed.borderRightWidth) || 0,
                parseFloat(computed.borderBottomWidth) || 0,
                parseFloat(computed.borderLeftWidth) || 0,
            );

            if (backgroundColor && shouldDarkenBackground(backgroundColor, element, hasBackgroundImage)) {
                this.setStyleRule(element, "data-dmf-bg", "--dmf-bg", formatColor(makeDarkSurface(backgroundColor)));
            } else {
                this.clearStyleRule(element, "data-dmf-bg", "--dmf-bg");
            }

            if (textColor && shouldLightenText(textColor)) {
                this.setStyleRule(element, "data-dmf-color", "--dmf-color", formatColor(makeReadableText(textColor)));
            } else {
                this.clearStyleRule(element, "data-dmf-color", "--dmf-color");
            }

            if (borderWidth > 0 && borderColor && shouldSoftenBorder(borderColor)) {
                this.setStyleRule(element, "data-dmf-border", "--dmf-border", formatColor(makeBorder(borderColor)));
            } else {
                this.clearStyleRule(element, "data-dmf-border", "--dmf-border");
            }
        }

        processSvgElement(element) {
            const computed = getComputedStyle(element);
            const fill = parseColor(computed.fill);
            const stroke = parseColor(computed.stroke);

            if (fill && shouldLightenText(fill)) {
                this.setStyleRule(element, "data-dmf-fill", "--dmf-fill", formatColor(makeReadableText(fill)));
            } else {
                this.clearStyleRule(element, "data-dmf-fill", "--dmf-fill");
            }

            if (stroke && shouldLightenText(stroke)) {
                this.setStyleRule(element, "data-dmf-stroke", "--dmf-stroke", formatColor(makeReadableText(stroke)));
            } else {
                this.clearStyleRule(element, "data-dmf-stroke", "--dmf-stroke");
            }
        }

        setStyleRule(element, attribute, property, value) {
            if (element.getAttribute(attribute) !== "1") {
                element.setAttribute(attribute, "1");
            }

            if (element.style.getPropertyValue(property) !== value) {
                element.style.setProperty(property, value);
            }
        }

        clearStyleRule(element, attribute, property) {
            const hasAttribute = element.hasAttribute(attribute);
            const hasProperty = element.style.getPropertyValue(property) !== "";

            if (!hasAttribute && !hasProperty) {
                return;
            }

            if (element.hasAttribute(attribute)) {
                element.removeAttribute(attribute);
            }

            if (hasProperty) {
                element.style.removeProperty(property);
            }
        }

        clearDynamicMarks() {
            const selector = STYLE_RULES.map(([attribute]) => `[${attribute}]`).join(",");

            if (!selector) {
                return;
            }

            const markedElements = this.document.querySelectorAll(selector);

            for (const element of markedElements) {
                for (const [attribute, property] of STYLE_RULES) {
                    if (element.hasAttribute(attribute)) {
                        element.removeAttribute(attribute);
                    }

                    element.style.removeProperty(property);
                }
            }
        }
    }

    function getThemeInspectionNodes(doc) {
        return uniqueElements([
            ...getThemeSignalNodes(doc),
            doc.querySelector("main"),
            doc.querySelector('[role="main"]'),
            doc.getElementById("content"),
            doc.getElementById("page"),
        ]);
    }

    function getThemeSignalNodes(doc) {
        return uniqueElements([
            doc.documentElement,
            doc.body,
            doc.getElementById("app"),
            doc.getElementById("root"),
            doc.getElementById("__next"),
            doc.getElementById("__nuxt"),
            doc.querySelector("[data-theme]"),
            doc.querySelector("[data-color-mode]"),
            doc.querySelector("[data-bs-theme]"),
        ]);
    }

    function uniqueElements(nodes) {
        const seen = new Set();
        const result = [];

        for (const node of nodes) {
            if (!(node instanceof Element) || seen.has(node)) {
                continue;
            }

            seen.add(node);
            result.push(node);
        }

        return result;
    }

    function shouldInspectThemeNode(node, computed) {
        if (!(node instanceof Element)) {
            return false;
        }

        if (node === node.ownerDocument.documentElement || node === node.ownerDocument.body) {
            return true;
        }

        return computed.display !== "none" && computed.visibility !== "hidden";
    }

    function detectNativeDarkThemeSignal(nodes) {
        return nodes.some((node) => hasDarkThemeAttribute(node) || hasDarkThemeClass(node));
    }

    function hasDarkThemeAttribute(element) {
        for (const attributeName of THEME_SIGNAL_ATTRIBUTES) {
            const value = element.getAttribute(attributeName);

            if (value && isDarkThemeValue(value)) {
                return true;
            }
        }

        const inlineColorScheme = element.style && typeof element.style.colorScheme === "string"
            ? element.style.colorScheme
            : "";

        return includesDarkOnlyColorScheme(inlineColorScheme);
    }

    function hasDarkThemeClass(element) {
        return Array.from(element.classList || []).some((token) => isDarkThemeToken(token));
    }

    function isDarkThemeValue(value) {
        const normalized = value.trim().toLowerCase();

        if (!normalized) {
            return false;
        }

        if (["dark", "night", "dim", "black"].includes(normalized)) {
            return true;
        }

        return isDarkThemeToken(normalized);
    }

    function isDarkThemeToken(token) {
        const normalized = token.trim().toLowerCase();

        if (!normalized || normalized.includes(":")) {
            return false;
        }

        if (["dark", "night", "dim", "dark-mode", "darkmode", "dark_theme", "theme-dark", "dark-theme", "mode-dark", "is-dark"].includes(normalized)) {
            return true;
        }

        return /(?:^|[-_])(dark|night|dim)(?:$|[-_])/.test(normalized);
    }

    function includesDarkOnlyColorScheme(value) {
        const normalized = value.trim().toLowerCase();

        if (!normalized) {
            return false;
        }

        return normalized.includes("dark") && !normalized.includes("light");
    }

    function shouldDarkenBackground(color, element, hasBackgroundImage) {
        if (color.a < 0.14 || hasBackgroundImage) {
            return false;
        }

        const luminance = getLuminance(color);

        if (luminance > 0.78) {
            return true;
        }

        return luminance > 0.62 && SURFACE_TAGS.has(element.tagName);
    }

    function shouldLightenText(color) {
        return color.a > 0.18 && getLuminance(color) < 0.4;
    }

    function shouldSoftenBorder(color) {
        return color.a > 0.18 && getLuminance(color) > 0.46;
    }

    function makeDarkSurface(color) {
        const hsl = rgbToHsl(color);
        const targetSaturation = hsl.s < 0.16 ? Math.min(hsl.s, 0.08) : clamp(hsl.s * 0.7 + 0.04, 0.08, 0.56);
        const targetLightness = hsl.s < 0.16
            ? clamp(0.12 + (1 - hsl.l) * 0.03, 0.10, 0.18)
            : clamp(0.18 + (1 - hsl.l) * 0.04, 0.15, 0.28);
        const rgb = hslToRgb(hsl.h, targetSaturation, targetLightness);

        return {
            ...rgb,
            a: clamp(color.a, 0.24, 1),
        };
    }

    function makeReadableText(color) {
        const hsl = rgbToHsl(color);
        const targetSaturation = hsl.s < 0.16 ? Math.min(hsl.s, 0.12) : clamp(hsl.s * 0.72 + 0.1, 0.12, 0.68);
        const targetLightness = hsl.s < 0.16 ? 0.88 : clamp(0.78 + (0.32 - hsl.l) * 0.08, 0.72, 0.88);
        const rgb = hslToRgb(hsl.h, targetSaturation, targetLightness);

        return {
            ...rgb,
            a: color.a,
        };
    }

    function makeBorder(color) {
        const hsl = rgbToHsl(color);
        const targetSaturation = hsl.s < 0.16 ? Math.min(hsl.s, 0.1) : clamp(hsl.s * 0.45 + 0.08, 0.08, 0.4);
        const targetLightness = hsl.s < 0.16 ? 0.36 : clamp(0.42 + (0.5 - hsl.l) * 0.08, 0.34, 0.48);
        const rgb = hslToRgb(hsl.h, targetSaturation, targetLightness);

        return {
            ...rgb,
            a: clamp(color.a, 0.24, 0.72),
        };
    }

    function parseColor(value) {
        if (!value || value === "transparent" || value === "none") {
            return null;
        }

        const match = value.match(/^rgba?\(([^)]+)\)$/);

        if (!match) {
            return null;
        }

        const parts = match[1].split(",").map((part) => part.trim());

        if (parts.length < 3) {
            return null;
        }

        const r = Number(parts[0]);
        const g = Number(parts[1]);
        const b = Number(parts[2]);
        const a = parts[3] === undefined ? 1 : Number(parts[3]);

        if ([r, g, b, a].some((component) => Number.isNaN(component))) {
            return null;
        }

        return { r, g, b, a };
    }

    function formatColor(color) {
        const alpha = Math.round(color.a * 1000) / 1000;
        return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${alpha})`;
    }

    function getLuminance(color) {
        const channels = [color.r, color.g, color.b].map((channel) => {
            const normalized = channel / 255;
            return normalized <= 0.03928
                ? normalized / 12.92
                : Math.pow((normalized + 0.055) / 1.055, 2.4);
        });

        return (0.2126 * channels[0]) + (0.7152 * channels[1]) + (0.0722 * channels[2]);
    }

    function rgbToHsl(color) {
        const r = color.r / 255;
        const g = color.g / 255;
        const b = color.b / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const lightness = (max + min) / 2;

        if (max === min) {
            return { h: 0, s: 0, l: lightness };
        }

        const difference = max - min;
        const saturation = lightness > 0.5
            ? difference / (2 - max - min)
            : difference / (max + min);

        let hue;

        switch (max) {
        case r:
            hue = ((g - b) / difference) + (g < b ? 6 : 0);
            break;
        case g:
            hue = ((b - r) / difference) + 2;
            break;
        default:
            hue = ((r - g) / difference) + 4;
            break;
        }

        return {
            h: hue / 6,
            s: saturation,
            l: lightness,
        };
    }

    function hslToRgb(h, s, l) {
        if (s === 0) {
            const value = l * 255;
            return { r: value, g: value, b: value };
        }

        const q = l < 0.5 ? l * (1 + s) : l + s - (l * s);
        const p = (2 * l) - q;

        return {
            r: hueToChannel(p, q, h + (1 / 3)) * 255,
            g: hueToChannel(p, q, h) * 255,
            b: hueToChannel(p, q, h - (1 / 3)) * 255,
        };
    }

    function hueToChannel(p, q, t) {
        let channel = t;

        if (channel < 0) {
            channel += 1;
        }

        if (channel > 1) {
            channel -= 1;
        }

        if (channel < (1 / 6)) {
            return p + ((q - p) * 6 * channel);
        }

        if (channel < 0.5) {
            return q;
        }

        if (channel < (2 / 3)) {
            return p + ((q - p) * ((2 / 3) - channel) * 6);
        }

        return p;
    }

    function clamp(value, minimum, maximum) {
        return Math.min(Math.max(value, minimum), maximum);
    }

    window.DarkModeFreeThemeEngine = DarkModeFreeThemeEngine;
})();
