const get = id => document.getElementById(id);
const version = 1;
const maxBytes = 10 * 1024 * 1024;
let current;
let pending;

function hasFields(value, fields) {
    return value !== null && typeof value === "object" && !Array.isArray(value) &&
        Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

function validList(values, parse) {
    return Array.isArray(values) && values.every(value => typeof value === "string" && parse(value) === value) &&
        new Set(values).size === values.length;
}

function validate(data) {
    if (!hasFields(data, ["version", "ferryOrigin", "rules"])) {
        throw new Error("Choose a Ferry settings file with the original fields.");
    }
    if (data.version !== version) throw new Error(`Unsupported backup version. Choose a version ${version} file.`);
    if (typeof data.ferryOrigin !== "string" || parseOrigin(data.ferryOrigin) !== data.ferryOrigin) {
        throw new Error("The backup must contain a valid HTTPS Ferry address.");
    }
    const rules = data.rules;
    if (!hasFields(rules, ["enabled", "scope", "include", "exclude", "suffixes"]) ||
        typeof rules.enabled !== "boolean" || !["include", "exclude"].includes(rules.scope)) {
        throw new Error("The backup has missing or invalid rule settings.");
    }
    // Never let an invalid pattern silently turn into a broader domain rule.
    for (const key of ["include", "exclude"]) {
        if (!validList(rules[key], text => destinationRule(text)?.value)) {
            throw new Error("The " + key + " list contains an invalid or duplicate rule.");
        }
    }
    if (!validList(rules.suffixes, parseSuffix)) throw new Error("Check the backup for invalid or duplicate file types.");
    return data;
}

async function readSettings() {
    const data = await storage.local.get({ rules: defaults, ferryOrigin: null });
    const { enabled, scope, include, exclude, suffixes } = normalizeRules(data.rules);
    return validate({
        version,
        ferryOrigin: data.ferryOrigin ?? defaultOrigin,
        rules: { enabled, scope, include, exclude, suffixes },
    });
}

function describe(values) {
    if (!values.length) return "None";
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = values.length + (values.length === 1 ? " entry" : " entries");
    const list = document.createElement("ul");
    for (const value of values) {
        const item = document.createElement("li");
        item.textContent = value;
        list.append(item);
    }
    details.append(summary, list);
    return details;
}

function render() {
    const body = document.querySelector("tbody");
    body.replaceChildren();
    const rows = [
        ["Ferry address", data => data.ferryOrigin],
        ["Auto-rewrite", data => data.rules.enabled ? "On" : "Off"],
        ["Mode", data => data.rules.scope === "include" ? "Only listed" : "All except listed"],
        ["Include rules", data => describe(data.rules.include)],
        ["Exclude rules", data => describe(data.rules.exclude)],
        ["File types", data => describe(data.rules.suffixes.map(type => "." + type))],
    ];
    for (const [label, value] of rows) {
        const row = body.insertRow();
        const header = document.createElement("th");
        header.scope = "row";
        header.textContent = label;
        row.append(header);
        row.insertCell().append(value(current));
        if (pending) row.insertCell().append(value(pending));
    }
    get("incoming").hidden = get("review").hidden = !pending;
    get("recipient").textContent = pending?.ferryOrigin ?? "";
    document.querySelector("table").hidden = false;
}

function message(text, error = false) {
    get("error").textContent = error ? text : "";
    get("status").textContent = error ? "" : text;
}

get("export").onclick = async () => {
    try {
        const data = await readSettings();
        const file = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" });
        if (file.size > maxBytes) return message("The backup exceeds 10 MiB. Shorten your rule lists and try again.", true);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = "ferry-settings.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        message("Check your downloads for ferry-settings.json.");
    } catch {
        message("Could not export the saved settings. Reopen this page and try again.", true);
    }
};

get("import").onclick = () => get("file").click();
get("file").onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    get("import").disabled = true;
    pending = null;
    render();
    message("");
    try {
        if (file.size > maxBytes) throw new Error("Choose a backup of 10 MiB or less.");
        pending = validate(JSON.parse(await file.text()));
        render();
        get("cancel").focus();
    } catch (error) {
        message(error instanceof SyntaxError ? "Invalid JSON. Choose a Ferry settings file." : error.message, true);
    } finally {
        get("import").disabled = false;
    }
};

get("cancel").onclick = () => {
    pending = null;
    render();
    message("Import canceled. Your settings are unchanged.");
    get("import").focus();
};

get("apply").onclick = async () => {
    const { ferryOrigin, rules } = pending;
    get("apply").disabled = get("cancel").disabled = get("import").disabled = true;
    try {
        await storage.local.set({ rules, ferryOrigin: ferryOrigin === defaultOrigin ? null : ferryOrigin });
        current = pending;
        pending = null;
        render();
        message("Settings imported. Open tabs now use these rules.");
    } catch {
        message("Could not save this backup. Your settings are unchanged.", true);
    } finally {
        get("apply").disabled = get("cancel").disabled = get("import").disabled = false;
    }
};

async function load() {
    try {
        current = await readSettings();
        render();
        get("export").disabled = get("import").disabled = false;
    } catch {
        message("Could not load the saved settings. Reopen this page and try again.", true);
    }
}

storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.rules || changes.ferryOrigin)) load();
});
load();
