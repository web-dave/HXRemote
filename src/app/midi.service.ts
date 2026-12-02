import { Service, inject, signal } from '@angular/core';
import { PresetService } from './preset.service';

@Service()
export class MidiService {
  private readonly presetService = inject(PresetService);
  private midiAccess: MIDIAccess | null = null;
  private midiOutput: MIDIOutput | null = null;
  private readonly midiInputs = new Map<string, MIDIInput>();
  readonly midiStatus = signal<string>('Suche MIDI-Geräte...');
  readonly receivedMessages = signal(0);

  async init(): Promise<void> {
    await this.initWebMidi();
  }

  initWebMidi() {
    if (!('requestMIDIAccess' in navigator)) {
      this.midiStatus.set('WebMIDI wird von diesem Browser nicht unterstützt.');
      console.error(this.midiStatus());
      return;
    }

    navigator.requestMIDIAccess({ sysex: false }).then(
      (midiAccess) => {
        this.midiAccess = midiAccess;
        this.midiStatus.set('Web MIDI verbunden');
        console.log('[MIDI] Web MIDI access connected');
        this.refreshPorts();
        midiAccess.onstatechange = () => this.refreshPorts();
      },
      (error) => {
        this.midiStatus.set(`MIDI-Zugriff fehlgeschlagen: ${String(error)}`);
        console.error(this.midiStatus());
      },
    );
  }

  private refreshPorts(): void {
    if (!this.midiAccess) {
      return;
    }

    for (const input of this.midiAccess.inputs.values()) {
      if (input.state !== 'connected') {
        this.midiInputs.delete(input.id);
        continue;
      }

      if (!this.midiInputs.has(input.id)) {
        input.addEventListener('midimessage', this.handleMIDIMessage);
        void input.open().catch((error) =>
          console.error(`MIDI-Input ${input.name ?? input.id} konnte nicht geöffnet werden:`, error),
        );
        this.midiInputs.set(input.id, input);
        console.log(`MIDI-Eingang aktiviert: ${input.name ?? input.id}`);
      }
    }

    const outputs = Array.from(this.midiAccess.outputs.values()).filter(
      (output) => output.state === 'connected',
    );
    this.midiOutput =
      outputs.find((output) => /hx|line 6|helix|stomp/i.test(output.name ?? '')) ?? outputs[0] ?? null;

    const inputCount = this.midiInputs.size;
    const outputName = this.midiOutput?.name ?? 'keine';
    this.midiStatus.set(`${inputCount} MIDI-Eingang/Eingänge, Output: ${outputName}`);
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
    console.log(
      `[MIDI OUT] status=0x${status.toString(16).padStart(2, '0')} CC=${safeController} value=${safeValue} channel=${safeChannel}`,
    );
    this.midiOutput.send([status, safeController, safeValue]);
  }

  constructor() {
    this.init();
  }

  handleMIDIMessage = (message: MIDIMessageEvent): void => {
    if (!message.data || message.data.length < 2) {
      return;
    }

    this.receivedMessages.update((count) => count + 1);
    const statusByte = message.data[0];
    const data1 = message.data[1];
    const data2 = message.data[2]; // Bei Program Change (PC) ist dieses Byte undefined!

    // Die oberen 4 Bits bestimmen den Nachrichtentyp (Command)
    const command = statusByte & 0xf0;
    // Die unteren 4 Bits bestimmen den MIDI-Kanal (0-15 -> entspricht Kanal 1-16)
    const channel = (statusByte & 0x0f) + 1;
    const hex = Array.from(message.data)
      .map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');
    const port = message.currentTarget as { name?: string } | null;
    console.log(
      `[MIDI IN] port=${port?.name ?? 'unbekannt'} ${hex} channel=${channel}`,
    );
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
