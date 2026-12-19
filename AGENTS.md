# Release-Prüfsummen

- Veröffentliche pro öffentlicher Beta und Final genau eine `SHA256SUMS.txt`. Sie enthält für jede veröffentlichte DMG- oder ZIP-Datei eine Zeile mit Dateiname und SHA-256-Wert. Prüfe die Datei vor dem Upload. Veröffentliche keine zusätzlichen Einzeldateien mit Prüfsummen.

Für macOS erstellt `scripts/list-release-artifacts.js` bereits die Sammeldatei. Prüfe ihre Einträge gegen die fertigen Pakete, bevor du ein freigegebenes Release veröffentlichst.

Release-Ablauf siehe [RELEASE.md](RELEASE.md). Lokale Ablageorte stehen in `.local-tools/RELEASE.md`, falls vorhanden.
