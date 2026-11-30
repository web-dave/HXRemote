import { Service, inject } from '@angular/core';
import { PresetService } from './preset.service';

@Service()
export class MidiService {
  private readonly presetService = inject(PresetService);
  private midiAccess: MIDIAccess | null = null;
  private midiOutput: MIDIOutput | null = null;

  async init(): Promise<void> {
    await this.initWebMidi();
  }

  initWebMidi() {
    if (!('requestMIDIAccess' in navigator)) {
      console.error('WebMIDI wird von diesem Browser nicht unterstützt.');
      return;
    }

    navigator.requestMIDIAccess().then(
      (midiAccess) => {
        console.log('Web MIDI verbunden!');
        this.midiAccess = midiAccess;
        const outputs = Array.from(this.midiAccess.outputs.values());
        this.midiOutput = outputs[0] ?? null;
        for (let input of midiAccess.inputs.values()) {
          console.log(`Eingang gefunden: ${input.name}`);
          input.addEventListener('midimessage', this.handleMIDIMessage);
        }
        midiAccess.onstatechange = ({ port }) => {
          if (!!port) {
            if (port.type === 'input' && port.state === 'connected') {
              (port as MIDIInput).addEventListener('midimessage', this.handleMIDIMessage);
            }
          }
        };
      },
      (error) => console.error('Zugriff auf MIDI-Geräte fehlgeschlagen:', error),
    );
  }

  sendMidiCC(controller: number, value: number, channel = 4): void {
    if (!this.midiOutput) {
      console.warn('Kein MIDI-Output verfügbar.');
      return;
    }

    console.log('send cc', controller, value, channel);

    const safeChannel = Math.min(16, Math.max(1, channel));
    const safeController = Math.min(127, Math.max(0, controller));
    const safeValue = Math.min(127, Math.max(0, value));

    const status = 0xb0 + (safeChannel - 1);
    this.midiOutput.send([status, safeController, safeValue]);
  }

  constructor() {
    this.init();
  }

  handleMIDIMessage = (message: MIDIMessageEvent): void => {
    // message.data ist ein Uint8Array mit 2 oder 3 Bytes
    if (!message.data) {
      return;
    }
    const statusByte = message.data[0];
    const data1 = message.data[1];
    const data2 = message.data[2]; // Bei Program Change (PC) ist dieses Byte undefined!

    // Die oberen 4 Bits bestimmen den Nachrichtentyp (Command)
    const command = statusByte & 0xf0;
    // Die unteren 4 Bits bestimmen den MIDI-Kanal (0-15 -> entspricht Kanal 1-16)
    const channel = (statusByte & 0x0f) + 1;
    // console.log(channel, command);
    // Control Change (CC): Status-Byte 0xB0 (dezimal 176 bis 191)
    if (command === 0xb0) {
      const ccNumber = data1; // Controller-Nummer (0–127)
      const ccValue = data2; // Wert (0–127)
      console.log(`[CC] Kanal: ${channel} | Controller: ${ccNumber} | Wert: ${ccValue}`);
    }

    // Program Change (PC): Status-Byte 0xC0 (dezimal 192 bis 207)
    if (command === 0xc0) {
      const programNumber = data1; // Programm-Nummer (0–127)
      console.log(`[PC] Kanal: ${channel} | Programm: ${programNumber}`);
      const setlist = this.presetService.currentSetlist() ?? 0;
      void this.presetService.updateActivePresetFromProgramChange(setlist, programNumber);
      void this.presetService.loadPresetForIndex(setlist, programNumber);
    }
  };
}
