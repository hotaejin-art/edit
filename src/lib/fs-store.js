import { promises as fs } from "node:fs";
import { join } from "node:path";
import {
  DATA_DIR,
  JOBS_DIR,
  OUTPUTS_DIR,
  PROJECTS_DIR,
  UPLOADS_DIR,
} from "../config.js";

function projectPath(projectId) {
  return join(PROJECTS_DIR, `${projectId}.json`);
}

function jobPath(jobId) {
  return join(JOBS_DIR, `${jobId}.json`);
}

async function readJson(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function writeJson(filePath, value) {
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function ensureDataDirs() {
  await Promise.all(
    [DATA_DIR, PROJECTS_DIR, UPLOADS_DIR, OUTPUTS_DIR, JOBS_DIR].map((dir) =>
      fs.mkdir(dir, { recursive: true }),
    ),
  );
}

export async function loadProject(projectId) {
  return readJson(projectPath(projectId));
}

export async function saveProject(project) {
  await writeJson(projectPath(project.id), project);
}

export async function loadJob(jobId) {
  return readJson(jobPath(jobId));
}

export async function saveJob(job) {
  await writeJson(jobPath(job.id), job);
}

