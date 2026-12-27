// Errors of the transport to the server; .code: unconfigured | insecure | offline | auth | conflict | error.
export class TransportError extends Error {
  constructor(code, msg, extra = {}) { super(msg || code); this.code = code; Object.assign(this, extra); }
}
