import { Routes } from '@angular/router';
import { DetectorComponent } from './detector/detector.component';
import { HomeComponent } from './home/home.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'detector', component: DetectorComponent },
  { path: '**', redirectTo: '' }
];