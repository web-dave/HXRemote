# HXRemote

This project is a Midi Remote and Preset editor.

UI was inspires by https://github.com/jonsolberg/hxstompcontrol.

## HX Stomp API im Node-Server

Der Node-Server implementiert das OpenHX USB-Protokoll direkt in TypeScript (ohne `openhx-cli`).
Direkt im Browser ist das USB-Bulk-Protokoll nicht zuverlässig verfügbar, daher läuft der Hardwarezugriff im Backend.

### Voraussetzungen

- Ein HX Gerät muss per USB verbunden sein.
- Unterstützte Geräte:
  - HX Stomp
  - HX Stomp XL
  - Helix Floor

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
4. In der UI die Route `/presets` öffnen und dort Setlists/Presets laden.

### API

- `GET http://localhost:8787/api/device`
  - Liefert das erkannte HX-Geräteprofil.
- `GET http://localhost:8787/api/setlists`
  - Liest Setlist-Namen vom Gerät.
- `GET http://localhost:8787/api/presets?setlist=0`
  - Liest Preset-Namen der Setlist.
- `POST http://localhost:8787/api/presets/select`
  - Aktiviert ein Preset auf dem Gerät.
  - JSON-Body:
    ```json
    {
      "setlist": 0,
      "preset": 5
    }
    ```

### Konfiguration

- `HXREMOTE_SERVER_PORT` (default `8787`)
- `HXREMOTE_SETLIST` (default `0`)
