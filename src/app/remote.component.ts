import { Component, inject } from '@angular/core';
import { MidiService } from './midi.service';
import { PresetService } from './preset.service';

@Component({
  templateUrl: './remote.component.html',
  selector: 'hx-remote',
})
export class RemoteComponent {
  fsActive: boolean[] = [false, false, false];
  protected readonly midi = inject(MidiService);
  protected readonly presetService = inject(PresetService);

  sendMidiCC(controller: number, value: number): void {
    switch (controller) {
      case 49:
        value = this.fsActive[0] ? 127 : 0;
        this.fsActive[0] = !this.fsActive[0];
        break;
      case 50:
        value = this.fsActive[1] ? 127 : 0;
        this.fsActive[1] = !this.fsActive[1];
        break;
      case 51:
        value = this.fsActive[2] ? 127 : 0;
        this.fsActive[2] = !this.fsActive[2];
        break;
    }
    this.midi.sendMidiCC(controller, value);
  }
}
