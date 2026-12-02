# HXRemote

Browserbasierte MIDI-Fernbedienung und Preset-Verwaltung für Line 6 HX-Geräte.

Das UI ist von https://github.com/jonsolberg/hxstompcontrol inspiriert.

## Funktionen

- HX-Gerät direkt über WebUSB verbinden
- Setlists und Preset-Namen vom Gerät lesen
- Presets auswählen
- aktives Preset im Browser behalten
- MIDI-CC senden und MIDI-Program-Changes empfangen
- Preset-Editor-Oberfläche

## Voraussetzungen

- Ein HX Gerät muss per USB verbunden sein.
- Chrome oder Edge (Safari und Firefox unterstützen WebUSB derzeit nicht).
- Die Website muss über HTTPS oder `localhost` geöffnet werden.
- Unterstützte Geräte:
  - HX Stomp
  - HX Stomp XL
  - Helix Floor

## Entwicklung

Abhängigkeiten installieren:

```bash
npm install
```

Angular-Anwendung starten:

```bash
npm start
```

Danach die Seite unter `http://localhost:4200` öffnen und bei `/presets` einmal auf
**HX verbinden** klicken. WebUSB verlangt für die erste Gerätefreigabe einen Benutzerklick.
Bereits freigegebene Geräte werden bei späteren Starts automatisch wiederverbunden.

## Tests und Build

```bash
npm test -- --watch=false
npm run build
```

## Aktives Preset

Der aktive Presetzustand wird im Browser in `localStorage` gespeichert. Preset-Auswahl und
eingehende MIDI-Program-Changes aktualisieren ihn. Ein allgemein dokumentierter
„aktuelles Preset vom Gerät abfragen“-Befehl existiert im derzeit verwendeten OpenHX-Protokoll
nicht; eine lokale Auswahl kann daher bei Hardwareänderungen außerhalb der App/MIDI-Verbindung
veraltet sein.

## Hinweise

HXRemote ist nicht mit Line 6 verbunden. „HX Stomp“ und „Helix“ sind Marken der jeweiligen
Rechteinhaber. WebUSB teilt die proprietäre USB-Schnittstelle exklusiv mit dem Browser; schließe
HX Edit oder andere Programme, die dasselbe USB-Interface verwenden.

## Upcoming features

- Preset Signal Flow view (in Arbeit)
- Erweiterte Preset-Bearbeitung
- Synchronisation des aktiven Presets mit dem Gerät
- Verbesserte MIDI-Integration
