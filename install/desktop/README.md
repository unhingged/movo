# movo on a desktop

**On hold since 27 December 2026: for now movo only comes for Docker.** What is here stays as it is.

One program, `movo`, for Windows and Mac. It is the setup window, the small menu next to the clock, and the window that removes movo. The server is another program and lies beside it. Rust with Tauri 2, and plain pages in `ui/`.

```
movo-setup.exe / movo.app  ->  the setup window, without rights
        asks Windows or macOS for an administrator
                           ->  the same program again, with rights and without a window: copies, adds the service, opens the port, starts
the service                ->  Movo.Server keep --home <home>, under an account of its own
movo --hidden              ->  the menu, at every sign-in
```

| | Windows | Mac |
|---|---|---|
| Program | `C:\Program Files\movo`, or `movo` on another disk | `movo.app` in Applications, on this Mac or another disk |
| Home: `movo.json`, `versions`, `run` | the same folder | `/Library/movo` |
| Data | `C:\ProgramData\movo` | `/Library/Application Support/movo` |
| Service and account | `movo`, `NT SERVICE\movo` | `com.unhingged.movo`, `_movo` |
| Command | `movo new-password owner`, in a terminal as administrator | the same, and it asks for the Mac's password |
| Remove | Settings, Apps, movo | `/Applications/movo.app/Contents/MacOS/movo --uninstall` |

Only the account that installed movo, administrators and the system can read the menu's key in `run`. Everybody else who signs in sees whether movo runs, and can open it.

The windows leave the web view's own small stores behind: `%LOCALAPPDATA%\com.unhingged.movo` on Windows, `~/Library/WebKit` and `~/Library/Caches` on a Mac. There is nothing of movo in them.

## Building

It needs Rust, the .NET SDK, Node, and on Windows the C++ build tools of Visual Studio. First the server with the web app, then the setup around it:

```sh
(cd web && npm run build)
dotnet publish server/Movo.Server -c Release -r win-x64 --self-contained true -p:DebugType=none -o out/win-x64
node install/desktop/build.mjs windows out/win-x64 out/setup       # movo-setup.exe
node install/desktop/build.mjs mac out/osx-arm64 out/setup         # movo.app and movo.dmg
```

`install/release/make.sh` makes the same server folders. The version stands in `Cargo.toml` too, so change both.

Before people get it, both need a signature. Without one, Windows warns with SmartScreen and macOS refuses to open it. Windows: sign `movo.exe` before it is packed, and `movo-setup.exe` after. The zip inside is still found behind a signature. Mac: a Developer ID, the hardened runtime with the right to make code while it runs (`com.apple.security.cs.allow-jit`), and Apple's notarization. None of that is done or tried.

After changes: `node install/desktop/sync.mjs` takes the styles and icons from the prototype again, `node apps/movo/scripts/icon/make.mjs` makes the program's icon and the one by the clock. That script comes to this repository together with movo's apps.

## Tests

```sh
cd install/desktop
cargo test
node test/pages.mjs <folder>                                # the pages next to the prototype: each text, its place, size and colour, light and dark
cargo build && node test/real.mjs <program> <published server> <folder>   # the real program with a real movo, on a Mac
node ../../tools/cases.mjs install-windows install-mac port-taken          # with a stage
```

`movo --pretend <folder>` installs into that folder. The files are real, and what would change the computer is written to `commands.txt`. `--os windows` does it as Windows would, `--port` begins with another port, `--payload` takes the server from another setup, and a file called `refuse` in the folder says no to the administrator. `cargo test -- --ignored` really adds the service and takes it away again: only on a Windows that is thrown away afterwards.

A trial build of the Windows program works on a Mac in a Linux container, with `gcc-mingw-w64-x86-64` and the target `x86_64-pc-windows-gnu`. It needs `WebView2Loader.dll` beside it, so it can't be the setup that people download.

## Try on Windows

None of this has been tried on a real Windows. Take a computer or a virtual machine that can be reset, with Windows 11, and once with Windows 10. Build the setup there as above.

1. **Setup.** Open `movo-setup.exe` as an ordinary user. The window says Install movo, without a scroll bar and with nothing cut off, also at 150 % and with dark colours. Where lists `C:\Program Files\movo` and one line for each other disk that is built in.
2. **No.** Install, then No. It says Nothing was installed, and `C:\Program Files\movo` isn't there.
3. **Yes.** Install, then Yes. Four jobs go by without a black window. Then movo is running, with two addresses. Open both, the second one from a phone in the same network.
4. **The service.** `sc qc movo` in a terminal: AUTO_START, `NT SERVICE\movo`, and the path in quotes with `keep --home`. `sc qfailure movo` shows three restarts. End `Movo.Server.exe` in the Task Manager: movo is back within a minute.
5. **Restart** the computer and don't sign in. The phone still reaches movo. Sign in: the icon is by the clock.
6. **The menu.** Press the icon: the menu is above it, inside the screen, also with the taskbar at the top or the side and on a second screen. It has no frame of its own, and its corners are clean. Press beside it: it closes. Press the icon again: it closes too and stays closed. Try each line. Open movo, Pause downloads, Start with the computer (Windows asks, then `sc qc movo` says DEMAND_START), New password for the owner (after the first setup, a page opens), Check for updates, Quit this menu.
7. **The shortcut** on the desktop: without the icon it brings the icon and the menu back, with the icon it opens movo in the browser. In the light and the dark taskbar the icon can be seen.
8. **Somebody else.** Sign in with a second account that isn't an administrator. The menu has only the state, Open movo and Quit this menu. `type "C:\Program Files\movo\run\tray.json"` and `dir C:\ProgramData\movo` are both refused. `sc start movo` works when movo is stopped, `sc stop movo` is refused.
9. **Port.** Start something on 6686 first (`python -m http.server 6686`), then install. It names `python.exe`, offers 6687, and movo runs there. The firewall has one rule called movo, for private networks only, with the right port.
10. **The command.** `movo new-password owner` in a new terminal as administrator prints a link that opens.
11. **Over it.** Run the setup again while movo runs. The port and the data stay, the menu comes back once, and a "Start with the computer" that was off stays off.
12. **Another disk.** Install to `D:\movo`. `icacls D:\movo` shows that users can only read. Make a folder `D:\movo` by hand before a first installation: the setup doesn't touch it and says so.
13. **Movies.** Choose a folder on D:, one in `C:\Users\<name>\Videos` and one on a NAS. The service has an account of its own, so the second and the third will probably need rights first. Write down what movo says there.
14. **Remove.** Settings, Apps, movo, Uninstall. The service, the rule, the icon, both shortcuts and the entry in Path are gone, `C:\ProgramData\movo` is still there. Install again: everything is as before. Then remove it with the data.
15. **Without WebView2** (an old Windows 10): a message says what is missing and opens Microsoft's page for it.

## Try on a Mac

The windows, the menu and a real movo behind them ran on macOS 27 from a folder. What asks for an administrator has not run. Take a Mac, or a virtual one, that can be reset.

1. **Setup.** Open `movo.dmg`, then movo. Install, then Cancel: Nothing was installed. Install, then the password: four jobs, then movo is running.
2. **The service.** `sudo launchctl print system/com.unhingged.movo` says running, with the user `_movo`. `dscl . -read /Users/_movo` has a number from 450 to 499, and the account isn't on the sign-in screen.
3. **Restart** and don't sign in: movo answers from a phone. Sign in: the icon is in the bar. macOS may say once that movo added something that runs in the background.
4. **The menu**, each line as on Windows. Start with the computer asks for the password. When it is off, movo stays off after a restart, and Start movo in the menu starts it.
5. **Somebody else.** A second account that isn't an administrator sees the state, Open movo and Quit this menu, and `cat /Library/movo/run/tray.json` is refused.
6. **The command.** `movo new-password owner` in the Terminal asks for the password and prints a link. Afterwards nothing in `/Library/Application Support/movo` belongs to root.
7. **Firewall.** Turn it on in System Settings, Network, Firewall, then install. Try movo from a phone, with nobody signed in and with somebody signed in. Write down whether macOS asks, what it calls movo, who may answer, and what the phone gets until then. Then choose Don't Allow or Deny once, and look for the way back under Options. Do all of it again after an update, after a second one, and with a signed build. See below.
8. **Movies on another disk.** macOS may keep a background service away from outside disks and from the folders of a person. Choose one of each, and write down what movo says.
9. **Over it**, **another disk** and **Remove**, as on Windows.

### The Mac's firewall: what is known, and what isn't

Known:

- With the firewall on, a trial build that was open to the home network was held back. Calls through the network address only waited. Calls on the Mac itself, to `localhost`, worked.
- Our builds have no signature with a name behind it (`codesign -dv` says adhoc). [Apple](https://support.apple.com/guide/mac-help/change-firewall-settings-on-mac-mh11783/mac) lets downloaded programs through by itself only when a valid authority signed them, and that setting can be turned off.
- An update is another file: `/Library/movo/versions/<version>/Movo.Server`. The setup names only the first one to the firewall, and the keeper has no right to name the next.
- The check after an update asks movo on this Mac only. It calls an update good even when phones wait.

Expected, and not seen by anybody yet:

- The setup runs `socketfilterfw --add` and `--unblockapp` as administrator, so macOS may not ask at all after the first installation. If that fails, the setup says nothing.
- After an update of an unsigned movo, macOS asks again, or phones wait without a question.
- A background service has no window. Nobody knows here whether macOS shows its question to whoever is signed in, and what happens when nobody is.
- With a Developer ID signature there is no question, neither at first nor after an update.

## What people read

These texts were in the README at the top. They go back there when this isn't on hold any more.

### Windows

- Windows 10 or 11, 64-bit
- Works in the background, also when nobody is signed in
- Asks for an administrator once, because it runs as a Windows service
- Leaves your movies and series where they are

1. Download `movo-setup.exe` and open it.
2. Choose where movo goes, then choose Install. Windows asks for an administrator.
3. Choose Open movo and make the first account.

The small icon by the clock stays afterwards. It opens movo, pauses the downloads and looks for a newer version. When you quit it, movo runs on.

### Mac

- macOS 14 or newer, Apple silicon or Intel
- Works in the background, also when nobody is signed in
- Asks for an administrator once, because it runs as a background service
- Leaves your movies and series where they are

Download `movo.dmg`, open it and open movo. The rest is the same. The icon is at the top of the screen.

**movo opens on this Mac, but a phone only waits.** Then the Mac's firewall holds movo back. When the firewall is on, macOS may ask whether movo, or Movo.Server, may accept incoming network connections. Choose Allow: it lets the other devices in your network reach movo, and it opens nothing to the internet. macOS may ask again after an update.

To change it later, open System Settings, choose Network, then Firewall, then Options. Movo.Server has to be in the list and allowed. If it isn't there, add it with the plus button. It is inside movo.app, under `Contents/Resources/server`, and after an update in `/Library/movo/versions`, in the folder with the newest number.

### Update

The Server page says when there is a newer movo. On Windows and on a Mac it has a button for it. movo makes a backup first, tries the new version, and goes back by itself when that doesn't start.

### A new password for the owner

Open the movo menu, next to the clock on Windows or at the top of the screen on a Mac, and choose New password for the owner. Or type this on the computer that runs movo.

| | |
| --- | --- |
| Windows | `movo new-password owner`, in a terminal that was opened as administrator |
| Mac | `movo new-password owner`, in Terminal. It asks for your Mac's password |

### A proxy on the same computer

With Caddy on the same computer as movo, this is the whole file:

```
movo.example.com {
	reverse_proxy localhost:6686
}
```

movo only believes a proxy on its own computer. When it runs somewhere else, name it: `--proxy 192.168.1.5`. A proxy on the same computer that says nothing about its visitors looks like that computer, and then movo doesn't ask for the code. So finish the setup before you open movo to the internet.
