import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const defaultHost = "ferry.vibelab.tools";
const origin = new URL(process.env.FERRY_ORIGIN ?? "https://" + defaultHost);
if (origin.protocol !== "https:" || origin.port || origin.username || origin.password ||
    origin.href !== origin.origin + "/" || !/^[a-z0-9.-]+$/.test(origin.hostname)) {
    throw new Error("FERRY_ORIGIN must be an HTTPS origin such as https://ferry.example.com");
}

// The popup, content script and context menu share the same packaged default.
function customize(file) {
    return readFileSync(resolve("extension", file), "utf8").replaceAll(defaultHost, origin.hostname);
}
const privacy = readFileSync("worker/src/privacy.html", "utf8")
    .replace("{{metadata}}", "<title>Ferry Downloads privacy policy</title>");
const manifest = JSON.parse(customize("manifest.json"));
const shared = [
    "icons", "setup.html", "setup.js", "setup.css", "settings.js", "content.js", "background.js",
    "popup.html", "popup.css", "popup.js", "backup.html", "backup.css", "backup-format.js", "backup.js",
];

for (const browser of ["chrome", "firefox"]) {
    const dest = resolve("build/extensions", "ferry-" + browser);
    const archive = dest + ".zip";
    const files = browser === "chrome" ? [...shared, "offscreen.js", "clipboard.html", "clipboard.js"] : shared;
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    for (const file of files) {
        if (file === "settings.js") writeFileSync(resolve(dest, file), customize(file));
        else cpSync(resolve("extension", file), resolve(dest, file), { recursive: true });
    }

    for (const notice of ["LICENSE", "NOTICE"]) cpSync(notice, resolve(dest, notice));

    writeFileSync(dest + "/privacy.html", privacy);
    const config = { ...manifest };
    if (browser === "firefox") {
        config.permissions = manifest.permissions.filter(name => name !== "offscreen");
        config.background = { scripts: ["settings.js", "background.js"] };
        config.browser_specific_settings = {
            gecko_android: { strict_min_version: "142.0" },
            gecko: {
                id: "downloads@" + origin.hostname,
                strict_min_version: "140.0",
                data_collection_permissions: { required: ["browsingActivity", "websiteContent"] },
            },
        };
    }
    writeFileSync(dest + "/manifest.json", JSON.stringify(config, null, 2) + "\n");
    rmSync(archive, { force: true });
    execFileSync("zip", ["-q", "-X", "-r", archive, "manifest.json", "privacy.html", "LICENSE", "NOTICE", ...files], {
        cwd: dest,
        env: { ...process.env, COPYFILE_DISABLE: "1" },
    });
    console.log(archive);
}
