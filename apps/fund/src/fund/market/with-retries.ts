const RETRIES = 2;
const PAUSE_MS = 1500;

/**
 * Runs `task`, and again up to twice after a pause when it fails with an
 * error that `retryable` accepts (every error by default).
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
