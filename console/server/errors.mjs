// Errors the Console answers with, and the marker a route group returns for a request that is not its own.
import { UserError } from '../../scripts/lib/subscription-core.mjs';

// ---- tasks with a live log. One at a time PER STORE (two stores can be worked on together); a task about everything waits for all ---
// Who is asking: set once per request (or per approved request being run), read wherever a task is started.
export class Busy extends UserError {}

export class Denied extends UserError {
  constructor(message, status = 403, code = '', extra = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra; // more for the page to read, e.g. which code was emailed
  }
}

// What a group of routes answers when the request is not one of its own.
export const NOT_HANDLED = Symbol('not handled');
