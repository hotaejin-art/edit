import { spawn } from "node:child_process";
import { join } from "node:path";
import { OUTPUTS_DIR } from "../config.js";
import { loadProject, saveProject } from "../lib/fs-store.js";
import { normalizeTimeline, resolveSegments } from "../lib/timeline.js";

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    let stderr = "";
    let stdout = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(error);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(
        new Error(
          `Command failed (${command}, code ${code}). ${stderr.trim() || stdout.trim() || "No output"}`,
        ),
      );
    });
  });
}

function formatSec(value) {
  return Math.max(0, Number(value)).toFixed(3);
}

function escapeDrawtextText(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/:/g, "\\:")
    .replace(/,/g, "\\,")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/%/g, "\\%")
    .replace(/\n/g, "\\n");
}

async function getMediaDurationSec(inputPath) {
  const { stdout } = await runCommand("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    inputPath,
  ]);

  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Unable to detect media duration.");
  }

  return duration;
}

async function hasAudioStream(inputPath) {
  const { stdout } = await runCommand("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=index",
    "-of",
    "csv=p=0",
    inputPath,
  ]);

  return stdout.trim().length > 0;
}

function buildSubtitleFilters(subtitles, totalDurationSec) {
  return subtitles
    .map((subtitle) => ({
      start: Math.max(0, Number(subtitle.start)),
      end: Math.min(totalDurationSec, Math.max(0, Number(subtitle.end))),
      text: subtitle.text,
    }))
    .filter((subtitle) => subtitle.end > subtitle.start + 0.01 && subtitle.text)
    .map((subtitle) => {
      const safeText = escapeDrawtextText(subtitle.text);
      return (
        "drawtext=" +
        `text='${safeText}':` +
        "fontcolor=white:fontsize=36:borderw=2:bordercolor=black:" +
        "x=(w-text_w)/2:y=h-(text_h*2):" +
        `enable='between(t,${formatSec(subtitle.start)},${formatSec(subtitle.end)})'`
      );
    });
}

export async function renderProject(projectId, jobId) {
  const project = await loadProject(projectId);
  if (!project) {
    throw new Error("Project not found.");
  }
  if (!project.sourceVideo?.filePath) {
    throw new Error("No source video uploaded.");
  }

  const sourceVideoPath = project.sourceVideo.filePath;
  const timeline = normalizeTimeline(project.timeline);
  const sourceDurationSec = await getMediaDurationSec(sourceVideoPath);
  const segments = resolveSegments(timeline.segments, sourceDurationSec);

  if (segments.length === 0) {
    throw new Error("No valid segments to render.");
  }

  const totalDurationSec = segments.reduce((sum, segment) => sum + (segment.end - segment.start), 0);
  const outputName = `${projectId}-${jobId}.mp4`;
  const outputPath = join(OUTPUTS_DIR, outputName);

  const filterParts = [];
  const additionalInputArgs = [];
  const audioExists = await hasAudioStream(sourceVideoPath);

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    filterParts.push(
      `[0:v]trim=start=${formatSec(segment.start)}:end=${formatSec(segment.end)},setpts=PTS-STARTPTS[v${index}]`,
    );
  }

  let audioSourceLabel = "";
  if (audioExists) {
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      filterParts.push(
        `[0:a]atrim=start=${formatSec(segment.start)}:end=${formatSec(segment.end)},asetpts=PTS-STARTPTS[a${index}]`,
      );
    }

    const concatInputs = segments.map((_, index) => `[v${index}][a${index}]`).join("");
    filterParts.push(`${concatInputs}concat=n=${segments.length}:v=1:a=1[vcat][acat]`);
    audioSourceLabel = "[acat]";
  } else {
    const concatInputs = segments.map((_, index) => `[v${index}]`).join("");
    filterParts.push(`${concatInputs}concat=n=${segments.length}:v=1:a=0[vcat]`);
    additionalInputArgs.push(
      "-f",
      "lavfi",
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=44100",
    );
    filterParts.push(
      `[1:a]atrim=start=0:end=${formatSec(totalDurationSec)},asetpts=PTS-STARTPTS[asilent]`,
    );
    audioSourceLabel = "[asilent]";
  }

  const videoChain = [];
  if (timeline.videoFadeInSec > 0) {
    videoChain.push(`fade=t=in:st=0:d=${formatSec(timeline.videoFadeInSec)}`);
  }
  if (timeline.videoFadeOutSec > 0 && totalDurationSec > 0.01) {
    const fadeDuration = Math.min(totalDurationSec, timeline.videoFadeOutSec);
    const fadeStart = Math.max(0, totalDurationSec - fadeDuration);
    videoChain.push(`fade=t=out:st=${formatSec(fadeStart)}:d=${formatSec(fadeDuration)}`);
  }
  videoChain.push(...buildSubtitleFilters(timeline.subtitles, totalDurationSec));

  let videoOutputLabel = "[vcat]";
  if (videoChain.length > 0) {
    filterParts.push(`[vcat]${videoChain.join(",")}[vout]`);
    videoOutputLabel = "[vout]";
  }

  const audioChain = [];
  if (Math.abs(timeline.volume - 1) > 0.0001) {
    audioChain.push(`volume=${Number(timeline.volume).toFixed(3)}`);
  }
  if (timeline.audioFadeInSec > 0) {
    audioChain.push(`afade=t=in:st=0:d=${formatSec(timeline.audioFadeInSec)}`);
  }
  if (timeline.audioFadeOutSec > 0 && totalDurationSec > 0.01) {
    const fadeDuration = Math.min(totalDurationSec, timeline.audioFadeOutSec);
    const fadeStart = Math.max(0, totalDurationSec - fadeDuration);
    audioChain.push(`afade=t=out:st=${formatSec(fadeStart)}:d=${formatSec(fadeDuration)}`);
  }

  let audioOutputLabel = audioSourceLabel;
  if (audioChain.length > 0) {
    filterParts.push(`${audioSourceLabel}${audioChain.join(",")}[aout]`);
    audioOutputLabel = "[aout]";
  }

  const args = [
    "-y",
    "-i",
    sourceVideoPath,
    ...additionalInputArgs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    videoOutputLabel,
    "-map",
    audioOutputLabel,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "22",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    outputPath,
  ];

  await runCommand("ffmpeg", args);

  project.latestOutput = {
    outputName,
    outputUrl: `/renders/${outputName}`,
    renderedAt: new Date().toISOString(),
    sourceDurationSec,
    outputDurationSec: Number(totalDurationSec.toFixed(3)),
    jobId,
  };
  project.updatedAt = new Date().toISOString();
  await saveProject(project);

  return {
    outputName,
    outputUrl: `/renders/${outputName}`,
    outputDurationSec: Number(totalDurationSec.toFixed(3)),
  };
}

