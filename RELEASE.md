# TunerAtlas releases

Before publishing, check that the repository and GitHub destination belong to TunerAtlas. Build the macOS DMG with `CI=true` to skip the Finder layout script. If you mount the DMG for verification, use `-nobrowse -noautoopen`. See the [macOS build instructions](src-tauri/README.md).

Attach one `SHA256SUMS.txt` to the GitHub release. Include one line for each published package, including the Homebrew Catalog Browser Mod IPK when it ships with the release. Verify the checksums before publishing.

## Local release archive

After publishing, copy the Mac DMG to the folder configured as `TUNERATLAS_DMG_ARCHIVE_DIR`. If the release includes the Homebrew Catalog Browser Mod, copy its IPK to the folder configured as `TUNERATLAS_IPK_ARCHIVE_DIR`.

Read the two archive paths from `~/Library/Application Support/TunerAtlas/release-archive.json`. This file contains one JSON string for each of the names above and lives outside the repository, so it remains available after a fresh clone on the same Mac. Environment variables of the same name can override the file for a specific release. On a new Mac, set the paths before copying any artifacts.

Verify each archive copy against the published checksum before removing an older version of the same package from that destination. Keep unrelated files in place. In the release summary, give the exact paths to the built app and the archived packages.
