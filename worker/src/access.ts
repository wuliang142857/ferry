export interface Bindings {
    FERRY_TOKEN?: string;
    FERRY_DOWNLOAD_TOKEN?: string;
    FERRY_ALLOWED_HOSTS?: string;
}

export const downloadHeader = "X-Ferry-Download-Token";

export function matchesToken(value: string | null, token: string): boolean {
    const encoder = new TextEncoder();
    const expected = encoder.encode(token);
    const actual = encoder.encode(value ?? "");
    return actual.length === expected.length && crypto.subtle.timingSafeEqual(actual, expected);
}

export function checkDownload(request: Request, token?: string): Response | undefined {
    if (token === undefined) return;
    if (typeof token !== "string" || !token.trim()) {
        return new Response("Invalid download token configuration.", { status: 503 });
    }
    if (!matchesToken(request.headers.get(downloadHeader), token)) {
        return new Response("Download token required.", { status: 401 });
    }
}

function normalizeHost(value: string, wildcard = false): string | undefined {
    const host = value.toLowerCase().replace(/\.$/, "");
    if (!wildcard && /^\[[0-9a-f:.]+\]$/.test(host)) return URL.parse("http://" + host)?.hostname;
    const label = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
    if (host.length > 253 || !host.split(".").every(part => label.test(part))) return;
    // Reject ambiguous numeric hosts and wildcard IPs.
    if (wildcard && /^[0-9.]+$/.test(host)) return;
    if (URL.parse("http://" + host)?.hostname === host) return host;
}

export function checkHost(hostname: string, allowed?: string): Response | undefined {
    if (allowed === undefined) return;
    const host = normalizeHost(hostname);
    if (typeof allowed !== "string") return new Response("Invalid host allowlist.", { status: 503 });
    let matched = false;
    // Validate the entire setting even if an earlier rule matched.
    for (const entry of allowed.split(",")) {
        const rule = entry.trim();
        const wildcard = rule.startsWith("*.");
        const domain = normalizeHost(wildcard ? rule.slice(2) : rule, wildcard);
        if (!domain) return new Response("Invalid host allowlist.", { status: 503 });
        if (wildcard ? host?.endsWith("." + domain) : host === domain) matched = true;
    }
    if (!matched) return new Response("Destination not allowed.", { status: 403 });
}
