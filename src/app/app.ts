import { Component, inject, signal } from '@angular/core';
import { PresetService } from './preset.service';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'hx-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <nav style="display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid #303030">
      <a routerLink="/remote" routerLinkActive="active">Remote</a>
      <a routerLink="/presets" routerLinkActive="active">Presets</a>
      <a routerLink="/preset-edit" routerLinkActive="active">PresetEditor</a>
    </nav>
    <div class="content">
      <router-outlet />
    </div>
  `,
})
export class App {
  protected readonly title = signal('HXRemote');
  private readonly presetService = inject(PresetService);

  constructor() {
    void this.initializeCurrentPreset();
  }

  private async initializeCurrentPreset(): Promise<void> {
    try {
      const setlists = await this.presetService.listSetlists();
      const setlist = setlists.setlists[0]?.index ?? 0;
      const response = await this.presetService.listPresetNames(setlist);
      await this.presetService.initializeActivePreset(response.presets, setlist);
    } catch (error) {
      console.warn('Aktuelles Preset konnte beim App-Start nicht geprüft werden:', error);
    }
  }
}
