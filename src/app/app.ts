import { Component, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'hx-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <nav style="display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid #303030">
      <a routerLink="/remote" routerLinkActive="active">Remote</a>
      <a routerLink="/presets" routerLinkActive="active">Presets</a>
    </nav>
    <router-outlet />
  `,
})
export class App {
  protected readonly title = signal('HXRemote');
}
