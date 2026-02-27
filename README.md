# Basic Web Video Editor (MVP)

This project provides a minimal web-based video editor service with:

- cut editing (trim + concatenate segments)
- subtitles
- video/audio fade in and fade out
- volume control
- MP4 render output

## Stack

- Node.js + Express
- FFmpeg/FFprobe for rendering
- Vanilla HTML/CSS/JS frontend
- file-based storage (`data/`)

## Prerequisites

1. Node.js 20+
2. FFmpeg and FFprobe installed and available in `PATH`

Quick check:

```bash
ffmpeg -version
ffprobe -version
```

## Run

```bash
npm install
npm run dev
```

Open:

```text
http://localhost:3000
```

## API summary

- `POST /api/projects` create project
- `GET /api/projects/:projectId` fetch project
- `POST /api/projects/:projectId/upload` upload source video (`multipart/form-data`, field name: `video`)
- `PUT /api/projects/:projectId/timeline` save timeline config
- `POST /api/projects/:projectId/render` enqueue render job
- `GET /api/jobs/:jobId` check render status

Rendered files are served from:

- `/renders/<file-name>.mp4`

Uploaded files are served from:

- `/uploads/<file-name>`

## Timeline payload example

```json
{
  "timeline": {
    "segments": [
      { "start": 0, "end": 4.2 },
      { "start": 8.5, "end": 12.3 }
    ],
    "subtitles": [
      { "start": 0.5, "end": 2.0, "text": "Hello!" },
      { "start": 9.2, "end": 11.8, "text": "Second cut subtitle" }
    ],
    "videoFadeInSec": 0.5,
    "videoFadeOutSec": 1.0,
    "audioFadeInSec": 0.3,
    "audioFadeOutSec": 0.8,
    "volume": 1.2
  }
}
```

## Notes

- Current MVP assumes one source video per project.
- Segment order controls output order.
- If source audio is missing, silent audio is generated automatically.
- Storage is file-based; migrate to DB/object storage + worker queue for production.

