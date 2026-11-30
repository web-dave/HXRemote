import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface PresetName {
  index: number;
  name: string;
}

interface PresetResponse {
  presets: PresetName[];
}

@Service()
export class PresetService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'http://localhost:8787';

  async listPresetNames(setlist: number): Promise<PresetName[]> {
    const response = await firstValueFrom(
      this.http.get<PresetResponse>(`${this.baseUrl}/api/presets`, {
        params: { setlist: String(setlist) },
      }),
    );

    return response.presets;
  }
}
