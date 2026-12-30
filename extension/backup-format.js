const version = 1;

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
