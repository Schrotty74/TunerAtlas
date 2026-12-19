# TunerAtlas

<img src="src-tauri/icons/128x128@2x.png" alt="TunerAtlas app icon" width="128" height="128">

Manage apps, plugins, files, and SSH sessions on LG webOS TVs and Enigma2 receivers from your Mac. TunerAtlas began as the [Schrotty74 fork](https://github.com/Schrotty74/TunerAtlas) of [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop).

## Download

See the [latest fork release](https://github.com/Schrotty74/TunerAtlas/releases/latest) or download the Apple Silicon disk image for [version 1.99.28](https://github.com/Schrotty74/TunerAtlas/releases/tag/v1.99.28):

[`TunerAtlas_1.99.28_arm64.dmg`](https://github.com/Schrotty74/TunerAtlas/releases/download/v1.99.28/TunerAtlas_1.99.28_arm64.dmg)

This build is for Apple Silicon Macs. It is ad-hoc signed and not notarized by Apple. macOS may require approval to open it; see [Apple's instructions](https://support.apple.com/en-us/102445).

## Features

### Enigma2 receivers

- Browse installed plugins and packages available from the receiver’s feeds. Install a local IPK or choose a plugin from the feed.
- Check for plugin updates. Install them individually or select **Update all** to install the available plugin updates in one operation.
- Open **Info** to see the receiver model, the system image it is running, and the kernel version.
- Open **Debug** for crash reports, Enigma2 logs, kernel messages, and the OSCam Live Log. The OSCam view decodes entries from WebIF on port 8081 so you can read them as they arrive.
- Use the built-in SSH terminal and file manager with the receiver.

### webOS apps and package sources

- Install local IPK files or apps from Homebrew Channel and custom JSON catalogs. Launch, update, and uninstall apps; install beta packages when a catalog provides them.
- Add and remove custom sources using HTTPS catalog addresses or supported GitHub repository URLs. Homebrew Channel remains the protected default source.
- Search app names, IDs, and descriptions across one or all sources, including paginated catalogs.
- Filter by installed, not installed, updates available, favorites, or new apps. Sort names A–Z or Z–A.
- Refresh one source or all sources and see the last successful refresh time. Cached results remain visible if a source fails, with an error and retry control.
- Mark newly added apps after the first successful catalog check and optionally show in-app notices after refreshing. Mark new entries as seen.
- Compare an app's source, version, and package address before choosing where to install it from.
- Check installed apps for updates from custom sources as well as Homebrew Channel, and review each available source.
- Save favorites by app ID across sources.
- Queue multiple apps for sequential installation. Each item keeps its chosen source and target TV; pending items can be removed or canceled. Compatibility checks remain in place.
- View the last 100 installation results under History, with success or failure, target TV, time, and available app metadata. New installations and updates are recorded; existing apps are not imported retrospectively.
- Load embedded or linked package manifests, require HTTPS IPK addresses and SHA-256 hashes, and report how many invalid entries were skipped.

### Optional: Homebrew Catalog Browser Mod for LG webOS

[Homebrew Catalog Browser Mod 1.2.1](homebrew/catalog-browser/) is a separate TV app based on Homebrew Channel 0.8.0. It adds app search, round controls and one row per app in **Installed** and **Updates**. Install the IPK on a compatible rooted LG TV and open it once. Then go to **Settings → Package sources → Sync with a TV** in TunerAtlas and select your TV. The two apps share custom catalog addresses, and restoring a backup can add previously removed sources back to the TV. [Download the TV IPK](https://github.com/Schrotty74/TunerAtlas/releases/download/v1.99.28/Homebrew-Channel_0.8.0_Catalog-Browser-Mod-1.2.1_all.ipk)

The **Extra non-free software** switch controls the optional Homebrew catalog on each device. In TunerAtlas, find it under **Package sources**. The Mac includes this catalog in search and update checks when the switch is on.

### TV management, files, and SSH

- Manage multiple developer-mode or rooted TVs without installing the LG SDK.
- Open SSH terminal sessions in multiple tabs.
- Browse TV files, upload, download, and delete files, create folders, and view file metadata and storage usage.
- Inspect model, firmware, webOS version, SoC, and Homebrew Channel information. Capture TV screenshots with root access.
- Read crash reports and, where TV permissions allow, system logs, kernel messages, and Luna service activity.
- Display Developer Mode time remaining, warn throughout the app during the final 24 hours, renew the session, and generate a script for scheduled renewal.

### Backup and restore

- Export and restore custom package sources as a portable JSON backup, including the last selected catalog and the **Extra non-free software** setting.
- Back up the appearance theme and package sources together. Restore validates the backup, merges sources, and skips duplicate addresses.
- Keep TV credentials and device configuration out of source and settings backups.

### macOS appearance

- Choose Glass, Graphite, Nord, or macOS Clear, with a saved theme selection. Glass and macOS Clear follow the system light/dark preference; Graphite and Nord use dark palettes.
- Use native Liquid Glass window effects on macOS 26 and later, with native sidebar material as a fallback on older macOS versions.
- Enter Glass fullscreen on the current desktop through the sidebar, Window menu, or `Control+Command+Shift+F`. Press Escape to leave it after any open dialog or menu has handled the key. Standard macOS fullscreen remains available.
- Build and package this fork for macOS on Apple Silicon.

Under **Apps > Available**, choose **All sources** or one catalog. Enable **Search all sources** to search across catalogs. **Refresh** reloads the current scope; **Refresh all** reloads every configured source. New-app notices appear after a refresh, and the first successful load establishes the baseline.

Manage sources and JSON backups under **Settings > Package sources** (also accessible through **More** in compact layouts). Source-only backups remain supported. Settings backups include the theme and sources; they exclude TV credentials and configuration. **Apps > History** records new installation attempts and updates, without importing previously installed apps.

See the [macOS build instructions](src-tauri/README.md) and [changelog](CHANGELOG.md).

## Screenshots

Click a preview to view the full-size screenshot.

<p>
  <a href="docs/screenshots/device-setup.png"><img src="docs/screenshots/device-setup.png" alt="Device setup" width="320"></a>
  <a href="docs/screenshots/appearance.png"><img src="docs/screenshots/appearance.png" alt="Appearance and themes" width="320"></a>
  <a href="docs/screenshots/sources-backup.png"><img src="docs/screenshots/sources-backup.png" alt="Package sources and backups" width="320"></a>
  <a href="docs/screenshots/file-manager.png"><img src="docs/screenshots/file-manager.png" alt="TV file manager" width="320"></a>
  <a href="docs/screenshots/ssh-terminal.png"><img src="docs/screenshots/ssh-terminal.png" alt="Built-in SSH terminal" width="320"></a>
  <a href="docs/screenshots/device-info.png"><img src="docs/screenshots/device-info.png" alt="TV device information" width="320"></a>
  <a href="docs/screenshots/available-apps.png"><img src="docs/screenshots/available-apps.png" alt="Available apps and catalog search" width="320"></a>
</p>

## Scheduled Developer Mode renewal

The generated renewal script requires `curl`, `jq`, and OpenSSH (`ssh` and `ssh-keygen`) on the machine that runs it. Install these with that system's package manager before scheduling the script. The script keeps a token cache for periods when the TV is unreachable and exits with an error if renewal fails.

## License

This project is licensed under the [Apache License 2.0](LICENSE). The fork builds on [webOS Dev Manager by the webOS Homebrew Team](https://github.com/webosbrew/dev-manager-desktop).

## Repo activity

![Alt](https://repobeats.axiom.co/api/embed/fed2e0692bd1432e648b6a3201a75552fc8b0215.svg "Repobeats analytics image")
