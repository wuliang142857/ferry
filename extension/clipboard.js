chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message.type !== "copy") return;
    const field = document.querySelector("textarea");
    field.value = message.text;
    field.select();
    respond(document.execCommand("copy"));
});
