import { Service } from '@angular/core';

@Service()
export class MidiService {
  private midiAccess: MIDIAccess | null = null;
  private midiOutput: MIDIOutput | null = null;
  private midiInput: MIDIInput | null = null;
  private midiCCListeners = new Set<(controller: number, value: number, channel: number) => void>();

  async init(): Promise<void> {
    await this.initWebMidi();
  }

  async initWebMidi(): Promise<void> {
    if (!('requestMIDIAccess' in navigator)) {
      console.error('WebMIDI wird von diesem Browser nicht unterstützt.');
      return;
    }

    try {
      this.midiAccess = await navigator.requestMIDIAccess();
      const outputs = Array.from(this.midiAccess.outputs.values());
      this.midiOutput = outputs[0] ?? null;

      if (!this.midiOutput) {
        console.warn('Kein MIDI-Output gefunden.');
      }
      this.midiInput = Array.from(this.midiAccess.inputs.values())[0];
      if (!this.midiInput) {
        console.warn('Kein MIDI-Input gefunden.');
      } else {
        this.midiInput.onmidimessage = (message) => {
          if (message.data && message.data[0]) {
            const status = message.data[0];
            const channel = status & 0x0f;
            const eventType = status >> 4;

            if (channel == 4) {
              console.log('midi', message);
            }
          }
        };
      }
    } catch (error) {
      console.error('Fehler beim Aufbau der WebMIDI-Verbindung:', error);
    }
  }

  sendMidiCC(controller: number, value: number, channel = 4): void {
    if (!this.midiOutput) {
      console.warn('Kein MIDI-Output verfügbar.');
      return;
    }

    const safeChannel = Math.min(16, Math.max(1, channel));
    const safeController = Math.min(127, Math.max(0, controller));
    const safeValue = Math.min(127, Math.max(0, value));

    const status = 0xb0 + (safeChannel - 1);
    this.midiOutput.send([status, safeController, safeValue]);
  }

  constructor() {
    this.init();
  }
}
