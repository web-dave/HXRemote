# HXRemote

This project is a Midi Remote and Preset editor.

UI was inspires by https://github.com/jonsolberg/hxstompcontrol.

## HX Stomp direkt im Frontend (WebUSB)

Die Angular-App implementiert das OpenHX USB-Protokoll direkt im Browser über WebUSB.
Ein Node-Server wird für den Betrieb der Website nicht benötigt.

### Voraussetzungen

- Ein HX Gerät muss per USB verbunden sein.
- Chrome oder Edge; Safari und Firefox unterstützen WebUSB derzeit nicht.
- Die Website muss über HTTPS oder `localhost` geöffnet werden.
- Unterstützte Geräte:
  - HX Stomp
  - HX Stomp XL
  - Helix Floor

### Start

1. Angular UI starten:
   ```bash
   npm start
   ```
2. In der UI die Route `/presets` öffnen.
3. Einmal auf **HX verbinden** klicken und das Gerät im Browserdialog freigeben.
4. Setlists und Presets können anschließend direkt im Browser gelesen und ausgewählt werden.

WebUSB verlangt für die erste Gerätefreigabe einen Benutzerklick. Bereits freigegebene Geräte
werden bei späteren Starts automatisch wiederverbunden.

Das aktive Preset wird im Browser in `localStorage` gehalten. MIDI-Program-Changes und direkte
Preset-Auswahl aktualisieren diesen Zustand; ein vollwertiger „aktuelles Preset abfragen“-Befehl
existiert im bisher dokumentierten OpenHX-USB-Protokoll nicht.

### Optionaler Node-Server

Der bestehende Node-Server kann weiterhin für Diagnosezwecke gebaut und gestartet werden:

```bash
npm run build:server
HXREMOTE_DEBUG=1 npm run start:server
```

`HXREMOTE_DEBUG=1` aktiviert dort USB-IN/OUT-Hexausgaben und HTTP-Request-Logs.

### macOS: USB-Zugriff verweigert

Bei optionalem Node-Server kann bei `LIBUSB_ERROR_ACCESS` folgendes helfen:

1. HX Edit bzw. andere Programme schließen, die das HX-Gerät als USB-Gerät verwenden.
2. Server einmal unter macOS mit Administratorrechten starten:
   ```bash
   sudo npm run start:server
   ```
3. Bei macOS-Sandbox-/Privacy-Problemen ist die Node-App über einen normalen Terminalprozess auszuführen;
   VS Code-Entwicklungs-Terminals können eingeschränkter sein.
4. Das Gerät danach ab-/anstecken und den Server neu starten.

Hinweis: Das Programm prüft für Reads `LIBUSB_TRANSFER_TIMED_OUT` als normales Drain-Ende.
Ein Timeout in einem Request-Read bedeutet dagegen, dass der HX-Handshake oder die Session
nicht synchronisiert wurde. Der Server meldet diesen Fall weiterhin diagnostisch über die API.
