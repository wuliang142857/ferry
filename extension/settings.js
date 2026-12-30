const storage = (globalThis.browser ?? chrome).storage;
const defaultOrigin = "https://ferry.vibelab.tools";
const commonTypes = ["zip", "exe", "rar", "tar.gz", "tar.bz2", "7z"];
const otherTypes = [
    "tar", "tar.xz", "tar.zst", "tgz", "tbz2", "txz", "gz", "bz2", "xz",
    "zst", "msi", "dmg", "pkg", "deb", "rpm", "appimage", "apk", "iso", "jar",
];
const defaults = {
    enabled: false,
    scope: "exclude",
    include: [],
    exclude: [],
    suffixes: [...commonTypes, ...otherTypes],
};

function parseOrigin(text) {
    // Check the raw input before URL normalizes paths such as /../ to /.
    if (!/^https:\/\/[^/?#\\@\s%*]+\/?$/i.test(text)) return;
    try {
        const url = new URL(text);
        url.hostname = url.hostname.replace(/\.$/, "");
        if (url.hostname.startsWith("[")) return url.origin;
        const valid = url.hostname.split(".").every(label => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label));
        if (valid) return url.origin;
    } catch {
        return;
    }
}

function parseSuffix(value) {
    const suffix = value.toLowerCase().replace(/^\*?\./, "");
    if (/^[a-z0-9_+-]+(\.[a-z0-9_+-]+)*$/.test(suffix)) return suffix;
}

// Both the popup and open pages must honor a pre-upgrade rule before the first edit.
function normalizeRules(rules) {
    if (rules.scope === "include" || rules.scope === "exclude") return rules;
    const { scope, domains, enabled, suffixes } = rules;
    return {
        enabled,
        suffixes,
        scope: scope === "all" ? "exclude" : "include",
        include: scope === "github" ? ["github.com"] : domains,
        exclude: [],
    };
}

// Match literal segments in order. Only '*' is special, even in a URL query.
function glob(pattern) {
    if (!pattern.includes("*")) return value => value === pattern;
    const parts = pattern.split("*");
    const first = parts.shift();
    const last = parts.pop();
    return value => {
        if (!value.startsWith(first) || !value.endsWith(last)) return false;
        let offset = first.length;
        for (const part of parts) {
            const index = value.indexOf(part, offset);
            if (index < 0) return false;
            offset = index + part.length;
        }
        return offset <= value.length - last.length;
    };
}

function destinationRule(text) {
    const scheme = text.match(/^(https?|\*):\/\//i)?.[1]?.toLowerCase();
    if (!scheme && text.includes("://")) return;
    const rest = text.slice(scheme ? scheme.length + 3 : 0).split("#", 1)[0];
    if (!rest || /^[/?#]/.test(rest) || rest.includes("\\")) return;
    let url;
    try {
        url = new URL((scheme === "http" ? "http://" : "https://") + rest);
    } catch {
        return;
    }
    // Chromium can serialize a literal hostname wildcard as "%2A".
    const authority = rest.split(/[/?]/, 1)[0];
    if (url.username || url.password || /%2a/i.test(authority)) return;
    const host = url.hostname.replace(/\.$/, "").replace(/%2a/gi, "*");
    if (!host.split(".").every(label => /^[a-z0-9*]([a-z0-9*-]*[a-z0-9*])?$/.test(label))) return;
    if (scheme !== "*" && !rest.includes("*")) {
        // Pasting a regular URL has always added its domain and subdomains.
        return { value: host, matches: name => name === host || name.endsWith("." + host) };
    }

    // Keep host wildcards inside the hostname, regardless of the path or query.
    const prefix = scheme ? scheme + "://" : "";
    // URL.port omits explicit default ports such as :443.
    const port = authority.match(/:(\d+)$/)?.[1]?.replace(/^0+(?=\d)/, "");
    const path = url.pathname === "/" ? "" : url.pathname;
    const value = prefix + host + (port ? ":" + port : "") + path + url.search;
    if (!value.includes("*")) return;
    const matchHost = glob(host);
    const matchPath = path && glob(path);
    const matchQuery = url.search && glob(url.search);
    return {
        value,
        matches: (name, target) =>
            (!scheme || scheme === "*" || target.protocol === scheme + ":") &&
            matchHost(name) &&
            (!port || port === (target.port || (target.protocol === "https:" ? "443" : "80"))) &&
            (!matchPath || matchPath(target.pathname)) && (!matchQuery || matchQuery(target.search)),
    };
}

async function readRouting() {
    const data = await storage.local.get({ rules: defaults, ferryOrigin: null, routingOrigin: null });
    data.rules = normalizeRules(data.rules);
    return data;
}

function matchesFile(name, suffixes) {
    const lower = name.toLowerCase();
    // Unchecking tar.gz must work even when standalone gz files are selected.
    const archive = lower.match(/\.(tar\.(?:gz|bz2|xz|zst))$/);
    if (archive) return suffixes.includes(archive[1]);
    return suffixes.some(suffix => lower.endsWith("." + suffix));
}

function matchingDownload({ ferryOrigin, routingOrigin, rules }, page, href, download) {
    const origin = ferryOrigin ?? defaultOrigin;
    if (!rules.enabled || routingOrigin !== origin || !href) return;
    const instance = new URL(origin);
    let url;
    try {
        url = new URL(href);
    } catch {
        return;
    }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const server = instance.hostname.replace(/\.$/, "");
    if (new URL(page).hostname.replace(/\.$/, "") === server || host === server || host === new URL(defaultOrigin).hostname) return;
    const listed = rules[rules.scope].some(pattern => destinationRule(pattern)?.matches(host, url));
    if (rules.scope === "include" ? !listed : listed) return;

    let filename = url.pathname.split("/").pop();
    try {
        filename = decodeURIComponent(filename);
    } catch {
        // A malformed escape can still precede a valid file extension.
    }
    if (matchesFile(filename, rules.suffixes) || matchesFile(download, rules.suffixes)) return instance.href + url.href;
}
