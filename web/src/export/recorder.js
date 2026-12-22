// Optional clip export: records the live canvas with MediaRecorder.
// Prefers MP4 when the browser can record it, otherwise falls back to WebM.

export const RECORDER_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

export function pickRecorderMime(isSupported, candidates = RECORDER_MIME_CANDIDATES) {
  for (const mime of candidates) {
    try {
      if (isSupported(mime)) return mime;
    } catch {
      // ignore malformed candidate on this browser
    }
  }
  return null;
}

export function mimeToExtension(mimeType) {
  return String(mimeType || "").toLowerCase().startsWith("video/mp4") ? "mp4" : "webm";
}

export class ClipRecorder {
  static isSupported() {
    return (
      typeof MediaRecorder !== "undefined" &&
      typeof HTMLCanvasElement !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function"
    );
  }

  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.duration = options.duration ?? 8;
    this.fps = options.fps ?? 30;
    this.bitrate = options.bitrate ?? 8_000_000;
    this.onProgress = options.onProgress ?? (() => {});
    this.recorder = null;
    this.stream = null;
    this.timer = null;
    this.mimeType = null;
    this.done = null;
  }

  get active() {
    return Boolean(this.recorder);
  }

  start() {
    if (!ClipRecorder.isSupported()) {
      return Promise.reject(new Error("Video recording is not supported in this browser."));
    }
    if (this.recorder) return Promise.reject(new Error("A recording is already in progress."));
    const mimeType = pickRecorderMime((m) => MediaRecorder.isTypeSupported(m));
    if (!mimeType) return Promise.reject(new Error("No supported video recording format found."));

    const stream = this.canvas.captureStream(this.fps);
    const chunks = [];
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: this.bitrate });
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      return Promise.reject(err);
    }
    this.mimeType = mimeType;
    this.stream = stream;
    this.recorder = recorder;

    this.done = new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = (event) => {
        this._cleanup();
        reject(event?.error || new Error("Recording failed."));
      };
      recorder.onstop = () => {
        this._cleanup();
        const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
        resolve({
          blob,
          mimeType,
          extension: mimeToExtension(mimeType),
          bytes: blob.size,
          requestedDurationMs: this.duration * 1000,
        });
      };
    });

    recorder.start(250);
    const startedAt = performance.now();
    this.timer = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const fraction = Math.min(1, elapsed / (this.duration * 1000));
      this.onProgress(fraction, elapsed);
      if (elapsed >= this.duration * 1000) this.stop();
    }, 100);

    const extension = mimeToExtension(mimeType);
    return Promise.resolve({ mimeType, extension, duration: this.duration, fps: this.fps });
  }

  stop() {
    if (!this.recorder) return;
    try {
      if (this.recorder.state !== "inactive") this.recorder.stop();
    } catch {
      // ignore: onstop/onerror still settles the promise
    }
  }

  _cleanup() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
  }
}
