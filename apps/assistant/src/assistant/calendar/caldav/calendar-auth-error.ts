/**
 * The calendar server refused the login. The message starts with "Invalid
 * credentials" so that tsdav keeps this error while it tries more URLs during
 * discovery, and so that a stored run error is recognised as a refused login.
 */
export class CalendarAuthError extends Error {
  constructor() {
    super("Invalid credentials: the calendar server refused the login");
    this.name = "CalendarAuthError";
  }
}
