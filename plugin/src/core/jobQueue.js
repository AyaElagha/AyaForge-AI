class JobQueueManager {
  constructor() {
    this.controller = null;
    this.running = false;
    this.sessionCostUsd = 0;
  }

  startSession() {
    this.cancel();
    this.controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    this.running = true;
    return this.controller ? this.controller.signal : undefined;
  }

  cancel() {
    if (this.controller) {
      try {
        this.controller.abort();
      } catch {
        // ignore
      }
    }
    this.controller = null;
    this.running = false;
  }

  finishSession() {
    this.running = false;
    this.controller = null;
  }

  getSignal() {
    return this.controller ? this.controller.signal : undefined;
  }

  isCancelled() {
    return Boolean(this.controller && this.controller.signal && this.controller.signal.aborted);
  }

  addEstimatedCost(usd) {
    this.sessionCostUsd += Number(usd) || 0;
    return this.sessionCostUsd;
  }

  getEstimatedCostFormatted() {
    return `$${this.sessionCostUsd.toFixed(3)}`;
  }

  /**
   * تنفيذ أي طلب سحابي مع إعادة المحاولة التلقائية عند أخطاء الضغط (429 / 503) أو انقطاع الشبكة
   */
  async runWithRetry(taskFn, { maxRetries = 2, baseDelayMs = 1200, onRetry = null } = {}) {
    let lastError = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (this.isCancelled()) {
        throw new Error("تم إلغاء العملية بواسطة المصمم.");
      }
      try {
        return await taskFn(this.getSignal());
      } catch (err) {
        if (err && (err.name === "AbortError" || String(err.message).includes("إلغاء"))) {
          throw new Error("تم إلغاء العملية فوراً.");
        }
        lastError = err;
        const msg = String(err.message || "");
        const retryable =
          msg.includes("429") ||
          msg.includes("503") ||
          msg.includes("502") ||
          msg.includes("500") ||
          msg.toLowerCase().includes("network") ||
          msg.toLowerCase().includes("fetch");

        if (!retryable || attempt === maxRetries) {
          throw err;
        }
        const waitMs = baseDelayMs * Math.pow(2, attempt);
        if (onRetry) onRetry(attempt + 1, maxRetries, waitMs);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
    throw lastError;
  }
}

const jobQueue = new JobQueueManager();

module.exports = {
  jobQueue
};
