import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Service, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, throwError } from 'rxjs';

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
  readonly currentPreset = signal<PresetName | null>(null);
  readonly currentSetlist = signal<number | null>(null);

  async listSetlists(): Promise<SetlistsResponse> {
    return firstValueFrom(
      this.http
        .get<SetlistsResponse>(`${this.baseUrl}/api/setlists`)
        .pipe(catchError((error: unknown) => throwError(() => this.backendError(error)))),
    );
  }

  async listPresetNames(setlist: number): Promise<PresetResponse> {
    const response = await firstValueFrom(
      this.http
        .get<PresetResponse>(`${this.baseUrl}/api/presets`, {
          params: { setlist: String(setlist) },
        })
        .pipe(catchError((error: unknown) => throwError(() => this.backendError(error)))),
    );

    return response;
  }

  async selectPreset(setlist: number, preset: number): Promise<SelectPresetResponse> {
    const response = await firstValueFrom(
      this.http
        .post<SelectPresetResponse>(`${this.baseUrl}/api/presets/select`, {
          setlist,
          preset,
        })
        .pipe(catchError((error: unknown) => throwError(() => this.backendError(error)))),
    );

    return response;
  }

  setCurrentPreset(setlist: number, preset: PresetName): void {
    this.currentSetlist.set(setlist);
    this.currentPreset.set(preset);
  }

  private backendError(error: unknown): Error {
    if (error instanceof HttpErrorResponse) {
      const payload = error.error;
      if (payload && typeof payload === 'object' && 'error' in payload) {
        const message = payload.error;
        if (typeof message === 'string') {
          return new Error(message);
        }
      }
      return new Error(`Server nicht erreichbar (${error.status}). Läuft der Node-Server?`);
    }

    return error instanceof Error ? error : new Error(String(error));
  }
}
