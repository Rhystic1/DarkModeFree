function show(platform, enabled, useSettingsInsteadOfPreferences) {
    document.body.classList.add(`platform-${platform}`);

    if (useSettingsInsteadOfPreferences) {
        document.getElementsByClassName('platform-mac state-on')[0].innerText = "DarkModeFree is enabled. Open Safari, click the toolbar button, and fine-tune any site without leaving the page.";
        document.getElementsByClassName('platform-mac state-off')[0].innerText = "DarkModeFree is installed but currently turned off. Enable it in Safari Settings to start darkening pages.";
        document.getElementsByClassName('platform-mac state-unknown')[0].innerText = "Enable DarkModeFree in Safari Settings, then use the toolbar popup to switch between dynamic dark mode, smart invert, and site-specific exceptions.";
        document.getElementsByClassName('platform-mac open-preferences')[0].innerText = "Open Safari Settings...";
    }

    if (typeof enabled === "boolean") {
        document.body.classList.toggle(`state-on`, enabled);
        document.body.classList.toggle(`state-off`, !enabled);
    } else {
        document.body.classList.remove(`state-on`);
        document.body.classList.remove(`state-off`);
    }
}

function openPreferences() {
    webkit.messageHandlers.controller.postMessage("open-preferences");
}

document.querySelector("button.open-preferences").addEventListener("click", openPreferences);
