"use strict";
// Keep the report in its own origin. Shell messages carry no report values.
(() => {
  const origin =
    location.port === "14774"
      ? "http://127.0.0.1:14773"
      : "http://127.0.0.1:13773";
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest("button.janus-privacy");
    if (!trigger || document.getElementById("janus-privacy-dialog")) return;
    const dialog = document.createElement("dialog");
    dialog.id = "janus-privacy-dialog";
    dialog.setAttribute("aria-label", "Privacy");
    const header = document.createElement("header");
    const title = document.createElement("strong");
    title.textContent = "Privacy";
    const close = document.createElement("button");
    close.type = "button";
    close.setAttribute("aria-label", "Close privacy");
    close.textContent = "×";
    close.onclick = () => dialog.close();
    header.append(title, close);
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.textContent = "Loading privacy report…";
    const frame = document.createElement("iframe");
    frame.title = "Janus privacy report";
    frame.referrerPolicy = "no-referrer";
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    const timeout = setTimeout(() => {
      status.textContent =
        "Privacy report unavailable. Check your Janus connection and reopen Privacy.";
    }, 8000);
    function onMessage(e) {
      if (e.origin !== origin || e.source !== frame.contentWindow) return;
      if (e.data === "janus:close") dialog.close();
      if (e.data === "janus:ready") {
        clearTimeout(timeout);
        status.remove();
        frame.style.visibility = "visible";
      }
    }
    window.addEventListener("message", onMessage);
    dialog.onclose = () => {
      clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      dialog.remove();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.close();
    };
    frame.src = origin + "/report";
    dialog.append(header, status, frame);
    document.body.append(dialog);
    dialog.showModal();
  });
})();
