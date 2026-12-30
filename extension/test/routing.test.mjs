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

test("the content script rewrites and restores the original href as consent and rules change", async () => {
    let href = target;
    let changed;
    const link = {
        getAttribute: name => name === "href" ? href : null,
        setAttribute: (_, value) => { href = value; },
    };
    const storage = {
        local: { get: async defaults => ({ ...defaults, ferryOrigin: origin }) },
        onChanged: { addListener: listener => { changed = listener; } },
    };
    load(["content.js"], {
        chrome: { storage },
        window: { addEventListener() {} },
        document: { baseURI: "https://page.example/", querySelectorAll: () => [link] },
        location: new URL("https://page.example/"),
        MutationObserver: class { observe() {} },
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(href, target);
    changed({ confirmedOrigin: { newValue: origin } }, "local");
    assert.equal(href, origin + "/" + target);

    const rules = { enabled: true, suffixes: ["zip"], include: ["*.example.com/releases/*.zip"], exclude: ["example.com"] };
    changed({ rules: { newValue: { ...rules, scope: "exclude" } } }, "local");
    assert.equal(href, target);
    changed({ rules: { newValue: { ...rules, scope: "include" } } }, "local");
    assert.equal(href, origin + "/" + target);
    changed({ ferryOrigin: { newValue: "https://another.example" } }, "local");
    assert.equal(href, target);
});

test("unconfirmed link actions never route through a proxy, even if a different origin was approved", async () => {
    const settings = { ferryOrigin: origin, confirmedOrigin: "https://old.example" };
    const opened = [];
    const chrome = {
        storage: { local: { get: async () => settings } },
        runtime: { onInstalled: { addListener() {} }, getURL: page => "extension://local/" + page },
        contextMenus: { onClicked: { addListener() {} } },
        tabs: { create: ({ url }) => opened.push(url) },
    };
    const { handleLink } = load(["background.js"], { chrome });
    for (const menuItemId of ["ferry", "copy", "direct"]) await handleLink({ menuItemId, linkUrl: target });
    assert.deepEqual(opened, ["extension://local/popup.html", "extension://local/popup.html", target]);
    settings.confirmedOrigin = origin;
    await handleLink({ menuItemId: "ferry", linkUrl: target });
    await handleLink({ menuItemId: "direct", linkUrl: origin + "/?q=" + encodeURIComponent(target) });
    assert.deepEqual(opened.slice(-2), [origin + "/" + target, target]);
});

test("a backup cannot grant consent, downgrade HTTPS or silently broaden a rule", () => {
    const { validate } = load(["backup-format.js"]);
    const rules = { enabled: true, scope: "include", include: ["*.example.com"], exclude: [], suffixes: ["zip"] };
    const backup = { version: 1, ferryOrigin: origin, rules };
    assert.deepEqual(validate(backup), backup);
    assert.throws(() => validate({ ...backup, confirmedOrigin: origin }), /original fields/);
    assert.throws(() => validate({ ...backup, ferryOrigin: "http://example.org" }), /HTTPS/);
    assert.throws(() => validate({ ...backup, rules: { ...rules, include: ["example.com/private"] } }), /invalid/);
});
