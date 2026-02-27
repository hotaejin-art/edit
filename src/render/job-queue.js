import { randomUUID } from "node:crypto";
import { loadJob, saveJob } from "../lib/fs-store.js";

export class JobQueue {
  constructor() {
    this.queue = [];
    this.processing = false;
  }

  async createJob(projectId) {
    const now = new Date().toISOString();
    const job = {
      id: randomUUID(),
      projectId,
      status: "queued",
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      error: null,
      result: null,
    };
    await saveJob(job);
    return job;
  }

  enqueue(job, task) {
    this.queue.push({ job, task });
    void this.process();
  }

  async process() {
    if (this.processing) {
      return;
    }
    this.processing = true;

    while (this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) {
        continue;
      }

      const { job, task } = next;
      job.status = "running";
      job.startedAt = new Date().toISOString();
      job.error = null;
      job.result = null;
      await saveJob(job);

      try {
        const result = await task();
        job.status = "completed";
        job.result = result;
      } catch (error) {
        job.status = "failed";
        job.error = error instanceof Error ? error.message : String(error);
      } finally {
        job.finishedAt = new Date().toISOString();
        await saveJob(job);
      }
    }

    this.processing = false;
    if (this.queue.length > 0) {
      void this.process();
    }
  }

  async getJob(jobId) {
    return loadJob(jobId);
  }
}
