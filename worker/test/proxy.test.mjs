import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { unstable_startWorker } from "wrangler";

let worker;
const origin = "https://app.example";
let requests = 0;
const upstream = createServer(async (req, res) => {
    requests++;
    if (req.url === "/disconnect") {
        req.socket.destroy();
        return;
    }
    if (req.url === "/loop") return res.writeHead(302, { Location: "/loop" }).end();
    if (req.url === "/document" || req.url === "/image") {
        res.writeHead(200, {
            "Content-Type": req.url === "/document" ? "Text/HTML; charset=utf-8" : "image/svg+xml",
            "Content-Disposition": 'inline; filename="example"',
            "Set-Cookie": ["a=1", "b=2"],
            "Clear-Site-Data": '"storage"',
            "Refresh": "0; url=/",
            "Content-Security-Policy": "default-src *",
        }).end("fixture");
        return;
    }
    if (req.url === "/redirect") {
        res.writeHead(302, { Location: "/after" }).end();
        return;
    }
    if (req.url === "/private" && req.headers.authorization !== "Bearer upstream") {
        res.writeHead(401).end();
        return;
    }
    if (req.url === "/error") {
        res.setHeader("Access-Control-Allow-Origin", "https://upstream.example");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Content-Security-Policy", "default-src 'none'");
    }
    const parts = [];
    for await (const chunk of req) {
        parts.push(chunk);
        upstream.emit("bodyChunk");
    }
    res.writeHead(req.url === "/error" ? 503 : 200, {
        "Content-Type": "application/json",
        "X-Upstream": "present",
        "X-Received-Type": req.headers["content-type"] ?? "",
    });
    res.end(JSON.stringify({ method: req.method, url: req.url, body: Buffer.concat(parts).toString() }));
});

async function proxy(path, options) {
    return fetch(new URL(path, await worker.url), options);
}

let target;
before(async () => {
    upstream.listen(0, "127.0.0.1");
    await once(upstream, "listening");
    target = "http://127.0.0.1:" + upstream.address().port;
    worker = await unstable_startWorker({
        config: "worker/test/wrangler.toml",
        dev: { server: { port: 0 }, watch: false, inspector: false, persist: false, logLevel: "none" },
    });
    await worker.ready;
});

after(async () => {
    upstream.close();
    await worker?.dispose();
});

test("both address formats preserve upstream q values and raw query encoding", async () => {
    for (const path of ["/search?q=books&page=2&utm_source=upstream", "/search?q=" + target + "/other&x=+%20%2f%2F&k=&k=2"]) {
        for (const address of ["/" + target + path, "/?q=" + encodeURIComponent(target + path)]) {
            const response = await proxy(address);
            assert.equal(response.status, 200);
            assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
            assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
            assert.equal((await response.json()).url, path);
        }
    }
});

test("the sitemap and page metadata use this Worker origin and exclude download and campaign URLs", async () => {
    const base = (await worker.url).origin;
    const count = requests;
    const robots = await (await proxy("/robots.txt")).text();
    assert.ok(robots.includes("Sitemap: " + base + "/sitemap.xml"));
    const sitemap = await proxy("/sitemap.xml");
    assert.match(sitemap.headers.get("Content-Type"), /^application\/xml/);
    const entries = Array.from((await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g), m => m[1]);
    assert.deepEqual(entries, [base + "/", base + "/docs/", base + "/privacy/"]);
    for (const url of entries) {
        const page = await fetch(url + "?utm_source=chatgpt.com");
        assert.equal(page.status, 200);
        assert.equal(page.headers.has("X-Robots-Tag"), false);
        const html = await page.text();
        assert.ok(html.includes(`rel="canonical" href="${url}"`));
        assert.ok(html.includes(`property="og:image" content="${base}/ferry.png"`));
        assert.doesNotMatch(html, /\{\{|chatgpt\.com/);
    }
    const image = await proxy("/ferry.png");
    assert.equal(image.headers.get("Content-Type"), "image/png");
    assert.equal(Buffer.from(await image.arrayBuffer()).toString("ascii", 1, 4), "PNG");
    assert.equal(requests, count);
});

test("campaign links serve the homepage without turning invalid targets into pages", async () => {
    const home = await proxy("/");
    assert.equal(home.status, 200);
    assert.match(home.headers.get("Content-Type"), /^text\/html/);
    const html = await home.text();
    assert.match(html, /<title>Ferry/);
    const campaign = "/?utm_source=chatgpt.com&utm_medium=referral";
    assert.equal(await (await proxy(campaign)).text(), html);
    const head = await proxy(campaign, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
    assert.equal((await proxy(campaign, { method: "POST" })).status, 400);
    assert.equal((await proxy(campaign + "&q=")).status, 400);
    assert.equal((await proxy("/?unknown=1")).status, 400);
    assert.equal((await proxy("/", { method: "HEAD" })).status, 200);
    assert.equal((await proxy("/", { method: "POST" })).status, 400);
});

test("a disabled tunnel never falls through to download or preflight handling", async () => {
    const count = requests;
    const path = "/tunnel?q=" + encodeURIComponent(target);
    const headers = { Origin: origin, "Access-Control-Request-Method": "GET" };
    assert.equal((await proxy(path)).status, 404);
    assert.equal((await proxy(path, { method: "OPTIONS", headers })).status, 404);
    assert.equal(requests, count);
});

test("download Authorization belongs to the upstream", async () => {
    const path = "/" + target + "/private";
    const count = requests;
    assert.equal((await proxy(path)).status, 401);
    assert.equal((await proxy(path, { headers: { Authorization: "Bearer upstream" } })).status, 200);
    assert.equal(requests, count + 2);
});

test("distinguishes invalid destinations from an upstream disconnect", async () => {
    const count = requests;
    for (const path of ["/?q=", "/bad-url", "/ftp://example.test/a", "/http://a:invalid/"]) {
        const response = await proxy(path);
        assert.equal(response.status, 400);
        assert.equal(await response.text(), "Invalid HTTP or HTTPS destination.");
    }
    assert.equal(requests, count);
    const failure = await proxy("/" + target + "/disconnect");
    assert.equal(failure.status, 502);
    assert.equal(await failure.text(), "Upstream connection failed.");
});

test("streams POST and PUT before the caller finishes sending", async () => {
    for (const method of ["POST", "PUT"]) {
        const signal = AbortSignal.timeout(5000);
        const received = once(upstream, "bodyChunk", { signal });
        async function* upload() {
            yield "first";
            await received;
            yield "last";
        }
        const result = await proxy("/" + target + "/upload", {
            method,
            body: upload(),
            duplex: "half",
            headers: { "Content-Type": "text/plain" },
            signal,
        });
        assert.equal(result.headers.get("X-Received-Type"), "text/plain");
        assert.deepEqual(await result.json(), { method, url: "/upload", body: "firstlast" });
    }
    const head = await proxy("/" + target + "/", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
});

test("unrestricted downloads stop after ten redirects", async () => {
    const before = requests;
    const result = await proxy("/" + target + "/loop");
    assert.equal(result.status, 502);
    assert.equal(requests - before, 11);
});

test("upstream documents cannot set cookies or run under the Ferry origin", async () => {
    for (const path of ["/" + target + "/document", "/?q=" + encodeURIComponent(target + "/image")]) {
        const result = await proxy(path);
        assert.equal(result.status, 200);
        for (const header of ["Set-Cookie", "Clear-Site-Data", "Refresh"]) {
            assert.equal(result.headers.has(header), false, header);
        }
        assert.equal(result.headers.get("Content-Disposition"), 'attachment; filename="example"');
        assert.equal(result.headers.get("X-Content-Type-Options"), "nosniff");
        assert.match(result.headers.get("Content-Security-Policy"), /sandbox/);
        assert.equal(await result.text(), "fixture");
    }
    const before = requests;
    const script = await proxy("/" + target + "/file.js", { headers: { "Service-Worker": "script" } });
    assert.equal(script.status, 403);
    assert.equal(requests, before);
    const home = await proxy("/");
    assert.equal(home.headers.has("Content-Disposition"), false);
    assert.equal(home.headers.has("Content-Security-Policy"), false);
});

test("follows redirects and enforces the download policy on upstream errors", async () => {
    const redirected = await proxy("/" + target + "/redirect");
    assert.equal((await redirected.json()).url, "/after");
    const error = await proxy("/" + target + "/error", { headers: { Origin: origin } });
    assert.equal(error.status, 503);
    assert.equal(error.headers.get("X-Upstream"), "present");
    assert.match(error.headers.get("Content-Security-Policy"), /sandbox/);
    assert.equal(error.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal(error.headers.get("Access-Control-Expose-Headers"), "*");
    assert.equal(error.headers.has("Access-Control-Allow-Credentials"), false);
    assert.equal((await error.json()).url, "/error");
});

test("cross-origin downloads can preflight Range and If-Range without contacting the origin", async () => {
    const count = requests;
    const result = await proxy("/" + target + "/file", {
        method: "OPTIONS",
        headers: {
            Origin: origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "range, if-range",
        },
    });
    assert.equal(result.status, 204);
    const allowed = result.headers.get("Access-Control-Allow-Headers").toLowerCase().split(/, */);
    assert.ok(allowed.includes("range") && allowed.includes("if-range"));
    assert.equal(requests, count);
});

test("answers preflight locally but forwards ordinary OPTIONS", async () => {
    const count = requests;
    const url = "/" + target + "/api";
    const headers = { Origin: origin, "Access-Control-Request-Method": "PUT" };
    const preflight = () => proxy(url, { method: "OPTIONS", headers });
    assert.equal((await preflight()).status, 204);
    headers["Access-Control-Request-Headers"] = "Authorization, Content-Type";
    const allowed = await preflight();
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "*");
    assert.match(allowed.headers.get("Access-Control-Allow-Headers"), /content-type/i);
    headers["Access-Control-Request-Headers"] = "x-unsupported";
    const denied = await preflight();
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.has("Access-Control-Allow-Origin"), false);
    assert.equal(requests, count);
    const ordinary = await proxy(url, { method: "OPTIONS" });
    assert.equal((await ordinary.json()).method, "OPTIONS");
    assert.equal(requests, count + 1);
});
