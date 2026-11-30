import { Component, computed, inject, signal } from '@angular/core';
import { MidiService } from './midi.service';
import { PresetService, type PresetName } from './preset.service';

@Component({
  templateUrl: './remote.component.html',
  selector: 'hx-remote',
})
export class RemoteComponent {
  fsActive: boolean[] = [false, false, false];
  protected readonly midi = inject(MidiService);
  private readonly presetService = inject(PresetService);

  protected readonly setlist = signal(0);
  protected readonly presets = signal<PresetName[]>([]);
  protected readonly loadingPresets = signal(false);
  protected readonly presetError = signal<string | null>(null);
  protected readonly hasPresets = computed(() => this.presets().length > 0);
  protected readonly lcdPresetName = computed(() => {
    const firstPreset = this.presets()[0];
    return firstPreset ? firstPreset.name : 'Pick a preset';
  });

  protected updateSetlist(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const numericValue = Number.parseInt(target.value, 10);
    if (Number.isNaN(numericValue)) {
      this.setlist.set(0);
      return;
    }

    this.setlist.set(Math.min(7, Math.max(0, numericValue)));
  }

  protected async loadPresets(): Promise<void> {
    this.loadingPresets.set(true);
    this.presetError.set(null);

    try {
      const presets = await this.presetService.listPresetNames(this.setlist());
      this.presets.set(presets);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.presetError.set(`Preset-Liste konnte nicht geladen werden: ${message}`);
    } finally {
      this.loadingPresets.set(false);
    }
  }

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
