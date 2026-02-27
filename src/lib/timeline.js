const DEFAULT_TIMELINE = {
  segments: [],
  subtitles: [],
  videoFadeInSec: 0,
  videoFadeOutSec: 0,
  audioFadeInSec: 0,
  audioFadeOutSec: 0,
  volume: 1,
};

function toFiniteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeTimeline(rawTimeline) {
  const timeline = rawTimeline && typeof rawTimeline === "object" ? rawTimeline : {};

  const segments = Array.isArray(timeline.segments)
    ? timeline.segments
        .map((segment) => ({
          start: Math.max(0, toFiniteNumber(segment?.start, 0)),
          end: Math.max(0, toFiniteNumber(segment?.end, 0)),
        }))
        .filter((segment) => segment.end > segment.start)
    : [];

  const subtitles = Array.isArray(timeline.subtitles)
    ? timeline.subtitles
        .map((subtitle) => ({
          start: Math.max(0, toFiniteNumber(subtitle?.start, 0)),
          end: Math.max(0, toFiniteNumber(subtitle?.end, 0)),
          text: String(subtitle?.text ?? "").trim(),
        }))
        .filter((subtitle) => subtitle.end > subtitle.start && subtitle.text.length > 0)
    : [];

  return {
    segments,
    subtitles,
    videoFadeInSec: Math.max(0, toFiniteNumber(timeline.videoFadeInSec, DEFAULT_TIMELINE.videoFadeInSec)),
    videoFadeOutSec: Math.max(0, toFiniteNumber(timeline.videoFadeOutSec, DEFAULT_TIMELINE.videoFadeOutSec)),
    audioFadeInSec: Math.max(0, toFiniteNumber(timeline.audioFadeInSec, DEFAULT_TIMELINE.audioFadeInSec)),
    audioFadeOutSec: Math.max(0, toFiniteNumber(timeline.audioFadeOutSec, DEFAULT_TIMELINE.audioFadeOutSec)),
    volume: clamp(toFiniteNumber(timeline.volume, DEFAULT_TIMELINE.volume), 0, 3),
  };
}

export function resolveSegments(segments, sourceDurationSec) {
  const safeDuration = Math.max(0, toFiniteNumber(sourceDurationSec, 0));
  const normalized = Array.isArray(segments) ? segments : [];

  if (normalized.length === 0 && safeDuration > 0) {
    return [{ start: 0, end: safeDuration }];
  }

  return normalized
    .map((segment) => ({
      start: clamp(toFiniteNumber(segment.start, 0), 0, safeDuration),
      end: clamp(toFiniteNumber(segment.end, 0), 0, safeDuration),
    }))
    .filter((segment) => segment.end > segment.start + 0.01);
}

