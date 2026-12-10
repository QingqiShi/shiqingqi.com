const RETRIES = 2;
const PAUSE_MS = 1500;

/**
 * Runs `task`. When it fails with an error that `retryable` accepts (every
 * error by default), it runs `task` again after a pause, up to twice.
 */
export async function withRetries<T>(
  task: () => Promise<T>,
  retryable: (error: unknown) => boolean = () => true,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= RETRIES || !retryable(error)) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, PAUSE_MS * (attempt + 1)),
      );
    }
  }
}
