const { app, BrowserWindow, Menu, dialog, session } = require("electron");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { setTimeout: wait } = require("node:timers/promises");
app.setName("Janus");
const windows = new Map();
function openMachine(station) {
  const existing = windows.get(station);
  if (existing) {
    existing.show();
    existing.focus();
    return;
  }
  const label = station ? "Janus · Secondary" : "Janus · Primary";
  const host = station ? "janus-secondary" : "janus-primary";
  const check = "http://127.0.0.1:" + (station ? 14773 : 13773);
  const workspace = "http://127.0.0.1:" + (station ? 14774 : 13774);
  let window,
    tunnel,
    ending = false,
    paired = false,
    timeout;
  function fail(reason) {
    if (ending) return;
    ending = true;
    dialog.showErrorBox(label, reason);
    window.destroy();
    tunnel?.kill();
  }
  function local(target) {
    try {
      const url = new URL(target);
      return (
        url.protocol === "http:" &&
        !url.username &&
        !url.password &&
        [check, workspace].includes(url.origin)
      );
    } catch {
      return false;
    }
  }
  async function openWorkspace() {
    for (let i = 0; i < 60 && !ending; i++) {
      let verified = false;
      for (const origin of [check, workspace]) {
        if (origin === workspace && !verified) break;
        try {
          const response = await fetch(origin, {
            signal: AbortSignal.timeout(1500),
            redirect: "error",
          });
          if (origin === check && response.ok) {
            const policy = response.headers.get("X-Janus-Policy");
            if (policy !== "preflight-v1" && policy !== "offline-v1")
              return fail(
                "Janus cannot verify this session. Update and restart the Linux launcher.",
              );
            verified = policy === "offline-v1";
          }
          if (
            !response.ok ||
            !(await response.text()).includes(
              origin === check
                ? "<title>Janus · Privacy check</title>"
                : '<meta name="janus-policy" content="offline-v1">',
            )
          )
            continue;
          if (ending) return;
          clearTimeout(timeout);
          await window.loadURL(origin);
          window.show();
          return;
        } catch {}
      }
      await wait(500);
    }
    fail("The Janus workspace did not respond. Reopen Janus to retry.");
  }
  async function pair(line) {
    try {
      const { credential } = JSON.parse(line);
      if (!paired || typeof credential !== "string" || !credential || ending)
        throw Error();
      const response = await window.webContents.session.fetch(
        workspace + "/api/auth/browser-session",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
          credentials: "include",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) throw Error();
      await window.loadURL(workspace);
    } catch {
      fail("Janus could not pair with this Mac. Reopen Janus to try again.");
    }
  }
  function connect() {
    const args = [
      "-T",
      "-o",
      "ControlPath=none",
      "-o",
      "ExitOnForwardFailure=yes",
      "-o",
      "ForwardAgent=no",
      "-o",
      "BatchMode=yes",
      "-o",
      "ServerAliveInterval=20",
      "-o",
      "ServerAliveCountMax=2",
      "-L",
      station
        ? "127.0.0.1:14773:127.0.0.1:14773"
        : "127.0.0.1:13773:127.0.0.1:13773",
      "-L",
      station
        ? "127.0.0.1:14774:127.0.0.1:14774"
        : "127.0.0.1:13774:127.0.0.1:13774",
      host,
      station
        ? "cd ~/janus/workspace && exec sh macos/desktop-session.sh secondary"
        : "cd ~/janus/workspace && exec sh macos/desktop-session.sh primary",
    ];
    tunnel = spawn("/usr/bin/ssh", args, { stdio: ["pipe", "pipe", "pipe"] });
    let busy = false,
      ready = false,
      accepted = false;
    tunnel.stderr.on("data", (chunk) => {
      if (chunk.toString().includes("Address already in use")) busy = true;
    });
    tunnel.on("error", () => fail("Unable to start SSH."));
    tunnel.stdin.on("error", () => fail("The SSH connection closed."));
    tunnel.on("close", () =>
      fail(
        busy
          ? station
            ? "Ports 14773 or 14774 are in use. Close the other tunnel and reopen Secondary."
            : "Ports 13773 or 13774 are in use. Close the other tunnel and reopen Primary."
          : "The connection closed. Check the SSH alias and the Linux installation.",
      ),
    );
    timeout = setTimeout(
      () =>
        fail(
          "The Linux host did not answer. Check your connection and reopen Janus.",
        ),
      60000,
    );
    createInterface({ input: tunnel.stdout }).on("line", (line) => {
      if (!ready && line === "READY") {
        ready = true;
        void openWorkspace();
      } else if (ready && paired && !accepted && line.startsWith("{")) {
        accepted = true;
        void pair(line);
      }
    });
  }
  function onLocation(_event, target) {
    if (
      !paired &&
      !ending &&
      new URL(target).origin === workspace &&
      new URL(target).pathname === "/pair"
    ) {
      paired = true;
      tunnel.stdin.write("PAIR\n");
    }
  }
  const profile = session.fromPartition(
    station ? "persist:janus-main" : "persist:janus",
  );
  profile.webRequest.onBeforeRequest(({ url }, callback) => {
    const allowed =
      local(url) || url.startsWith(workspace.replace("http:", "ws:") + "/");
    callback({ cancel: !allowed });
  });
  profile.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  profile.setPermissionCheckHandler(() => false);
  window = new BrowserWindow({
    title: label,
    width: 1340,
    height: 890,
    minWidth: 720,
    minHeight: 520,
    show: false,
    backgroundColor: "#10100F",
    webPreferences: {
      session: profile,
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
      webviewTag: false,
      devTools: false,
    },
  });
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const name of ["will-navigate", "will-redirect", "will-frame-navigate"])
    contents.on(name, (event, target) => {
      if (!local(event.url ?? target)) event.preventDefault();
    });
  contents.on("did-navigate", onLocation);
  contents.on("did-navigate-in-page", (event, url, main) => {
    if (main) onLocation(event, url);
  });
  window.on("close", () => {
    clearTimeout(timeout);
    ending = true;
    tunnel?.kill();
  });
  windows.set(station, window);
  window.on("closed", () => windows.delete(station));
  window.on("page-title-updated", (event, title) => {
    event.preventDefault();
    window.setTitle(label + " — " + title);
  });
  connect();
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => openMachine(false));
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(() => {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          { role: "appMenu" },
          { role: "editMenu" },
          {
            label: "Machines",
            submenu: [
              {
                label: "Primary",
                accelerator: "CmdOrCtrl+Alt+1",
                click: () => openMachine(false),
              },
              {
                label: "Secondary",
                accelerator: "CmdOrCtrl+Alt+2",
                click: () => openMachine(true),
              },
            ],
          },
          {
            label: "View",
            submenu: [
              { role: "reload" },
              { role: "resetZoom" },
              { role: "zoomIn" },
              { role: "zoomOut" },
              { role: "togglefullscreen" },
            ],
          },
          { role: "windowMenu" },
        ]),
      );
      openMachine(false);
    })
    .catch(() => {
      dialog.showErrorBox("Janus", "Unable to open the Janus window.");
      app.quit();
    });
}
