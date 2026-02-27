const state = {
  project: null,
  pollingTimer: null,
};

const projectNameInput = document.querySelector("#projectName");
const createProjectBtn = document.querySelector("#createProjectBtn");
const projectInfo = document.querySelector("#projectInfo");
const uploadForm = document.querySelector("#uploadForm");
const videoFileInput = document.querySelector("#videoFile");
const videoPreview = document.querySelector("#videoPreview");
const segmentsContainer = document.querySelector("#segments");
const subtitlesContainer = document.querySelector("#subtitles");
const addSegmentBtn = document.querySelector("#addSegmentBtn");
const addSubtitleBtn = document.querySelector("#addSubtitleBtn");
const videoFadeInSecInput = document.querySelector("#videoFadeInSec");
const videoFadeOutSecInput = document.querySelector("#videoFadeOutSec");
const audioFadeInSecInput = document.querySelector("#audioFadeInSec");
const audioFadeOutSecInput = document.querySelector("#audioFadeOutSec");
const volumeInput = document.querySelector("#volume");
const volumeValue = document.querySelector("#volumeValue");
const saveTimelineBtn = document.querySelector("#saveTimelineBtn");
const renderBtn = document.querySelector("#renderBtn");
const statusView = document.querySelector("#status");
const renderOutput = document.querySelector("#renderOutput");

function setStatus(message, isError = false) {
  statusView.textContent = message;
  statusView.style.borderColor = isError ? "#7f1d1d" : "#334155";
  statusView.style.backgroundColor = isError ? "#3f1a1a" : "#0b1220";
}

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function createNumberInput(className, value, placeholder) {
  const input = document.createElement("input");
  input.type = "number";
  input.step = "0.01";
  input.min = "0";
  input.className = className;
  input.placeholder = placeholder;
  input.value = String(value ?? "");
  return input;
}

function addSegmentRow(segment = {}) {
  const row = document.createElement("div");
  row.className = "list-row";

  const startInput = createNumberInput("segment-start", segment.start, "Start sec");
  const endInput = createNumberInput("segment-end", segment.end, "End sec");
  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = "Delete";
  removeButton.className = "danger";
  removeButton.addEventListener("click", () => row.remove());

  row.append(startInput, endInput, removeButton);
  segmentsContainer.appendChild(row);
}

function addSubtitleRow(subtitle = {}) {
  const row = document.createElement("div");
  row.className = "list-row";

  const startInput = createNumberInput("subtitle-start", subtitle.start, "Start sec");
  const endInput = createNumberInput("subtitle-end", subtitle.end, "End sec");
  const textInput = document.createElement("input");
  textInput.type = "text";
  textInput.className = "subtitle-text";
  textInput.placeholder = "Subtitle text";
  textInput.value = subtitle.text ?? "";

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = "Delete";
  removeButton.className = "danger";
  removeButton.addEventListener("click", () => row.remove());

  row.append(startInput, endInput, textInput, removeButton);
  subtitlesContainer.appendChild(row);
}

function collectTimeline() {
  const segments = [...segmentsContainer.querySelectorAll(".list-row")]
    .map((row) => ({
      start: toNumber(row.querySelector(".segment-start")?.value, 0),
      end: toNumber(row.querySelector(".segment-end")?.value, 0),
    }))
    .filter((segment) => segment.end > segment.start);

  const subtitles = [...subtitlesContainer.querySelectorAll(".list-row")]
    .map((row) => ({
      start: toNumber(row.querySelector(".subtitle-start")?.value, 0),
      end: toNumber(row.querySelector(".subtitle-end")?.value, 0),
      text: (row.querySelector(".subtitle-text")?.value ?? "").trim(),
    }))
    .filter((subtitle) => subtitle.end > subtitle.start && subtitle.text.length > 0);

  return {
    segments,
    subtitles,
    videoFadeInSec: Math.max(0, toNumber(videoFadeInSecInput.value, 0)),
    videoFadeOutSec: Math.max(0, toNumber(videoFadeOutSecInput.value, 0)),
    audioFadeInSec: Math.max(0, toNumber(audioFadeInSecInput.value, 0)),
    audioFadeOutSec: Math.max(0, toNumber(audioFadeOutSecInput.value, 0)),
    volume: Math.min(3, Math.max(0, toNumber(volumeInput.value, 1))),
  };
}

function renderProjectHeader() {
  if (!state.project) {
    projectInfo.textContent = "No project selected.";
    return;
  }

  const source = state.project.sourceVideo
    ? `source: ${state.project.sourceVideo.originalName}`
    : "source: not uploaded";

  projectInfo.textContent = `Project ${state.project.id} (${state.project.name}) | ${source}`;
}

function applyTimelineToForm(timeline = {}) {
  clearNode(segmentsContainer);
  clearNode(subtitlesContainer);

  const segments = Array.isArray(timeline.segments) ? timeline.segments : [];
  const subtitles = Array.isArray(timeline.subtitles) ? timeline.subtitles : [];

  if (segments.length === 0) {
    addSegmentRow({ start: 0, end: 5 });
  } else {
    segments.forEach((segment) => addSegmentRow(segment));
  }

  subtitles.forEach((subtitle) => addSubtitleRow(subtitle));

  videoFadeInSecInput.value = String(timeline.videoFadeInSec ?? 0);
  videoFadeOutSecInput.value = String(timeline.videoFadeOutSec ?? 0);
  audioFadeInSecInput.value = String(timeline.audioFadeInSec ?? 0);
  audioFadeOutSecInput.value = String(timeline.audioFadeOutSec ?? 0);
  volumeInput.value = String(timeline.volume ?? 1);
  volumeValue.textContent = Number(volumeInput.value).toFixed(2);
}

function attachSourceVideo(project) {
  if (project?.sourceVideo?.url) {
    videoPreview.src = project.sourceVideo.url;
    videoPreview.load();
  }
}

async function ensureProject() {
  if (state.project) {
    return state.project;
  }

  const created = await api("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: projectNameInput.value || "Untitled Project" }),
  });

  state.project = created.project;
  renderProjectHeader();
  applyTimelineToForm(state.project.timeline);
  return state.project;
}

async function saveTimeline() {
  const project = await ensureProject();
  const timeline = collectTimeline();

  const payload = await api(`/api/projects/${project.id}/timeline`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timeline }),
  });

  state.project = payload.project;
  renderProjectHeader();
  setStatus("Timeline saved.");
}

function stopPolling() {
  if (state.pollingTimer) {
    clearInterval(state.pollingTimer);
    state.pollingTimer = null;
  }
}

function showRenderResult(job) {
  clearNode(renderOutput);
  if (!job.result?.outputUrl) {
    return;
  }

  const link = document.createElement("a");
  link.href = job.result.outputUrl;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = `Download output: ${job.result.outputName || "render.mp4"}`;

  const player = document.createElement("video");
  player.controls = true;
  player.src = job.result.outputUrl;

  renderOutput.append(link, player);
}

function startJobPolling(jobId) {
  stopPolling();
  state.pollingTimer = setInterval(async () => {
    try {
      const payload = await api(`/api/jobs/${jobId}`);
      const { job } = payload;

      if (job.status === "queued" || job.status === "running") {
        setStatus(`Render job ${job.id} is ${job.status}...`);
        return;
      }

      stopPolling();
      if (job.status === "completed") {
        setStatus(`Render completed. Duration: ${job.result?.outputDurationSec ?? "?"} sec`);
        showRenderResult(job);
      } else {
        setStatus(`Render failed: ${job.error || "Unknown error"}`, true);
      }
    } catch (error) {
      stopPolling();
      setStatus(error instanceof Error ? error.message : String(error), true);
    }
  }, 1500);
}

createProjectBtn.addEventListener("click", async () => {
  try {
    const payload = await api("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: projectNameInput.value || "Untitled Project" }),
    });
    state.project = payload.project;
    renderProjectHeader();
    applyTimelineToForm(state.project.timeline);
    setStatus("Project created.");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
});

uploadForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const project = await ensureProject();
    const file = videoFileInput.files?.[0];
    if (!file) {
      throw new Error("Select a video file first.");
    }

    const formData = new FormData();
    formData.append("video", file);

    const payload = await api(`/api/projects/${project.id}/upload`, {
      method: "POST",
      body: formData,
    });

    state.project = payload.project;
    renderProjectHeader();
    attachSourceVideo(state.project);
    setStatus(`Uploaded: ${file.name}`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
});

addSegmentBtn.addEventListener("click", () => {
  addSegmentRow({ start: 0, end: 5 });
});

addSubtitleBtn.addEventListener("click", () => {
  addSubtitleRow({ start: 0, end: 2, text: "Subtitle" });
});

volumeInput.addEventListener("input", () => {
  volumeValue.textContent = Number(volumeInput.value).toFixed(2);
});

saveTimelineBtn.addEventListener("click", async () => {
  try {
    await saveTimeline();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
});

renderBtn.addEventListener("click", async () => {
  try {
    await saveTimeline();
    const project = await ensureProject();

    const payload = await api(`/api/projects/${project.id}/render`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    setStatus(`Render queued: ${payload.job.id}`);
    startJobPolling(payload.job.id);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
});

applyTimelineToForm({});

