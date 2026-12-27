import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <a class="agent-guide" href="llms.txt">Automation guide for AI agents and scripts</a>
    <router-outlet />
  `,
  // Out of sight for mouse users, but in the accessibility tree and visible on keyboard focus.
  styles: `
    .agent-guide {
      position: fixed;
      top: 8px;
      left: 8px;
      z-index: 10000;
      padding: 8px 12px;
      background: #fff;
      color: #1a1a1a;
    }
    .agent-guide:not(:focus) {
      width: 1px;
      height: 1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class App {
}
