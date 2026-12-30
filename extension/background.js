if (typeof importScripts === "function") importScripts("settings.js", "offscreen.js");

const api = globalThis.browser ?? chrome;
const actions = {
    ferry: "Download with Ferry",
    direct: "Download directly",
    copy: "Copy Ferry link",
};

function openSetup() {
    return api.tabs.create({ url: api.runtime.getURL("setup.html") });
}

api.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    const web = ["http://*/*", "https://*/*"];
    for (const [id, title] of Object.entries(actions)) {
        api.contextMenus.create({ id, title, contexts: ["link"], documentUrlPatterns: web, targetUrlPatterns: web });
    }
    if (reason === "install" || (reason === "update" && /^0\.[0-7]\./.test(previousVersion))) {
        storage.local.remove("confirmedOrigin");
        openSetup();
    }
});

// Check the active server and rules again in case a tab still has older settings.
async function openDownload(message, sender) {
    const routing = await readRouting();
    if (message.origin !== routing.routingOrigin) return;
    const proxy = matchingDownload(routing, sender.url, message.href, message.download);
    if (!proxy) return;
    const url = message.direct ? message.href : proxy;
    if (message.newTab || sender.frameId !== 0) {
        return api.tabs.create({ url, windowId: sender.tab.windowId, active: message.active });
    }
    return api.tabs.update(sender.tab.id, { url });
}

api.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== api.runtime.id || !sender.tab || !sender.url || message?.type !== "activate") return;
    openDownload(message, sender).then(() => respond(true), () => respond(false));
    return true;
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

async function handleLink({ menuItemId, linkUrl }) {
    const { ferryOrigin, routingOrigin } = await readRouting();
    const origin = ferryOrigin ?? defaultOrigin;
    if (menuItemId !== "direct" && routingOrigin !== origin) {
        return openSetup();
    }
    const links = downloadLinks(linkUrl, origin);
    if (!links) return;
    if (menuItemId === "copy") {
        if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(links.ferry);
        return copyOffscreen(links.ferry);
    }
    if (menuItemId === "ferry" || menuItemId === "direct") return api.tabs.create({ url: links[menuItemId] });
}

api.contextMenus.onClicked.addListener(handleLink);
