import { version } from "../../package.json";
import guide from "./docs.html";
import privacy from "./privacy.html";
import preview from "./ferry.png";
import template from "./index.html";

const assets = `https://github.com/wuliang142857/ferry/releases/download/release/v${version}`;
const homepage = template.replaceAll("{{assets}}", assets).replaceAll("{{version}}", version);
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <path fill="#185adc" d="M12 5h7v4h8l5 9H5l2-9h5ZM1 21h23l4-2h12l-8 9H5Zm-1 10h29l-3 3H0Z"/>
</svg>`;
const pages = {
    "/": {
        html: homepage,
        title: "Ferry — Self-hosted download proxy on Cloudflare Workers",
        description: "Create a proxy link for a GitHub release or other public file. Use Ferry in your browser, with Chrome or Firefox extensions, or with the Go client.",
    },
    "/docs/": {
        html: guide,
        title: "Ferry guide — Download links, browser extensions and local proxy",
        description: "Learn how to download a GitHub release, resume a transfer with curl, install Ferry in Chrome or Firefox and run a local HTTP or SOCKS5 proxy.",
    },
    "/privacy/": {
        html: privacy,
        title: "Ferry Downloads privacy policy",
        description: "See how the Chrome and Firefox extensions handle download links, server permissions and local settings.",
    },
};

function renderPage(path: keyof typeof pages, origin: string) {
    const { html, title, description } = pages[path];
    const canonical = origin + path;
    const metadata = `<title>${title}</title>
    <meta name="description" content="${description}">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="canonical" href="${canonical}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Ferry">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:image" content="${origin}/ferry.png">
    <meta property="og:image:alt" content="Ferry, a self-hosted download proxy on Cloudflare Workers">
    <meta name="twitter:card" content="summary_large_image">`;
    return html.replace("{{metadata}}", () => metadata).replaceAll("{{origin}}", () => origin);
}

export function publicPage(url: URL, head: boolean): Response | undefined {
    const { pathname } = url;
    function respond(body: string | ArrayBuffer, type: string) {
        return new Response(head ? null : body, { headers: { "Content-Type": type } });
    }

    // Only the root query form owns q, including empty and invalid targets.
    if (pathname === "/" && url.search) {
        for (const key of url.searchParams.keys()) {
            if (!/^utm_[a-z0-9_]+$/i.test(key)) return;
        }
    }

    const origin = url.origin.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
    switch (pathname) {
        case "/":
        case "/privacy/":
        case "/docs/":
            return respond(renderPage(pathname, origin), "text/html; charset=utf-8");
        case "/privacy":
        case "/docs":
            return Response.redirect(url.origin + pathname + "/", 301);
        case "/ferry.png":
            return respond(preview, "image/png");
        case "/favicon.svg":
            return respond(icon, "image/svg+xml");
        case "/robots.txt":
            // Cloudflare can prepend the operator's managed crawler preferences.
            return respond(`Sitemap: ${url.origin}/sitemap.xml\n`, "text/plain; charset=utf-8");
        case "/sitemap.xml": {
            const entries = Object.keys(pages).map(path => `<url><loc>${origin}${path}</loc></url>`);
            return respond(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`, "application/xml; charset=utf-8");
        }
    }
}
