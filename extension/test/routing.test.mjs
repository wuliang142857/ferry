import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Load the shipped scripts together, as the browser does in each extension context.
function load(files, globals = {}) {
    const source = ["settings.js", ...files]
        .map(file => readFileSync(new URL("../" + file, import.meta.url), "utf8"))
        .join("\n");
    const context = { URL, chrome: {}, ...globals };
    runInNewContext(source, context);
    return context;
}

const origin = "https://ferry.example.org";
const target = "https://cdn.example.com/releases/tool.zip?sig=a%2Bb#download";

test("only trusted, uncanceled activations route through the currently approved server", async () => {
    const listeners = {};
    const opened = [];
    const settings = { ferryOrigin: origin, confirmedOrigin: origin };
    const sender = { id: "ferry", url: "https://page.example/", frameId: 0, tab: { id: 8, windowId: 4 } };
    const chrome = {
        storage: {
            local: { get: async defaults => ({ ...defaults, ...settings }) },
            onChanged: { addListener: fn => { listeners.change = fn; } },
        },
        runtime: {
            id: sender.id,
            onInstalled: { addListener() {} },
            onMessage: { addListener: fn => { listeners.message = fn; } },
            sendMessage: message => listeners.message(message, sender, () => {}),
        },
        contextMenus: { onClicked: { addListener() {} } },
        tabs: {
            update: (id, { url }) => opened.push([id, url]),
            create: ({ url, active }) => opened.push([active, url]),
        },
    };
    load(["background.js"], { chrome });
    load(["content.js"], {
        chrome, location: new URL(sender.url), document: { querySelector: () => null },
        window: { addEventListener: (type, fn) => { listeners[type] = fn; } },
    });
    const tick = () => new Promise(resolve => setImmediate(resolve));
    await tick();
    function change(key, value) {
        settings[key] = value;
        listeners.change({ [key]: { newValue: value } }, "local");
    }
    const link = { matches: () => true, getAttribute: name => name === "href" ? target : null };
    function click(properties = {}) {
        let canceled = false;
        const event = {
            type: "click", button: 0, shiftKey: false, cancelable: true, isTrusted: true, composedPath: () => [link],
            preventDefault() { canceled = true; }, ...properties,
        };
        listeners[event.type](event);
        return canceled;
    }
    const rules = { enabled: true, suffixes: ["zip"], include: ["*.example.com/releases/*.zip"], exclude: ["example.com"] };
    change("rules", { ...rules, scope: "include" });
    assert.equal(click(), false, "legacy server approval cannot authorize automatic routing");
    change("routingOrigin", origin);
    assert.equal(click({ isTrusted: false }), false);
    assert.equal(click({ defaultPrevented: true }), false);
    assert.equal(click({ type: "auxclick", button: 2 }), false);
    assert.equal(click(), true);
    assert.equal(click({ altKey: true }), true);
    assert.equal(click({ type: "auxclick", button: 1 }), true);
    assert.equal(click({ metaKey: true, shiftKey: true }), true);
    await tick();
    const proxy = origin + "/" + target;
    assert.deepEqual(opened, [[8, proxy], [8, target], [false, proxy], [true, proxy]]);
    change("rules", { ...rules, scope: "exclude" });
    assert.equal(click(), false);
    change("rules", { ...rules, scope: "include" });
    settings.routingOrigin = null;
    click();
    await tick();
    assert.equal(opened.length, 4, "the background must reject stale approvals");
    change("routingOrigin", null);
    assert.equal(click(), false);
});

test("unconfirmed link actions never route through a proxy, even if a different origin was approved", async () => {
    const settings = { ferryOrigin: origin, confirmedOrigin: "https://old.example" };
    const opened = [];
    const chrome = {
        storage: { local: { get: async defaults => ({ ...defaults, ...settings }) } },
        runtime: { onMessage: { addListener() {} }, onInstalled: { addListener() {} }, getURL: page => "extension://local/" + page },
        contextMenus: { onClicked: { addListener() {} } },
        tabs: { create: ({ url }) => opened.push(url) },
    };
    const { handleLink } = load(["background.js"], { chrome });
    for (const menuItemId of ["ferry", "copy", "direct"]) await handleLink({ menuItemId, linkUrl: target });
    assert.deepEqual(opened, ["extension://local/setup.html", "extension://local/setup.html", target]);
    settings.routingOrigin = origin;
    await handleLink({ menuItemId: "ferry", linkUrl: target });
    await handleLink({ menuItemId: "direct", linkUrl: origin + "/?q=" + encodeURIComponent(target) });
    assert.deepEqual(opened.slice(-2), [origin + "/" + target, target]);
});

test("a backup cannot grant consent, downgrade HTTPS or silently broaden a rule", () => {
    const { validate } = load(["backup-format.js"]);
    const rules = { enabled: true, scope: "include", include: ["*.example.com"], exclude: [], suffixes: ["zip"] };
    const backup = { version: 1, ferryOrigin: origin, rules };
    assert.deepEqual(validate(backup), backup);
    assert.throws(() => validate({ ...backup, routingOrigin: origin }), /original fields/);
    assert.throws(() => validate({ ...backup, ferryOrigin: "http://example.org" }), /HTTPS/);
    assert.throws(() => validate({ ...backup, rules: { ...rules, include: ["example.com/private"] } }), /invalid/);
});
