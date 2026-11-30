# HXRemote

This project is a Midi Remote and Preset editor.

UI was inspires by https://github.com/jonsolberg/hxstompcontrol.

## HX Stomp Preset-Liste laden

Die Preset-Namen werden über einen kleinen Node-Server gelesen, der `openhx-cli` verwendet.
Direkt im Browser ist das OpenHX USB-Bulk-Protokoll nicht zuverlässig verfügbar, daher läuft der Hardwarezugriff im Backend.

### Voraussetzungen

- `openhx-cli` muss installiert und im `PATH` verfügbar sein.
- Ein HX Stomp/HX Gerät muss per USB verbunden sein.

### Start

1. Server bauen:
   ```bash
   npm run build:server
   ```
2. Preset-API starten:
   ```bash
   npm run start:server
   ```
3. Angular UI starten (zweites Terminal):
   ```bash
   npm start
   ```
4. In der UI bei **Preset-Liste** auf **Presets laden** klicken.

### API

- Endpoint: `GET http://localhost:8787/api/presets?setlist=0`
- Antwort:
  ```json
  {
    "source": "openhx-cli",
    "setlist": 0,
    "count": 128,
    "presets": [
      { "index": 0, "name": "01A My Preset" }
    ]
  }
  ```

### Konfiguration

- `HXREMOTE_SERVER_PORT` (default `8787`)
- `OPENHX_CLI_BIN` (default `openhx-cli`)
- `HXREMOTE_SETLIST` (default `0`)
