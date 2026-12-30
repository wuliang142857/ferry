const get = id => document.getElementById(id);
const maxBytes = 10 * 1024 * 1024;
let current;
let pending;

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
        const changed = ferryOrigin !== current.ferryOrigin;
        const settings = { rules, ferryOrigin: ferryOrigin === defaultOrigin ? null : ferryOrigin };
        if (changed) settings.confirmedOrigin = null;
        await storage.local.set(settings);
        current = pending;
        pending = null;
        render();
        message(changed
            ? "Settings imported. Open Ferry in the toolbar to confirm the new address."
            : "Settings imported. Your existing address approval is unchanged.");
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
