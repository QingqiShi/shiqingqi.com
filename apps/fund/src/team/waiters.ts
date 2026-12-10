interface Waiter {
  check: () => boolean;
  resolve: () => void;
  reject: (error: Error) => void;
}

/**
 * Waits until conditions on the team's state hold. Code that changes the
 * state calls `notify`. After `fail`, every wait, current and future,
 * rejects with that error.
 */
export class Waiters {
  #waiters: Waiter[] = [];
  #error: Error | undefined;

  get error(): Error | undefined {
    return this.#error;
  }

  until(check: () => boolean): Promise<void> {
    if (this.#error !== undefined) return Promise.reject(this.#error);
    if (check()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.#waiters.push({ check, resolve, reject });
    });
  }

  notify(): void {
    for (const waiter of [...this.#waiters]) {
      if (!waiter.check()) continue;
      this.#waiters = this.#waiters.filter((other) => other !== waiter);
      waiter.resolve();
    }
  }

  /** Rejects every wait. Returns the error the first time and undefined after that. */
  fail(error: unknown): Error | undefined {
    if (this.#error !== undefined) return undefined;
    this.#error = error instanceof Error ? error : new Error(String(error));
    const waiters = this.#waiters;
    this.#waiters = [];
    for (const waiter of waiters) waiter.reject(this.#error);
    return this.#error;
  }
}
