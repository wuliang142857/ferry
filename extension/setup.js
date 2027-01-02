const get = id => document.getElementById(id);
const input = get("origin");
const reset = get("reset-origin");

function showDefault() {
    input.value = defaultOrigin;
    input.dispatchEvent(new Event("input"));
}

input.oninput = () => {
    input.removeAttribute("aria-invalid");
    get("error").textContent = "";
    reset.disabled = input.value === defaultOrigin;
};
reset.onclick = showDefault;

get("setup").onsubmit = async event => {
    event.preventDefault();
    const origin = parseOrigin(input.value.trim());
    if (!origin) {
        get("error").textContent = "Enter an HTTPS origin without credentials, a path, query or fragment.";
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
    }
    get("activate").disabled = true;
    try {
        const { rules } = await readRouting();
        rules.enabled = document.querySelector("[name=mode]:checked").value === "auto";
        const update = { rules, routingOrigin: origin };
        update.ferryOrigin = origin === defaultOrigin ? null : origin;
        await storage.local.set(update);
        get("setup").hidden = true;
        get("success").hidden = false;
        get("heading").textContent = "Ferry is on";
        get("intro").hidden = true;
        get("error").textContent = "";
        get("result").textContent = rules.enabled
            ? "Automatic downloads use " + origin + " when they match your rules."
            : "Right-click a download link and choose Download with Ferry to use " + origin + ".";
    } catch {
        get("error").textContent = "Could not save your choice. Try again.";
        get("activate").disabled = false;
    }
};

readRouting().then(({ ferryOrigin, routingOrigin, rules }) => {
    input.value = ferryOrigin ?? defaultOrigin;
    input.disabled = false;
    reset.disabled = input.value === defaultOrigin;
    if (routingOrigin === (ferryOrigin ?? defaultOrigin)) {
        get("heading").textContent = "Ferry download settings";
        get("activate").textContent = "Save and enable Ferry";
        document.querySelector("[name=mode][value=" + (rules.enabled ? "auto" : "manual") + "]").checked = true;
    }
    get("scope").textContent = rules.scope === "exclude" && !rules.exclude.length
        ? "Proxy matching file downloads when you click them. Other links open normally."
        : "Proxy file downloads that match your saved domain and file rules.";
    get("choices").hidden = false;
}, () => {
    get("error").textContent = "Could not load your settings. Reopen Ferry to try again.";
});
