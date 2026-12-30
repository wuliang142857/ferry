/**
 *
 * User: wuliang142857
 * Date: 2021/09/30
 * Time: 15:41
 *
 */

import { type Bindings, checkDownload, checkHost, downloadHeader } from "./access";
import { preflight, withCors } from "./cors";

function destination(address: string): URL | null {
    const incoming = new URL(address);
    // Only the root form owns q. Keep the upstream query in its original encoding.
    const raw =
        incoming.pathname === "/" ? incoming.searchParams.get("q") : incoming.pathname.slice(1) + incoming.search;
    if (!raw || !/^https?:\/\/[^/\\?#\s]/i.test(raw)) return null;

    const url = URL.parse(raw);
    return url?.username || url?.password ? null : url;
}

export async function forward(request: Request, env: Bindings): Promise<Response> {
    const options = preflight(request);
    if (options && env.FERRY_ALLOWED_HOSTS === undefined) return options;
    if (!options) {
        const unauthorized = checkDownload(request, env.FERRY_DOWNLOAD_TOKEN);
        if (unauthorized) return withCors(unauthorized);
    }

    const target = destination(request.url);
    if (!target) return withCors(new Response("Invalid HTTP or HTTPS destination.", { status: 400 }));
    const denied = checkHost(target.hostname, env.FERRY_ALLOWED_HOSTS);
    if (options) return denied ?? options;
    if (denied) return withCors(denied);

    if (request.headers.get("Service-Worker") === "script") {
        return withCors(new Response("Service worker scripts are not downloads.", { status: 403 }));
    }

    try {
        const result = withCors(await fetchDownload(request, target, env.FERRY_ALLOWED_HOSTS));
        isolateDownload(result.headers);
        if (env.FERRY_DOWNLOAD_TOKEN) result.headers.set("Cache-Control", "private, no-store");
        return result;
    } catch {
        return withCors(new Response("Upstream connection failed.", { status: 502 }));
    }
}

function isolateDownload(headers: Headers) {
    // An upstream site must not manage the Ferry origin or run a document under it.
    for (const name of [
        "Set-Cookie", "Set-Cookie2", "Clear-Site-Data", "Refresh", "Service-Worker-Allowed",
        "Strict-Transport-Security", "Alt-Svc", "NEL", "Report-To", "Reporting-Endpoints",
        "Content-Security-Policy-Report-Only", "Link",
    ]) {
        headers.delete(name);
    }
    headers.set("Content-Security-Policy", "sandbox; default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Robots-Tag", "noindex");

    const type = headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
    if (type === "text/html" || type === "text/xml" || type === "application/xml" || type?.endsWith("+xml")) {
        const disposition = headers.get("Content-Disposition") ?? "";
        headers.set("Content-Disposition", disposition.replace(/^[^;]*/, "attachment"));
    }
}

async function fetchDownload(request: Request, target: URL, allowed?: string): Promise<Response> {
    let { method, body } = request;
    let headers = new Headers(request.headers);
    headers.delete("Host");
    headers.delete(downloadHeader);

    // Inspect every hop, including on instances without a host allowlist.
    for (let hops = 0; ; hops++) {
        const response = await fetch(target, { method, headers, body, redirect: "manual" });
        const location = response.headers.get("Location");
        if (!location || ![301, 302, 303, 307, 308].includes(response.status)) return response;
        await response.body?.cancel();

        const next = URL.parse(location, target);
        if (hops >= 10 || !next || !["http:", "https:"].includes(next.protocol) || next.username || next.password) {
            return new Response("Invalid upstream redirect.", { status: 502 });
        }
        const denied = checkHost(next.hostname, allowed);
        if (denied) return denied;

        const toGet = response.status === 303 || ([301, 302].includes(response.status) && method === "POST");
        if (toGet && method !== "HEAD") {
            method = "GET";
            body = null;
            for (const name of ["Content-Type", "Content-Length", "Content-Encoding", "Transfer-Encoding"]) {
                headers.delete(name);
            }
        } else if (body) {
            // A streamed upload cannot be replayed without buffering it.
            return new Response("Cannot replay upload after redirect.", { status: 502 });
        }

        if (next.origin !== target.origin) {
            // Carry download preferences to a CDN without forwarding upstream credentials.
            const safe = new Headers();
            for (const name of ["Accept", "Accept-Language", "Range", "If-Range", "User-Agent"]) {
                const value = headers.get(name);
                if (value !== null) safe.set(name, value);
            }
            headers = safe;
        }
        target = next;
    }
}
