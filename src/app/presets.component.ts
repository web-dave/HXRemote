import { Component, computed, inject, signal } from '@angular/core';
import { PresetService, type PresetName, type SetlistName } from './preset.service';

@Component({
  selector: 'hx-presets',
  templateUrl: './presets.component.html',
})
export class PresetsComponent {
  protected readonly presetService = inject(PresetService);

  protected readonly setlists = signal<SetlistName[]>([]);
  protected readonly selectedSetlist = signal(0);
  protected readonly presets = signal<PresetName[]>([]);
  protected readonly selectedPreset = signal<number | null>(null);
  protected readonly loadingSetlists = signal(false);
  protected readonly loadingPresets = signal(false);
  protected readonly selectingPreset = signal(false);
  protected readonly infoMessage = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly hasSetlists = computed(() => this.setlists().length > 0);
  protected readonly hasPresets = computed(() => this.presets().length > 0);

  constructor() {
    void this.initialize();
  }

  protected async connectDevice(): Promise<void> {
    this.loadingSetlists.set(true);
    this.errorMessage.set(null);

    try {
      await this.presetService.connect();
      await this.loadSetlists();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.errorMessage.set(`HX-Gerät konnte nicht verbunden werden: ${message}`);
    } finally {
      this.loadingSetlists.set(false);
    }
  }

  protected async loadSetlists(): Promise<void> {
    this.loadingSetlists.set(true);
    this.errorMessage.set(null);
    this.infoMessage.set(null);

    try {
      const response = await this.presetService.listSetlists();
      this.setlists.set(response.setlists);
      const firstSetlist = response.setlists[0];
      this.selectedSetlist.set(firstSetlist ? firstSetlist.index : 0);
      await this.loadPresets();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.errorMessage.set(`Setlists konnten nicht geladen werden: ${message}`);
    } finally {
      this.loadingSetlists.set(false);
    }
  }

  protected onSetlistChange(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) {
      return;
    }

    const setlist = Number.parseInt(target.value, 10);
    if (Number.isNaN(setlist)) {
      this.selectedSetlist.set(0);
      return;
    }

    this.selectedSetlist.set(setlist);
    this.presets.set([]);
    this.selectedPreset.set(null);
  }

  protected async loadPresets(): Promise<void> {
    this.loadingPresets.set(true);
    this.errorMessage.set(null);
    this.infoMessage.set(null);
    this.selectedPreset.set(null);

    try {
      const response = await this.presetService.listPresetNames(this.selectedSetlist());
      this.presets.set(response.presets);
      await this.presetService.initializeActivePreset(
        response.presets,
        this.selectedSetlist(),
      );
      this.selectedPreset.set(this.presetService.currentPreset()?.index ?? null);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.errorMessage.set(`Preset-Liste konnte nicht geladen werden: ${message}`);
    } finally {
      this.loadingPresets.set(false);
    }
  }

  protected async activatePreset(slot: number): Promise<void> {
    this.selectingPreset.set(true);
    this.errorMessage.set(null);
    this.infoMessage.set(null);

    try {
      await this.presetService.selectPreset(this.selectedSetlist(), slot);
      const preset = this.presets().find((item) => item.index === slot);
      if (preset) {
        this.presetService.setCurrentPreset(this.selectedSetlist(), preset);
      }
      this.selectedPreset.set(slot);
      this.infoMessage.set(`Preset ${slot} wurde am Gerät aktiviert.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.errorMessage.set(`Preset konnte nicht aktiviert werden: ${message}`);
    } finally {
      this.selectingPreset.set(false);
    }
  }

  private async initialize(): Promise<void> {
    await this.presetService.initialize();
    if (this.presetService.connected()) {
      await this.loadSetlists();
    }
  }
}
