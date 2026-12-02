import { Routes } from '@angular/router';
import { RemoteComponent } from './remote.component';
import { PresetsComponent } from './presets.component';
import { PresetEditorComponent } from './preset-editor.component';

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
  {
    path: 'preset-edit',
    component: PresetEditorComponent,
  },
];
