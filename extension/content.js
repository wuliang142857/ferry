const packagedHost = new URL(defaultOrigin).hostname;
let instance;
let confirmedOrigin;
const originals = new WeakMap();
let rules;
let destinations;
let base;

function matchesFile(name) {
    const lower = name.toLowerCase();
    // Unchecking tar.gz must work even when standalone gz files are selected.
    const archive = lower.match(/\.(tar\.(?:gz|bz2|xz|zst))$/);
    if (archive) return rules.suffixes.includes(archive[1]);
    return rules.suffixes.some(suffix => lower.endsWith("." + suffix));
}

function proxyAddress(href, download) {
    if (confirmedOrigin !== instance.origin || !rules.enabled || !href || href.trimStart().startsWith("#")) return;
    if (location.hostname === instance.hostname) return;
    let url;
    try {
        url = new URL(href, base);
    } catch {
        return;
    }
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    if (url.username || url.password || host === instance.hostname || host === packagedHost) return;
    const listed = destinations.some(rule => rule.matches(host, url));
    if (rules.scope === "include" ? !listed : listed) return;

    let filename = url.pathname.split("/").pop();
    try {
        filename = decodeURIComponent(filename);
    } catch {
        // A malformed escape can still precede a valid file extension.
    }
    if (matchesFile(filename) || matchesFile(download)) return instance.href + url.href;
}

function updateLink(link) {
    const current = link.getAttribute("href");
    const previous = originals.get(link);
    // A site may reuse a link for a different file. Only undo our own last write.
    const source = previous && current === previous.rewritten ? previous.source : current;
    const rewritten = proxyAddress(source, link.getAttribute("download") || "");
    if (rewritten) originals.set(link, { source, rewritten });
    else originals.delete(link);
    const next = rewritten || source;
    if (current !== next) link.setAttribute("href", next);
}

// Firefox may consume Alt-click without navigating. Activate a detached link without modifiers.
window.addEventListener("click", event => {
    if (!event.isTrusted || event.defaultPrevented || !event.altKey || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.composedPath().find(node => originals.has(node));
    const previous = originals.get(link);
    if (!previous || link.getAttribute("href") !== previous.rewritten) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const direct = document.createElement("a");
    direct.href = previous.source;
    for (const name of ["download", "target", "rel", "referrerpolicy"]) {
        if (link.hasAttribute(name)) direct.setAttribute(name, link.getAttribute(name));
    }
    direct.click();
}, true);

function scan(root) {
    if (root.matches?.("a, area")) updateLink(root);
    root.querySelectorAll("a[href], area[href]").forEach(updateLink);
}

function refresh(settings) {
    rules = normalizeRules(settings);
    destinations = rules[rules.scope].map(destinationRule).filter(Boolean);
    base = document.baseURI;
    scan(document);
}

const observer = new MutationObserver(records => {
    if (base !== document.baseURI) return refresh(rules);
    for (const record of records) {
        if (record.type === "attributes") {
            if (record.target.matches("a, area")) updateLink(record.target);
        } else {
            for (const node of record.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE) scan(node);
            }
        }
    }
});

storage.local.get({ rules: defaults, ferryOrigin: null, confirmedOrigin: null }).then(initial => {
    instance = new URL(initial.ferryOrigin ?? defaultOrigin);
    confirmedOrigin = initial.confirmedOrigin;
    refresh(initial.rules);
    storage.onChanged.addListener((changes, area) => {
        if (area !== "local" || (!changes.rules && !changes.ferryOrigin && !changes.confirmedOrigin)) return;
        if (changes.confirmedOrigin) confirmedOrigin = changes.confirmedOrigin.newValue;
        if (changes.ferryOrigin) instance = new URL(changes.ferryOrigin.newValue ?? defaultOrigin);
        refresh(changes.rules ? changes.rules.newValue ?? defaults : rules);
    });
    observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "download"] });
});
