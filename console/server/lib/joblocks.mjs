// Which tasks may run at the same time in the Console.
// A task about one store locks only that store, so two stores can be updated at once. A task that touches everything
// (update all stores, saving settings for all of them, connecting Cloudflare) needs the whole Console to itself.
export const WHOLE = '*';

export class JobLocks {
  #running = new Map(); // job id -> { id, title, key }

  // Throws a readable message when the task cannot start now; otherwise reserves the lock.
  acquire(id, title, key = WHOLE) {
    for (const item of this.#running.values()) {
      if (key === WHOLE || item.key === WHOLE)
        throw new LockError(`Please wait: "${item.title}" is still running.`);
      if (item.key === key)
        throw new LockError(
          `This store already has a task running: "${item.title}". Wait for it to finish.`,
        );
    }
    this.#running.set(id, { id, title, key });
  }

  release(id) {
    this.#running.delete(id);
  }

  list() {
    return [...this.#running.values()];
  }

  // The task that is running for this store (or for everything), if any.
  on(key) {
    return this.list().find((item) => item.key === key || item.key === WHOLE) || null;
  }
}

export class LockError extends Error {}
