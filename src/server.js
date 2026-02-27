import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { extname, join } from "node:path";
import express from "express";
import multer from "multer";
import { OUTPUTS_DIR, PORT, PUBLIC_DIR, UPLOADS_DIR } from "./config.js";
import { ensureDataDirs, loadProject, saveProject } from "./lib/fs-store.js";
import { normalizeTimeline } from "./lib/timeline.js";
import { renderProject } from "./render/ffmpeg-renderer.js";
import { JobQueue } from "./render/job-queue.js";

await ensureDataDirs();

const app = express();
const queue = new JobQueue();

app.use(express.json({ limit: "2mb" }));
app.use(express.static(PUBLIC_DIR));
app.use("/uploads", express.static(UPLOADS_DIR));
app.use("/renders", express.static(OUTPUTS_DIR));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => {
      callback(null, UPLOADS_DIR);
    },
    filename: (_req, file, callback) => {
      const extension = extname(file.originalname || "").toLowerCase() || ".mp4";
      callback(null, `${randomUUID()}${extension}`);
    },
  }),
  limits: {
    fileSize: 1024 * 1024 * 1024,
  },
});

function buildProject(name) {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    name: typeof name === "string" && name.trim().length > 0 ? name.trim() : "Untitled Project",
    createdAt: now,
    updatedAt: now,
    sourceVideo: null,
    timeline: normalizeTimeline({}),
    latestOutput: null,
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "basic-video-editor", timestamp: new Date().toISOString() });
});

app.post("/api/projects", async (req, res, next) => {
  try {
    const project = buildProject(req.body?.name);
    await saveProject(project);
    res.status(201).json({ project });
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects/:projectId", async (req, res, next) => {
  try {
    const project = await loadProject(req.params.projectId);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    res.json({ project });
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects/:projectId/upload", upload.single("video"), async (req, res, next) => {
  try {
    const project = await loadProject(req.params.projectId);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "Video file is required. Use form field name 'video'." });
      return;
    }

    if (project.sourceVideo?.filePath && project.sourceVideo.filePath !== req.file.path) {
      await fs.unlink(project.sourceVideo.filePath).catch(() => {});
    }

    project.sourceVideo = {
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      storedName: req.file.filename,
      filePath: req.file.path,
      url: `/uploads/${req.file.filename}`,
      uploadedAt: new Date().toISOString(),
    };
    project.updatedAt = new Date().toISOString();

    await saveProject(project);
    res.json({ project });
  } catch (error) {
    next(error);
  }
});

app.put("/api/projects/:projectId/timeline", async (req, res, next) => {
  try {
    const project = await loadProject(req.params.projectId);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    project.timeline = normalizeTimeline(req.body?.timeline);
    project.updatedAt = new Date().toISOString();
    await saveProject(project);

    res.json({ project });
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects/:projectId/render", async (req, res, next) => {
  try {
    const project = await loadProject(req.params.projectId);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    if (!project.sourceVideo?.filePath) {
      res.status(400).json({ error: "Upload a source video first." });
      return;
    }

    const job = await queue.createJob(project.id);
    queue.enqueue(job, async () => renderProject(project.id, job.id));
    res.status(202).json({ job });
  } catch (error) {
    next(error);
  }
});

app.get("/api/jobs/:jobId", async (req, res, next) => {
  try {
    const job = await queue.getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Job not found." });
      return;
    }
    res.json({ job });
  } catch (error) {
    next(error);
  }
});

app.get("*", (req, res) => {
  if (req.path.startsWith("/api/")) {
    res.status(404).json({ error: "Not found." });
    return;
  }
  res.sendFile(join(PUBLIC_DIR, "index.html"));
});

app.use((error, _req, res, _next) => {
  const message = error instanceof Error ? error.message : "Internal server error.";
  res.status(500).json({ error: message });
});

app.listen(PORT, () => {
  process.stdout.write(`Video editor server running at http://localhost:${PORT}\n`);
});
