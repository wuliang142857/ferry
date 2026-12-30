import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createServer, request } from "node:http";
import { after, before, test } from "node:test";
import { unstable_startWorker } from "wrangler";

const headers = { "X-Ferry-Download-Token": "download", Authorization: "Bearer upstream" };
const preflight = {
    method: "OPTIONS",
    headers: {
        Origin: "https://app.example",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "X-Ferry-Download-Token, Authorization",
    },
};
const hits = [];
let target, other;
const server = createServer((req, res) => {
    hits.push({ path: req.url, headers: req.headers });
    if (req.url === "/first") return res.writeHead(302, { Location: "./second" }).end();
    if (req.url === "/second") return res.writeHead(307, { Location: other + "/end" }).end();
    res.end(req.method);
});

before(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    target = "http://127.0.0.1:" + server.address().port;
    other = "http://localhost:" + server.address().port;
});
after(() => server.close());

async function start(t, settings) {
    const bindings = {};
    for (const [name, value] of Object.entries(settings)) {
        bindings[name] = { type: name === "FERRY_ALLOWED_HOSTS" ? "plain_text" : "secret_text", value };
    }
    const worker = await unstable_startWorker({
        config: "worker/test/wrangler.toml",
        bindings,
        dev: { server: { port: 0 }, watch: false, inspector: false, persist: false, logLevel: "none" },
    });
    t.after(() => worker.dispose());
    hits.length = 0;
    return (await worker.url).origin;
}

test("a download token protects both URL forms but leaves the homepage and preflights public", async t => {
    const base = await start(t, { FERRY_DOWNLOAD_TOKEN: "download", FERRY_TOKEN: "tunnel" });
    assert.equal((await fetch(base)).status, 200);
    assert.equal((await fetch(base + "/?utm_source=chatgpt.com")).status, 200);
    assert.equal((await fetch(base, { method: "HEAD" })).status, 200);
    const path = base + "/" + target;
    const options = await fetch(path, preflight);
    assert.equal(options.status, 204);
    assert.match(options.headers.get("Access-Control-Allow-Headers"), /x-ferry-download-token/i);
    assert.equal((await fetch(path, { method: "OPTIONS" })).status, 401);
    const urls = [path, base + "/?q=" + encodeURIComponent(target)];
    assert.equal((await fetch(urls[1] + "&utm_campaign=launch")).status, 401);
    for (const url of urls) {
        assert.equal((await fetch(url, { headers: { Authorization: "Bearer tunnel" } })).status, 401);
        assert.equal((await fetch(url, { headers: { "X-Ferry-Download-Token": "tunnel" } })).status, 401);
    }
    assert.equal(hits.length, 0);
    for (const url of urls) {
        const download = await fetch(url, { headers });
        assert.equal(download.status, 200);
        assert.match(download.headers.get("Cache-Control"), /no-store/);
    }
    assert.equal(hits.length, 2);
    for (const hit of hits) {
        assert.equal(hit.headers.authorization, "Bearer upstream");
        assert.equal(hit.headers["x-ferry-download-token"], undefined);
    }
});

test("host rules apply to both URL forms, preflights and every redirect before any disallowed fetch", async t => {
    const base = await start(t, { FERRY_ALLOWED_HOSTS: "127.0.0.1, *.Example.org, example.net" });
    for (const url of [base + "/" + other, base + "/?q=" + encodeURIComponent(other)]) {
        assert.equal((await fetch(url)).status, 403);
        assert.equal((await fetch(url, preflight)).status, 403);
    }
    for (const host of ["example.org", "notexample.org", "cdn.example.org.evil", "cdn.example.net"]) {
        assert.equal((await fetch(base + "/https://" + host, preflight)).status, 403);
    }
    for (const host of ["example.net", "cdn.Example.org", "a.b.example.org."]) {
        assert.equal((await fetch(base + "/https://" + host, preflight)).status, 204);
    }
    assert.equal(hits.length, 0);
    assert.equal((await fetch(base + "/" + target + "/first")).status, 403);
    assert.deepEqual(hits.map(hit => hit.path), ["/first", "/second"]);
});

for (const allowed of [undefined, "127.0.0.1, localhost"]) {
    test(`redirects drop credentials only on origin changes (${allowed ? "restricted" : "default"})`, async t => {
        const settings = { FERRY_DOWNLOAD_TOKEN: "download" };
        if (allowed) settings.FERRY_ALLOWED_HOSTS = allowed;
        const base = await start(t, settings);
        const result = await fetch(base + "/" + target + "/first", {
            headers: { ...headers, Cookie: "session=test", "X-Api-Key": "test", Range: "bytes=10-", "If-Range": '"v1"' },
        });
        assert.equal(result.status, 200);
        assert.equal(await result.text(), "GET");
        assert.deepEqual(hits.map(hit => hit.path), ["/first", "/second", "/end"]);
        for (const hit of hits) assert.equal(hit.headers["x-ferry-download-token"], undefined);
        assert.equal(hits[1].headers.authorization, "Bearer upstream");
        assert.equal(hits[1].headers["x-api-key"], "test");
        assert.equal(hits[2].headers.authorization, undefined);
        assert.equal(hits[2].headers.cookie, undefined);
        assert.equal(hits[2].headers["x-api-key"], undefined);
        assert.equal(hits[2].headers.range, "bytes=10-");
        assert.equal(hits[2].headers["if-range"], '"v1"');
    });
}

function upgrade(base, hostname, token) {
    return new Promise((resolve, reject) => {
        const req = request(base + "/tunnel", {
            headers: {
                Connection: "Upgrade",
                Upgrade: "websocket",
                "Sec-WebSocket-Version": "13",
                "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
                Authorization: "Bearer " + token,
                "X-Ferry-Target": hostname + ":" + server.address().port,
            },
        });
        req.on("error", reject);
        req.on("response", res => {
            res.resume();
            resolve(res.statusCode);
        });
        req.on("upgrade", (res, socket) => {
            socket.destroy();
            resolve(res.statusCode);
        });
        req.end();
    });
}

test("the tunnel checks its own bearer token and host before opening TCP", async t => {
    const base = await start(t, {
        FERRY_TOKEN: "tunnel",
        FERRY_DOWNLOAD_TOKEN: "download",
        FERRY_ALLOWED_HOSTS: "127.0.0.1",
    });
    let connections = 0;
    const count = () => connections++;
    server.on("connection", count);
    t.after(() => server.off("connection", count));
    assert.equal(await upgrade(base, "127.0.0.1", "download"), 401);
    assert.equal(await upgrade(base, "localhost", "tunnel"), 403);
    assert.equal(connections, 0);
    assert.equal(await upgrade(base, "127.0.0.1", "tunnel"), 101);
    assert.equal(connections, 1);
});

test("empty or malformed settings fail closed even after a matching entry", async t => {
    for (const value of ["", "127.0.0.1, *", "127.0.0.1, https://example.org"]) {
        const base = await start(t, { FERRY_ALLOWED_HOSTS: value, FERRY_TOKEN: "tunnel" });
        assert.equal((await fetch(base + "/" + target)).status, 503);
        assert.equal(await upgrade(base, "127.0.0.1", "tunnel"), 503);
        assert.equal(hits.length, 0);
    }
    const base = await start(t, { FERRY_DOWNLOAD_TOKEN: "" });
    assert.equal((await fetch(base + "/" + target)).status, 503);
    assert.equal(hits.length, 0);
});
