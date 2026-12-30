const get = id => document.getElementById(id);
let rules;

function setupOrigin(origin, confirmedOrigin) {
    const change = get("change-origin");
    const editor = get("origin-editor");
    const input = get("origin");
    const error = get("origin-error");
    const reset = get("reset-origin");

    function showEditor(open) {
        const approved = confirmedOrigin === origin;
        get("review-origin").hidden = approved || open;
        get("toggle").hidden = get("disclosure").hidden = document.querySelector("main").hidden = !approved;
        get("review-host").textContent = new URL(origin).host;
        get("review-mode").textContent = !rules.enabled
            ? "Automatic rewriting is off. You can still use the link menu."
            : rules.scope === "exclude" && !rules.exclude.length
                ? "Matching file types on all sites will use this address."
                : "Matching downloads will use your saved site and file type rules.";
        get("active-origin").textContent = origin;
        get("recipient").textContent = new URL(origin).host;
        change.textContent = open ? "Cancel" : "Change";
        change.setAttribute("aria-expanded", String(open));
        editor.hidden = !open;
        reset.hidden = origin === defaultOrigin;
        input.value = origin;
        input.removeAttribute("aria-invalid");
        error.textContent = "";
        if (open) input.select();
    }

    async function apply(next) {
        try {
            if (next !== origin) {
                await storage.local.set({ ferryOrigin: next === defaultOrigin ? null : next, confirmedOrigin: null });
                confirmedOrigin = null;
            }
        } catch {
            error.textContent = "Could not save this address. Try again.";
            return;
        }
        origin = next;
        showEditor(false);
        change.focus();
    }

    get("later").onclick = () => window.close();
    get("confirm-origin").onclick = async () => {
        const selected = origin;
        try {
            await storage.local.set({ confirmedOrigin: selected });
            confirmedOrigin = selected;
            showEditor(false);
            get("enabled").focus();
        } catch {
            get("error").textContent = "Could not confirm this address. Try again.";
        }
    };
    change.disabled = false;
    change.onclick = () => showEditor(editor.hidden);
    reset.textContent = "Restore default (" + new URL(defaultOrigin).host + ")";
    reset.onclick = () => apply(defaultOrigin);
    input.oninput = () => {
        input.removeAttribute("aria-invalid");
        error.textContent = "";
    };
    get("origin-form").onsubmit = event => {
        event.preventDefault();
        const next = parseOrigin(input.value.trim());
        if (next) return apply(next);
        error.textContent = "Enter an HTTPS address like https://ferry.example.com without credentials, a path, query or fragment.";
        input.setAttribute("aria-invalid", "true");
        input.focus();
    };
    showEditor(false);
}

function addCheckboxes(id, types) {
    for (const type of types) {
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = type;
        box.addEventListener("change", () => {
            if (box.checked) rules.suffixes.push(type);
            else rules.suffixes = rules.suffixes.filter(item => item !== type);
            save();
        });
        label.append(box, "." + type);
        get(id).append(label);
    }
}

function showTags(id, key, values) {
    const list = get(id);
    list.replaceChildren();
    for (const value of values) {
        const button = document.createElement("button");
        button.textContent = value + " ×";
        button.setAttribute("aria-label", "Remove " + value);
        button.addEventListener("click", () => {
            rules[key] = rules[key].filter(item => item !== value);
            save();
        });
        list.append(button);
    }
}

function render() {
    get("enabled").checked = rules.enabled;
    get("state").textContent = rules.enabled ? "On" : "Off";
    for (const radio of document.querySelectorAll("[name=scope]")) radio.checked = radio.value === rules.scope;
    const domains = rules[rules.scope];
    showTags("domains", rules.scope, domains);
    if (rules.scope === "include") {
        get("domain-hint").textContent = domains.length
            ? "Only downloads matching these rules use Ferry."
            : "No downloads use Ferry yet. Add a rule to start.";
    } else {
        get("domain-hint").textContent = domains.length
            ? "Downloads matching these rules bypass Ferry."
            : "All domains use Ferry. Add a rule to bypass it.";
    }
    const selected = new Set(rules.suffixes);
    for (const box of document.querySelectorAll(".types input")) box.checked = selected.has(box.value);
    const extra = rules.suffixes.filter(type => !defaults.suffixes.includes(type));
    showTags("extra", "suffixes", extra);
    get("count").textContent = otherTypes.filter(type => selected.has(type)).length + " of " + otherTypes.length;
    get("all").disabled = defaults.suffixes.every(type => selected.has(type));
    get("clear").disabled = selected.size === 0;
    get("empty").hidden = selected.size > 0;
}

async function save() {
    get("error").textContent = "";
    render();
    try {
        await storage.local.set({ rules });
    } catch {
        get("error").textContent = "Could not save your settings. Reopen Ferry to try again.";
    }
}

function addEntry(id, getList, parse, message) {
    const form = get(id);
    const input = form.querySelector("input");
    form.addEventListener("submit", event => {
        event.preventDefault();
        const value = parse(input.value.trim());
        if (!value) {
            input.setCustomValidity(message);
            input.reportValidity();
            return;
        }
        const list = getList();
        if (!list.includes(value)) list.push(value);
        input.value = "";
        input.focus();
        save();
    });
    input.addEventListener("input", () => input.setCustomValidity(""));
}

storage.local.get({ rules: defaults, ferryOrigin: null, confirmedOrigin: null }).then(data => {
    rules = normalizeRules(data.rules);
    setupOrigin(data.ferryOrigin ?? defaultOrigin, data.confirmedOrigin);
    addCheckboxes("common", commonTypes);
    addCheckboxes("other", otherTypes);
    render();

    get("enabled").onchange = event => {
        rules.enabled = event.target.checked;
        save();
    };
    get("scope").onchange = event => {
        rules.scope = event.target.value;
        save();
    };
    get("all").onclick = () => {
        rules.suffixes = [...new Set([...defaults.suffixes, ...rules.suffixes])];
        save();
    };
    get("clear").onclick = () => {
        rules.suffixes = [];
        save();
    };
    addEntry("add-domain", () => rules[rules.scope], text => destinationRule(text)?.value,
        "Enter a domain or URL pattern such as *.example.com.");
    addEntry("add-type", () => rules.suffixes, parseSuffix, "Enter an extension such as pdf or tar.gz.");
}, () => {
    get("error").textContent = "Could not load your settings.";
});
