import { Component, inject, OnInit } from '@angular/core';
import { MidiService } from './midi.service';

@Component({
  templateUrl: './remote.component.html',
  selector: 'hx-remote',
})
export class RemoteComponent {
  fsActive: boolean[] = [false, false, false];
  midi = inject(MidiService);

  sendMidiCC(controller: number, value: number) {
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
