import test from "node:test";
import assert from "node:assert/strict";
import {
  ClipRecorder,
  RECORDER_MIME_CANDIDATES,
  mimeToExtension,
  pickRecorderMime,
} from "../../src/export/recorder.js";

test("pickRecorderMime prefers MP4 then falls back to WebM", () => {
  const mp4Only = pickRecorderMime((m) => m.startsWith("video/mp4;codecs=avc1.42"));
  assert.equal(mp4Only, "video/mp4;codecs=avc1.42E01E");
  const webmOnly = pickRecorderMime((m) => m === "video/webm;codecs=vp9");
  assert.equal(webmOnly, "video/webm;codecs=vp9");
  assert.equal(pickRecorderMime(() => false), null);
  assert.equal(pickRecorderMime(() => { throw new Error("bad"); }), null);
  assert.equal(RECORDER_MIME_CANDIDATES[RECORDER_MIME_CANDIDATES.length - 1], "video/webm");
  assert.equal(mimeToExtension("video/mp4;codecs=avc1"), "mp4");
  assert.equal(mimeToExtension("video/webm;codecs=vp9"), "webm");
  assert.equal(mimeToExtension(""), "webm");
});

test("ClipRecorder records canvas chunks, reports progress and resolves metadata", async () => {
  const real = { MediaRecorder: globalThis.MediaRecorder, HTMLCanvasElement: globalThis.HTMLCanvasElement };
  let stopped = 0;
  let lastRecorder = null;
  class FakeMediaRecorder {
    static isTypeSupported(mime) {
      return mime.startsWith("video/mp4");
    }
    constructor(stream, opts) {
      this.stream = stream;
      this.mimeType = opts.mimeType;
      this.videoBitsPerSecond = opts.videoBitsPerSecond;
      this.state = "inactive";
      lastRecorder = this;
    }
    start() {
      this.state = "recording";
      setTimeout(() => {
        if (this.state !== "recording") return;
        this.ondataavailable?.({ data: new Blob(["chunk-a"], { type: this.mimeType }) });
      }, 30);
    }
    stop() {
      if (this.state === "inactive") return;
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["chunk-b"], { type: this.mimeType }) });
      this.onstop?.();
    }
  }
  globalThis.MediaRecorder = FakeMediaRecorder;
  globalThis.HTMLCanvasElement = class {
    captureStream() {
      return { getTracks: () => [{ stop: () => stopped++ }] };
    }
  };

  try {
    assert.equal(ClipRecorder.isSupported(), true);
    const canvas = { captureStream: (fps) => ({ fps, getTracks: () => [{ stop: () => stopped++ }], streamFps: fps }) };
    const progress = [];
    const rec = new ClipRecorder(canvas, { duration: 0.2, fps: 30, onProgress: (f) => progress.push(f) });
    const started = await rec.start();
    assert.equal(started.extension, "mp4");
    assert.equal(started.fps, 30);
    assert.equal(rec.active, true);
    await assert.rejects(rec.start(), /already in progress/);
    const result = await rec.done;
    assert.equal(result.extension, "mp4");
    assert.equal(result.mimeType, "video/mp4;codecs=avc1.42E01E");
    assert.equal(result.bytes, 14);
    assert.equal(result.requestedDurationMs, 200);
    assert.equal(rec.active, false);
    assert.ok(progress.length >= 1);
    assert.ok(stopped >= 1);
    assert.equal(lastRecorder.state, "inactive");

    // WebM-only browser falls back cleanly and reports the right extension.
    FakeMediaRecorder.isTypeSupported = (mime) => mime === "video/webm;codecs=vp9";
    const rec2 = new ClipRecorder(canvas, { duration: 0.12 });
    const started2 = await rec2.start();
    assert.equal(started2.extension, "webm");
    const result2 = await rec2.done;
    assert.equal(result2.extension, "webm");
    assert.equal(result2.mimeType, "video/webm;codecs=vp9");

    // No supported format → rejects without leaving an active recorder.
    FakeMediaRecorder.isTypeSupported = () => false;
    const rec3 = new ClipRecorder(canvas, { duration: 0.12 });
    await assert.rejects(rec3.start(), /No supported video recording format/);
    assert.equal(rec3.active, false);
  } finally {
    if (real.MediaRecorder === undefined) delete globalThis.MediaRecorder;
    else globalThis.MediaRecorder = real.MediaRecorder;
    if (real.HTMLCanvasElement === undefined) delete globalThis.HTMLCanvasElement;
    else globalThis.HTMLCanvasElement = real.HTMLCanvasElement;
  }
});

test("ClipRecorder.isSupported is false without MediaRecorder", () => {
  const real = { MediaRecorder: globalThis.MediaRecorder, HTMLCanvasElement: globalThis.HTMLCanvasElement };
  delete globalThis.MediaRecorder;
  try {
    assert.equal(ClipRecorder.isSupported(), false);
  } finally {
    if (real.MediaRecorder !== undefined) globalThis.MediaRecorder = real.MediaRecorder;
  }
});
