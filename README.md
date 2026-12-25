# 🖥️ PGN for Windows and Mac

The PGN desktop program opens PGN in its own window on your computer. It uses the same PGN account, chats, DMs, Movie Night and Agency as the phone app and the PGN website. It is all one network.

## What you get

- **Its own window.** PGN opens on the Discord-style PC layout, with no browser tabs or address bar.
- **Stays running in the background.** Closing the window keeps PGN in the **system tray** (Windows) or **menu bar** (Mac), so alerts still come in. Right-click the icon to **Open**, switch **Open at sign-in**, or **Quit**.
- **Unread count on the icon.** A red dot on the Windows taskbar, or a number on the Mac Dock.
- **One window at a time.** Opening PGN again brings the window you already have to the front.
- **Pop-out windows.** A DM or the movie can open in its own small window.
- **Movie Night voice and Agency calls.** Hold **Space** to talk.
- **Updates itself.** On Windows, new versions download in the background and PGN asks you to restart. On Mac, a pop-up tells you a new version is out and opens the download page. You can also use **Check for updates** in the tray / menu bar menu.
- **Safe links.** Links to other websites open in your normal browser.

## Download and install

Go to **[Releases](../../releases/latest)** and download the file for your computer:

| Computer | File | How to install |
|---|---|---|
| Windows 10 / 11 | `PGN-Setup.exe` | Double-click it. PGN installs and opens, and adds a desktop shortcut. |
| Mac (Intel or Apple silicon) | `PGN.dmg` | Open it and drag **PGN** into **Applications**. |

### First-time warning (normal for now)

The program isn't signed with a paid Microsoft or Apple certificate yet, so your computer may warn you the first time you open it:

- **Windows:** on "Windows protected your PC", click **More info**, then **Run anyway**.
- **Mac:** open PGN once. Then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to PGN.

You only need to do this once.

## Building a new version (for the PGN team)

GitHub builds the program for you. Nothing needs to be installed on your own computer.

1. Make sure the latest PGN is **published**, because the program loads the live PGN website.
2. On GitHub, open the **Actions** tab, then **"PGN desktop program"**, then **Run workflow**.
   - Or push a tag such as `v1.1.1`.
3. Wait about 10 minutes. `PGN-Setup.exe` and `PGN.dmg` then appear on the **Releases** page.
4. To show the **Download** button inside PGN, paste the Releases page link into **Admin → Settings → Windows / Mac download**.

**Before each new build, raise `"version"` in `package.json`** (for example 1.1.0 → 1.1.1). Installed programs only update when the version number goes up.

### Which PGN address the program opens

The program opens the address in `config.json`:

```json
{ "url": "https://pgn-hub.emergent.host" }
```

If PGN moves to a new web address, update it there and run the build again.

## Files in this folder

| File | What it does |
|---|---|
| `main.js` | Opens the PGN window and sets up the tray / menu bar icon, open at sign-in, unread badge and the one-window rule. |
| `preload.js` | Lets the PGN page send only its unread count to the program. It has no other access to your computer. |
| `config.json` | The PGN web address the program opens. |
| `package.json` | Program name, version and build settings for Windows and Mac. |
| `build/` | App icon, tray icon and the red unread dot. |
| `.github/workflows/desktop.yml` | The GitHub build that makes the Windows and Mac files. |

## Running it locally (developers)

```bash

yarn install
yarn start        # opens PGN in a window
yarn dist:win     # builds PGN-Setup.exe (on Windows)
yarn dist:mac     # builds PGN.dmg (on a Mac)
```

## Coming later

- Signed Windows and Mac program, so the first-time warning goes away. This needs paid Microsoft and Apple certificates.
