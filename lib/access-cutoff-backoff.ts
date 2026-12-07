/** Minutes to wait before the next delivery attempt of an unconfirmed cut-off: 1, 2, 4 … capped at 3 hours. Delivery retries, never data polling. */
export const MAX_BACKOFF_MINUTES = 180;
export const backoffMinutes = (attempts: number): number => Math.min(2 ** Math.max(attempts - 1, 0), MAX_BACKOFF_MINUTES);

/** How long a claimed attempt is held, so two workers never send the same request at once. */
export const LEASE_MINUTES = 5;
