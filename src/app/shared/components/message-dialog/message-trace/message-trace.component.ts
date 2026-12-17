import {Component, ChangeDetectionStrategy} from '@angular/core';

@Component({
    selector: 'app-message-trace',
    templateUrl: './message-trace.component.html',
    styleUrls: ['./message-trace.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MessageTraceComponent {

  message: string = '';
  error: unknown;
  detailsCollapsed: boolean = true;

  constructor() {
  }

}
