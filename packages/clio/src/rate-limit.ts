/** Simple token-bucket / 429-aware helper for Clio (~50 rpm peak). */

export class RateLimiter {
  private timestamps: number[] = [];

  constructor(
    private readonly maxPerMinute: number = 45,
    private readonly sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {}

  async waitTurn(): Promise<void> {
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < 60_000);
    if (this.timestamps.length >= this.maxPerMinute) {
      const oldest = this.timestamps[0]!;
      const waitMs = 60_000 - (now - oldest) + 50;
      await this.sleepFn(waitMs);
      return this.waitTurn();
    }
    this.timestamps.push(Date.now());
  }
}

export async function withRetryOn429<T>(
  fn: () => Promise<Response>,
  parse: (res: Response) => Promise<T>,
  opts: {
    maxRetries?: number;
    sleepFn?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  const maxRetries = opts.maxRetries ?? 5;
  const sleepFn =
    opts.sleepFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fn();
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After") ?? "60");
      const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 60) * 1000;
      if (attempt === maxRetries) {
        throw new Error(`Clio rate limit exceeded after ${maxRetries} retries`);
      }
      await sleepFn(waitMs);
      continue;
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Clio API error (${res.status}): ${text}`);
    }
    return parse(res);
  }
  throw new Error("unreachable");
}
