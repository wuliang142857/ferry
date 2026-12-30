const runtime = (globalThis.browser ?? chrome).runtime;
let routing;

// Listen in the bubble phase so page handlers can cancel their own links.
function activate(event) {
    if (!routing?.rules.enabled || !routing.routingOrigin || !event.isTrusted ||
        !event.cancelable || event.defaultPrevented || !runtime.id) return;
    const middle = event.type === "auxclick";
    if (event.button !== (middle ? 1 : 0)) return;
    const link = event.composedPath().find(node => node.matches?.("a[href], area[href]"));
    const raw = link?.getAttribute("href")?.trim();
    if (!raw || raw.startsWith("#")) return;
    let href;
    try {
        href = new URL(raw, link.baseURI).href;
    } catch {
        return;
    }
    const download = link.getAttribute("download") ?? "";
    if (!matchingDownload(routing, location.href, href, download)) return;

    const background = middle || event.ctrlKey || event.metaKey;
    const target = link.getAttribute("target") ?? document.querySelector("base[target]")?.target;
    event.preventDefault();
    runtime.sendMessage({
        type: "activate", href, download, origin: routing.routingOrigin,
        direct: event.altKey,
        newTab: background || event.shiftKey || (!!target && target.toLowerCase() !== "_self"),
        active: !background || event.shiftKey,
    });
}

readRouting().then(initial => {
    routing = initial;
    storage.onChanged.addListener((changes, area) => {
        if (area !== "local") return;
        if (changes.routingOrigin) routing.routingOrigin = changes.routingOrigin.newValue;
        if (changes.ferryOrigin) routing.ferryOrigin = changes.ferryOrigin.newValue;
        if (changes.rules) routing.rules = normalizeRules(changes.rules.newValue ?? defaults);
    });
    window.addEventListener("click", activate);
    window.addEventListener("auxclick", activate);
});
