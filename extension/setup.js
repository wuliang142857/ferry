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

async function choose(mode) {
    const off = mode === "decline";
    const origin = off ? null : parseOrigin(input.value.trim());
    if (!off && !origin) {
        get("error").textContent = "Enter an HTTPS origin without credentials, a path, query or fragment.";
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
    }
    get("choices").hidden = true;
    try {
        const { rules } = await readRouting();
        rules.enabled = mode === "auto";
        const update = { rules, routingOrigin: origin };
        if (!off) update.ferryOrigin = origin === defaultOrigin ? null : origin;
        await storage.local.set(update);
        input.disabled = reset.disabled = true;
        get("settings").hidden = off;
        get("error").textContent = "";
        get("status").textContent = off ? "Ferry is off. You can close this tab."
            : (rules.enabled ? "Automatic routing" : "Right-click downloads") + " enabled for " + origin + ". You can close this tab.";
    } catch {
        get("choices").hidden = false;
        get("error").textContent = "Could not save your choice. Try again.";
    }
}

readRouting().then(({ ferryOrigin, rules }) => {
    input.value = ferryOrigin ?? defaultOrigin;
    input.disabled = false;
    reset.disabled = input.value === defaultOrigin;
    get("scope").textContent = rules.scope === "exclude" && !rules.exclude.length
        ? "Send matching file links from all domains when you click them. Right-click actions stay available."
        : "Send links you click that match your saved domain and file rules. You can also use the link menu.";
    for (const button of document.querySelectorAll("#choices button")) button.onclick = () => choose(button.id);
    get("choices").hidden = false;
}, () => {
    get("error").textContent = "Could not load your settings. Reopen Ferry to try again.";
});
