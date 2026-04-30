import { MODES, normalizeDomainRuleHost } from "./settings.js";

const elements = {
    addForm: document.getElementById("add-form"),
    hostname: document.getElementById("hostname"),
    mode: document.getElementById("mode"),
    feedback: document.getElementById("feedback"),
    ruleCount: document.getElementById("rule-count"),
    emptyState: document.getElementById("empty-state"),
    rules: document.getElementById("rules"),
};

initialize().catch((error) => {
    setFeedback("DarkModeFree could not load the saved site rules.", true);
    console.error(error);
});

async function initialize() {
    elements.addForm.addEventListener("submit", onAddRule);
    browser.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === "local" && Object.keys(changes).length > 0) {
            refreshRules();
        }
    });

    await refreshRules();
}

async function refreshRules() {
    const response = await browser.runtime.sendMessage({ type: "get-site-rules" });
    const entries = Object.entries(response.siteRules || {}).sort(([left], [right]) => left.localeCompare(right));

    elements.rules.replaceChildren();
    elements.ruleCount.textContent = `${entries.length} rule${entries.length === 1 ? "" : "s"}`;
    elements.emptyState.hidden = entries.length > 0;

    for (const [hostname, mode] of entries) {
        elements.rules.append(createRuleRow(hostname, mode));
    }
}

function createRuleRow(hostname, mode) {
    const row = document.createElement("article");
    row.className = "rule-row";

    const host = document.createElement("div");
    host.className = "rule-host";
    host.innerHTML = `<strong>${escapeHtml(hostname)}</strong><span>Applies to this host and matching subdomains.</span>`;

    const select = document.createElement("select");
    select.innerHTML = [
        `<option value="${MODES.DYNAMIC}">Dynamic</option>`,
        `<option value="${MODES.INVERT}">Smart invert</option>`,
        `<option value="${MODES.OFF}">Off</option>`,
    ].join("");
    select.value = mode;
    select.addEventListener("change", async () => {
        await browser.runtime.sendMessage({
            type: "set-site-rule",
            hostname,
            mode: select.value,
        });

        setFeedback(`Updated ${hostname}.`);
        await refreshRules();
    });

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "danger";
    removeButton.textContent = "Remove";
    removeButton.addEventListener("click", async () => {
        await browser.runtime.sendMessage({
            type: "remove-site-rule",
            hostname,
        });

        setFeedback(`Removed ${hostname}.`);
        await refreshRules();
    });

    row.append(host, select, removeButton);
    return row;
}

async function onAddRule(event) {
    event.preventDefault();

    const hostname = normalizeDomainRuleHost(elements.hostname.value);

    if (!hostname) {
        setFeedback("Enter a valid hostname or URL.", true);
        return;
    }

    await browser.runtime.sendMessage({
        type: "set-site-rule",
        hostname,
        mode: elements.mode.value,
    });

    elements.hostname.value = "";
    elements.mode.value = MODES.DYNAMIC;
    setFeedback(`Saved ${hostname}.`);
    await refreshRules();
}

function setFeedback(message, isError = false) {
    elements.feedback.textContent = message;
    elements.feedback.classList.toggle("error", isError);
}

function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[character]));
}
