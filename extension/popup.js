const get = id => document.getElementById(id);
let rules;

function showAccess({ ferryOrigin, routingOrigin }) {
    const origin = ferryOrigin ?? defaultOrigin;
    const approved = routingOrigin === origin;
    get("review-origin").hidden = approved;
    get("toggle").hidden = get("disclosure").hidden = get("revoke").hidden = !approved;
    document.querySelector("main").hidden = !approved;
    get("active-origin").textContent = origin;
    get("recipient").textContent = new URL(origin).host;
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
    get("state").textContent = rules.enabled ? "Automatic" : "Right-click only";
    for (const radio of document.querySelectorAll("[name=scope]")) radio.checked = radio.value === rules.scope;
    const domains = rules[rules.scope];
    showTags("domains", rules.scope, domains);
    if (!rules.enabled) {
        get("domain-hint").textContent = "These rules apply when you turn on automatic downloads.";
    } else if (rules.scope === "include") {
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

readRouting().then(data => {
    rules = data.rules;
    showAccess(data);
    storage.onChanged.addListener(async (changes, area) => {
        if (area !== "local" || (!changes.rules && !changes.ferryOrigin && !changes.routingOrigin)) return;
        const latest = await readRouting();
        rules = latest.rules;
        showAccess(latest);
        render();
    });
    get("revoke").onclick = async () => {
        try {
            await storage.local.set({ routingOrigin: null, rules: { ...rules, enabled: false } });
        } catch {
            get("error").textContent = "Could not revoke access. Try again.";
        }
    };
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
