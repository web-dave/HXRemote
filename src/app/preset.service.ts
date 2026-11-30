import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface PresetName {
  index: number;
  name: string;
}

export interface SetlistName {
  index: number;
  name: string;
}

export interface DeviceProfile {
  name: string;
  vendorId: number;
  productId: number;
  presetCount: number;
  setlistCount: number;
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
  ok: boolean;
  setlist: number;
  preset: number;
}

@Service()
export class PresetService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'http://localhost:8787';

  async listSetlists(): Promise<SetlistsResponse> {
    return firstValueFrom(this.http.get<SetlistsResponse>(`${this.baseUrl}/api/setlists`));
  }

  async listPresetNames(setlist: number): Promise<PresetResponse> {
    const response = await firstValueFrom(
      this.http.get<PresetResponse>(`${this.baseUrl}/api/presets`, {
        params: { setlist: String(setlist) },
      }),
    );

    return response;
  }

  async selectPreset(setlist: number, preset: number): Promise<SelectPresetResponse> {
    return firstValueFrom(
      this.http.post<SelectPresetResponse>(`${this.baseUrl}/api/presets/select`, {
        setlist,
        preset,
      }),
    );
  }
}
