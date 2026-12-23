// The upstream module must never execute until the launcher confirms isolation.
const script = document.querySelector("script[data-janus-entry]");
const policy = document.querySelector('meta[name="janus-policy"]')?.content;
const checkPort = { 13774: 13773, 14774: 14773 }[location.port];
const check = "http://127.0.0.1:" + checkPort;
let timer;
function blocked() {
  let notice = document.getElementById("janus-blocked");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "janus-blocked";
    notice.setAttribute("role", "alert");
    document.body.append(notice);
  }
  notice.textContent =
    policy === "codex-v1"
      ? "External links are blocked on this device. Sign in on the Linux desktop."
      : "Offline · Provider sign-in and external links are blocked.";
  clearTimeout(timer);
  timer = setTimeout(() => notice.remove(), 5000);
  return null;
}
function local(url) {
  try {
    const target = new URL(url, location.href);
    return (
      target.protocol === "http:" &&
      target.origin === location.origin &&
      !target.username &&
      !target.password
    );
  } catch {
    return false;
  }
}
async function boot() {
  if (
    !checkPort ||
    location.hostname !== "127.0.0.1" ||
    location.protocol !== "http:" ||
    !window.navigation
  )
    throw Error();
  const csp = document.createElement("meta");
  csp.httpEquiv = "Content-Security-Policy";
  csp.content =
    "connect-src 'self' ws://" +
    location.host +
    " " +
    check +
    "/policy; frame-src " +
    check +
    "/report";
  document.head.append(csp);
  // Peer connections may discover routes outside fetch and WebSocket.
  for (const name of [
    "RTCPeerConnection",
    "webkitRTCPeerConnection",
    "WebTransport",
  ]) {
    Object.defineProperty(window, name, {
      value: undefined,
      writable: false,
      configurable: false,
    });
  }
  Object.defineProperty(window, "open", {
    value: blocked,
    writable: false,
    configurable: false,
  });
  window.navigation.addEventListener("navigate", (event) => {
    if (!local(event.destination.url)) {
      event.preventDefault();
      blocked();
    }
  });
  for (const type of ["click", "auxclick"]) {
    window.addEventListener(
      type,
      (event) => {
        const link = event
          .composedPath()
          .find(
            (node) =>
              node instanceof HTMLAnchorElement || node instanceof SVGAElement,
          );
        if (!link) return;
        if (
          link.getAttribute("target") ||
          !local(link.getAttribute("href")) ||
          link.hasAttribute("ping")
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
          blocked();
        }
      },
      true,
    );
  }
  const response = await fetch(check + "/policy", {
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(5000),
  });
  if (
    !["offline-v1", "codex-v1"].includes(policy) ||
    !response.ok ||
    (await response.text()) !== policy
  )
    throw Error();
  await import(script.getAttribute("data-janus-entry"));
}
boot().catch(() => {
  document.body.textContent =
    "Janus stopped. The workspace policy could not be verified. Restart Janus with the current launcher and a supported browser.";
});
