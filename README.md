<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="workspace/brand/Small-Horizontal-Ivory.svg">
    <img src="workspace/brand/Small-Horizontal-Black.svg" width="210" alt="Janus">
  </picture>
</p>

<h1 align="center">What does your AI know about you?</h1>

<p align="center">
  A privacy-first workspace for AI coding agents, built on <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.<br>
  <a href="#try-the-demo">Try the demo</a> · <a href="#check-your-linux-machine">Check your Linux machine</a> · <a href="#tell-us-what-surprised-you">Give feedback</a>
</p>

Imagine opening a coding session on your phone while the agent runs on a server. Which time zone can the agent read? Which IP address would a model provider see?

Janus shows you what the agent machine exposes, what your browser reveals to the page, and what remains unknown. You can review the report before you start the workspace and reopen it from **Privacy** in the sidebar.

> **Early preview · Offline by default**<br>
> We're testing whether the report helps you decide what to share. You can explore sample data or inspect a real Linux machine. Provider sign-in and AI chat are blocked in this setup. No API key or AI subscription is needed.

## Try the demo

Use [Node.js](https://nodejs.org/) 22.19 or later and Git. The demo runs from a local HTML file with sample data. It needs no package install, Linux server or account.

```sh
git clone --branch privacy --single-branch https://github.com/janus-sh/Janus.git janus-privacy
cd janus-privacy/workspace
node preview.mjs
```

Open `.build/janus-demo.html` in your browser. On macOS, run `open .build/janus-demo.html` in the same terminal. Look for **Demo data** at the top.

1. Click **Show private values**. Expand **Agent machine** and **This browser**. The sample Linux server uses `Europe/Paris`. The phone uses `Europe/London`.
2. Open **Network** and compare it with **Agent visibility**. The demo labels both IP addresses **France · Paris**, yet the Codex provider region says **Unknown**. A local estimate can differ from the region a provider assigns.
3. Click **Hide private values**. This masks details on screen without changing what the workspace can access. Click **Open Janus offline** to see the demo stop before launch.

## Check your Linux machine

Use a disposable account on **x86-64 Linux** with Node.js 22.19+, npm, GNU tar, a C compiler, Linux headers, Landlock ABI 3+ and seccomp. For a remote machine, follow the [SSH instructions](workspace/README.md#start-the-offline-workspace). The [optional macOS client](workspace/README.md#optional-macos-client) also needs a Linux host.

From the same `workspace` directory on Linux, run the following commands. Installation needs internet access to download dependencies, T3 Code and an optional IP location database.

```sh
./install.sh
node launcher.mjs
```

Open [the local privacy check](http://127.0.0.1:13773) and keep the terminal open.

- **Before launch**, check for **Provider connections blocked**. Open **File access** to see which folders the workspace can read and write. Use a sample project and keep sensitive files out of the Janus profile.
- **At launch**, leave **Use server locale and time zone** off to start the workspace with `C.UTF-8` and `UTC`. Select **Open Janus offline** and follow the pairing instructions in the terminal.
- **After launch**, open **Privacy** in the sidebar. Check whether the session settings match your choices. Press Ctrl+C in the launcher terminal to stop.

The report describes potential access. It cannot prove which files an agent read, what a provider stored or whether your IP is hidden. The file and network restrictions apply to processes started by the launcher. [Read the privacy boundaries](workspace/README.md#privacy-boundaries).

## Tell us what surprised you

**What did you think your agent could see before opening Janus? What surprised you or still feels unclear?** One concrete example helps us decide what to explain or protect next.

[Share feedback in a public GitHub issue](https://github.com/janus-sh/Janus/issues/new?title=%5BPrivacy%20preview%5D%20&body=Please%20leave%20out%20identifying%20details%2C%20secrets%20and%20logs.%0A%0AMode%20%28demo%20or%20Linux%20workspace%29%0A%0AI%20expected...%0A%0AI%20saw...%0A%0AI%20wanted%20to%20control...%0A). Tell us which mode you tried and where you got stuck. Leave out IP addresses, names, file paths, tokens and raw logs. Use **Demo data** for screenshots.

For a security issue, [report it privately](https://github.com/janus-sh/Janus/security/advisories/new).

---

[Workspace setup and tests](workspace/README.md) · [Janus license](LICENSE) · [T3 Code license](workspace/brand/T3-LICENSE.txt)
