async function copyOffscreen(text) {
    // Older Chrome service workers need an extension document to write the clipboard.
    await chrome.offscreen.createDocument({
        url: "clipboard.html",
        reasons: ["CLIPBOARD"],
        justification: "Copy the Ferry link selected from the context menu.",
    });
    try {
        const copied = await chrome.runtime.sendMessage({ type: "copy", text });
        if (!copied) throw new Error("Could not copy the Ferry link.");
    } finally {
        await chrome.offscreen.closeDocument();
    }
}
