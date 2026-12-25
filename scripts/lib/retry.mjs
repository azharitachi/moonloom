// Retrying a step that talks to a flaky network, such as the image push to Cloudflare's registry.

// Errors that are worth another try (a stalled or dropped connection, a busy registry). A wrong login or a broken
// config is NOT here: trying again would only repeat it.
const TRANSIENT =
  /fetch failed|timeout|timed out|awaiting response headers|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|socket hang up|connection (reset|refused|closed)|unexpected EOF|\bEOF\b|TLS|handshake|bad gateway|service unavailable|gateway time|too many requests|temporar|\b(429|500|502|503|504)\b|failed to (push|copy|fetch|resolve)|blob upload|error pushing|received unexpected HTTP status|no such host|network is unreachable|i\/o/i;

export const isTransient = (error) => TRANSIENT.test(String(error?.message || error));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs fn(); when it fails with a transient error, waits (20 s, 40 s, ... up to 2 min) and tries again.
export async function withRetries(
  fn,
  { tries = 6, log = () => {}, wait = 20000, sleeper = sleep } = {},
) {
  for (let counter = 1; ; counter++) {
    try {
      return await fn(counter);
    } catch (error) {
      if (counter >= tries || !isTransient(error)) throw error;
      const ms = Math.min(wait * counter, 120000);
      log(
        `The upload to Cloudflare was interrupted (attempt ${counter} of ${tries}). Trying again in ${Math.round(ms / 1000)} s. What was already sent is kept, so this goes faster.`,
      );
      await sleeper(ms);
    }
  }
}
