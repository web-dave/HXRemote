import { Service, signal } from '@angular/core';
import { HxWebUsbClient } from './hx-webusb.client';
import {
  type DeviceProfile,
  type PresetName,
  type SetlistName,
} from './hx-webusb.models';

export type { DeviceProfile, PresetName, SetlistName } from './hx-webusb.models';

interface ActivePresetState {
  setlist: number;
  preset: number;
}

interface PresetResponse {
  device: DeviceProfile;
  setlist: number;
  presets: PresetName[];
}

interface SetlistsResponse {
  device: DeviceProfile;
  setlists: SetlistName[];
}

interface SelectPresetResponse {
  ok: true;
  setlist: number;
  preset: number;
}

const ACTIVE_PRESET_KEY = 'hxremote.activePreset';

@Service()
export class PresetService {
  private readonly client = new HxWebUsbClient();
  private readonly presetCache = new Map<number, PresetName[]>();
  private initialization: Promise<void> | null = null;
  private connection: Promise<boolean> | null = null;

  readonly connected = signal(false);
  readonly device = signal<DeviceProfile | null>(null);
  readonly connectionMessage = signal<string>('Kein HX-Gerät verbunden');
  readonly currentPreset = signal<PresetName | null>(null);
  readonly currentSetlist = signal<number | null>(null);

  initialize(): Promise<void> {
    this.initialization ??= this.initializeAuthorizedDevice();
    return this.initialization;
  }

  async connect(): Promise<DeviceProfile> {
    this.connection = null;
    const profile = await this.client.requestDevice();
    this.device.set(profile);
    this.connected.set(true);
    this.connectionMessage.set(`${profile.name} verbunden`);
    return profile;
  }

  async disconnect(): Promise<void> {
    await this.client.disconnect();
    this.connected.set(false);
    this.device.set(null);
    this.connectionMessage.set('Kein HX-Gerät verbunden');
  }

  async initializeActivePreset(presets: PresetName[], setlist: number): Promise<void> {
    const active = this.loadActivePreset();
    if (!active) {
      this.currentSetlist.set(setlist);
      this.currentPreset.set(null);
      return;
    }

    this.currentSetlist.set(active.setlist);
    this.currentPreset.set(
      active.setlist === setlist
        ? (presets.find((preset) => preset.index === active.preset) ?? null)
        : null,
    );
  }

  async updateActivePresetFromMidi(setlist: number, presetIndex: number): Promise<void> {
    this.storeActivePreset({ setlist, preset: presetIndex });
    const preset = this.presetCache.get(setlist)?.find((item) => item.index === presetIndex);
    this.currentSetlist.set(setlist);
    this.currentPreset.set(preset ?? null);
  }

  async updateActivePresetFromProgramChange(setlist: number, presetIndex: number): Promise<void> {
    await this.updateActivePresetFromMidi(setlist, presetIndex);
  }

  async loadPresetForIndex(setlist: number, presetIndex: number): Promise<void> {
    const cached = this.presetCache.get(setlist);
    const existing = cached?.find((preset) => preset.index === presetIndex);
    if (existing) {
      this.currentSetlist.set(setlist);
      this.currentPreset.set(existing);
      return;
    }

    try {
      const response = await this.listPresetNames(setlist);
      const preset = response.presets.find((item) => item.index === presetIndex) ?? null;
      this.currentSetlist.set(setlist);
      this.currentPreset.set(preset);
    } catch (error) {
      console.warn('Aktuelles Preset konnte nach MIDI-Program-Change nicht geladen werden:', error);
    }
  }

  async listSetlists(): Promise<SetlistsResponse> {
    await this.ensureConnected();
    const setlists = await this.client.listSetlists();
    return { device: this.client.getProfile(), setlists };
  }

  async listPresetNames(setlist: number): Promise<PresetResponse> {
    await this.ensureConnected();
    const presets = await this.client.listPresets(setlist);
    this.presetCache.set(setlist, presets);
    return { device: this.client.getProfile(), setlist, presets };
  }

  async selectPreset(setlist: number, preset: number): Promise<SelectPresetResponse> {
    await this.ensureConnected();
    await this.client.selectPreset(setlist, preset);
    this.storeActivePreset({ setlist, preset });
    return { ok: true, setlist, preset };
  }

  setCurrentPreset(setlist: number, preset: PresetName): void {
    this.currentSetlist.set(setlist);
    this.currentPreset.set(preset);
    this.storeActivePreset({ setlist, preset: preset.index });
  }

  private async initializeAuthorizedDevice(): Promise<void> {
    try {
      const connected = await this.connectAuthorized();
      if (!connected) {
        return;
      }

      const profile = this.client.getProfile();
      this.connected.set(true);
      this.device.set(profile);
      this.connectionMessage.set(`${profile.name} verbunden`);

      const active = this.loadActivePreset();
      const setlist = active?.setlist ?? 0;
      if (setlist < profile.setlistCount) {
        const response = await this.listPresetNames(setlist);
        await this.initializeActivePreset(response.presets, setlist);
      }
    } catch (error) {
      this.connectionMessage.set(error instanceof Error ? error.message : String(error));
      console.warn('HX-WebUSB konnte beim App-Start nicht verbunden werden:', error);
    }
  }

  private async ensureConnected(): Promise<void> {
    if (this.client.isConnected()) {
      return;
    }

    const connected = await this.connectAuthorized();
    if (!connected) {
      throw new Error('Kein freigegebenes HX-Gerät gefunden. Klicke auf „HX verbinden“.');
    }

    const profile = this.client.getProfile();
    this.connected.set(true);
    this.device.set(profile);
    this.connectionMessage.set(`${profile.name} verbunden`);
  }

  private connectAuthorized(): Promise<boolean> {
    this.connection ??= this.client.connectAuthorized().finally(() => {
      this.connection = null;
    });
    return this.connection;
  }

  private loadActivePreset(): ActivePresetState | null {
    try {
      const raw = localStorage.getItem(ACTIVE_PRESET_KEY);
      if (!raw) {
        return null;
      }
      const state = JSON.parse(raw) as Partial<ActivePresetState>;
      if (Number.isInteger(state.setlist) && Number.isInteger(state.preset)) {
        return { setlist: state.setlist as number, preset: state.preset as number };
      }
    } catch (error) {
      console.warn('Aktives Preset konnte nicht aus localStorage gelesen werden:', error);
    }
    return null;
  }

  private storeActivePreset(state: ActivePresetState): void {
    localStorage.setItem(ACTIVE_PRESET_KEY, JSON.stringify(state));
  }
}
