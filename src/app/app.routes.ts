import { Routes } from '@angular/router';
import { RemoteComponent } from './remote.component';
import { PresetsComponent } from './presets.component';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'remote',
    pathMatch: 'full',
  },
  {
    path: 'remote',
    component: RemoteComponent,
  },
  {
    path: 'presets',
    component: PresetsComponent,
  },
];
