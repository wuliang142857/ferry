if (typeof importScripts === "function") importScripts("settings.js");

const api = globalThis.browser ?? chrome;
const actions = {
    ferry: "Download with Ferry",
    direct: "Download directly",
    copy: "Copy Ferry link",
};

api.runtime.onInstalled.addListener(() => {
    const web = ["http://*/*", "https://*/*"];
    for (const [id, title] of Object.entries(actions)) {
        api.contextMenus.create({ id, title, contexts: ["link"], documentUrlPatterns: web, targetUrlPatterns: web });
    }
});

function webLink(value) {
    if (!value || !/^https?:\/\/[^/\\?#\s]/i.test(value)) return;
    try {
        const url = new URL(value);
        if (!url.username && !url.password) return url;
    } catch {
        // Ignore invalid destinations in manually constructed Ferry links.
    }
}

function downloadLinks(href, origin) {
    let url = webLink(href);
    if (!url) return;
    const instance = new URL(origin);
    const isFerry = link => link.origin === instance.origin || link.origin === defaultOrigin;
    if (isFerry(url)) {
        // Only the root form owns q. Keep path-form queries byte-for-byte.
        const raw = url.pathname === "/" ? url.searchParams.get("q") : url.href.slice(url.origin.length + 1);
        const destination = webLink(raw);
        if (!destination || isFerry(destination)) return;
        if (url.pathname === "/" && url.hash) destination.hash = url.hash;
        url = destination;
    }
    return { direct: url.href, ferry: instance.href + url.href };
}

async function copyLink(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);

    // Older Chrome service workers need an extension document to write the clipboard.
    await chrome.offscreen.createDocument({
        url: "clipboard.html",
        reasons: ["CLIPBOARD"],
        justification: "Copy the Ferry link selected from the context menu.",
    });
    try {
        const copied = await chrome.runtime.sendMessage({ type: "copy", text });
        if (!copied) throw new Error("Could not copy the Ferry link.");
    } finally {
        await chrome.offscreen.closeDocument();
    }
}

async function handleLink({ menuItemId, linkUrl }) {
    const { ferryOrigin, confirmedOrigin } = await storage.local.get(["ferryOrigin", "confirmedOrigin"]);
    const origin = ferryOrigin ?? defaultOrigin;
    if (menuItemId !== "direct" && confirmedOrigin !== origin) {
        return api.tabs.create({ url: api.runtime.getURL("popup.html") });
    }
    const links = downloadLinks(linkUrl, origin);
    if (!links) return;
    if (menuItemId === "copy") return copyLink(links.ferry);
    if (menuItemId === "ferry" || menuItemId === "direct") return api.tabs.create({ url: links[menuItemId] });
}

api.contextMenus.onClicked.addListener(handleLink);
