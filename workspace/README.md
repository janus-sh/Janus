# Janus workspace

**What does your AI know about you?**

This branch previews the privacy check and a Linux workspace built on [T3 Code v0.1.17](https://github.com/pingdotgg/t3code/tree/7d83e0cad934e53da313b1e4e410695d9706669d). The installer verifies the release archive and prepares a separate set of branded web assets. The [upstream license](brand/T3-LICENSE.txt) is included.

## Try the privacy check

From this directory, run `node preview.mjs` and open `.build/janus-demo.html`. This demo uses sample data. It does not start a server or contact a model.

## Start the offline workspace

Use an x86-64 Linux host with Node.js 22.19 or later, npm, GNU tar, a C compiler, Linux headers, Landlock ABI 3 or newer and seccomp. Use a disposable user account for this preview. Installation downloads dependencies, the pinned T3 release and an optional [DB-IP City Lite](https://db-ip.com/db/download/ip-to-city-lite) database ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The runtime looks up interface addresses locally. A database estimate cannot tell you which location a provider assigned to your connection.

```sh
git clone --branch privacy --single-branch https://github.com/janus-sh/Janus.git ~/janus
cd ~/janus/workspace
./install.sh
node launcher.mjs
```

Open [the local privacy check](http://127.0.0.1:13773). Review the machine and browser details, choose **Open Janus offline** and follow the pairing instructions in your terminal. Keep the pairing token private. Press Ctrl+C in the terminal to stop the workspace.

For a remote host, use SSH forwarding before starting the launcher there. Replace `user@host` with your own login. Keep both services bound to loopback.

```sh
ssh -L 127.0.0.1:13773:127.0.0.1:13773 -L 127.0.0.1:13774:127.0.0.1:13774 user@host
```

## Privacy boundaries

- The launcher separates projects, settings and the Codex home under `~/.local/share/janus`. Only put files there that the workspace may access. Use **Privacy** in the sidebar to return to the report.
- **Hide private values** changes the display only. The report describes potential access. It cannot establish what an external service read or retained.
- The default launch blocks outbound connections from the workspace. Codex is installed but disabled. Signing in and sending prompts require an operator-managed online deployment. This preview omits host-specific services and credentials. Do not treat online access as anonymous.
- The restrictions apply to processes started by the launcher. They do not cover the rest of the machine. Keep the checkout and extracted release under your control.

## Optional macOS client

Run `npm ci --ignore-scripts` and `node macos/build.mjs` in this directory to build unsigned Electron archives under `.build/mac`. This is a source preview. No signed or notarized installer is included.

Configure your own OpenSSH alias `janus-primary` on the Mac and verify key-based login. A second host can use `janus-secondary`. Each host needs the Linux installation above at `~/janus/workspace`, with Node.js and tmux available to non-interactive SSH commands. Use distinct hosts. Close any manual forwards before opening the client. The client starts a session over SSH and uses local ports 13773–13774 for the primary host or 14773–14774 for the secondary host.

## Development

After installation, run `npm ci --ignore-scripts`, install Chromium with `npm exec -- playwright install chromium` and run `npm test`. To use an existing Chromium executable, set `CHROMIUM_PATH`. The two additional smoke tests, `node smoke.mjs` and `node brand-smoke.mjs`, require an isolated network namespace with only loopback active.
