import { Routes } from '@angular/router';
import { RemoteComponent } from './remote.component';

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
];
