/** Gets a customer's video ready in the browser: makes it small enough for mobile data and takes a cover picture. */

const MAX_SECONDS = 60;
const SMALL_ENOUGH = 12 * 1024 * 1024;
const STORAGE_LIMIT = 50 * 1024 * 1024;

const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];
const EXTENSIONS: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };

export interface ReadyVideo {
  blob: Blob;
  ext: string;
  poster: Blob;
}

const event = (target: EventTarget, name: string, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    target.addEventListener(name, () => { clearTimeout(timer); resolve(); }, { once: true });
    target.addEventListener("error", () => { clearTimeout(timer); reject(new Error("unreadable")); }, { once: true });
  });

/** Throws "long" for videos over a minute, and other errors when the video can't be used. */
export async function prepareVideo(file: File, onProgress: (percent: number) => void): Promise<ReadyVideo> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.playsInline = true;
  video.muted = true;
  video.preload = "auto";
  try {
    const ready = event(video, "loadeddata", 20_000);
    video.src = url;
    // iPhones only read the first picture once the video has been started.
    video.play().then(() => video.pause(), () => {});
    await ready;
    video.pause();
    if (!Number.isFinite(video.duration)) {
      // Some recorders don't write down the length. Jumping to the end makes the browser find it.
      const known = event(video, "durationchange", 10_000).catch(() => {});
      video.currentTime = 1e7;
      await known;
    }
    if (!video.videoWidth) throw new Error("unreadable");
    if (Number.isFinite(video.duration) && video.duration > MAX_SECONDS + 1) throw new Error("long");

    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((video.videoWidth * scale) / 2) * 2;
    canvas.height = Math.round((video.videoHeight * scale) / 2) * 2;
    const ctx = canvas.getContext("2d")!;
    const draw = () => ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const seeked = event(video, "seeked", 10_000);
    video.currentTime = Math.min(0.3, (video.duration || 1) / 2);
    await seeked;
    draw();
    const poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!poster) throw new Error("unreadable");

    const original = { blob: file, ext: EXTENSIONS[file.type.split(";")[0]], poster };
    if (file.size <= SMALL_ENOUGH && original.ext) return original;
    try {
      const small = await shrink(video, canvas, draw, onProgress);
      if (small.blob.size > 10_000 && small.blob.size <= STORAGE_LIMIT) return { ...small, poster };
    } catch {
      // This browser can't make videos smaller; the original may still fit.
    }
    if (file.size <= STORAGE_LIMIT && original.ext) return original;
    throw new Error("big");
  } finally {
    video.pause();
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

/** Plays the video once, silently, and records it at a smaller size. Takes as long as the video. */
async function shrink(video: HTMLVideoElement, canvas: HTMLCanvasElement, draw: () => void, onProgress: (percent: number) => void) {
  const type = typeof MediaRecorder === "undefined" ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("unsupported");
  const stream = canvas.captureStream(30);
  const audio = new AudioContext();
  try {
    await Promise.race([audio.resume(), new Promise((_, reject) => setTimeout(() => reject(new Error("no sound")), 2000))]);
    // The sound goes into the recording only, not to the speaker.
    const sound = audio.createMediaStreamDestination();
    audio.createMediaElementSource(video).connect(sound);
    sound.stream.getAudioTracks().forEach((track) => stream.addTrack(track));

    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 96_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) parts.push(e.data); };
    const stopped = event(recorder, "stop", 150_000);
    stopped.catch(() => {});

    const back = event(video, "seeked", 10_000);
    video.currentTime = 0;
    await back;
    video.muted = false;
    const ended = event(video, "ended", 120_000);
    ended.catch(() => {});
    recorder.start(1000);
    const timer = setInterval(() => {
      draw();
      onProgress(Math.min(99, Math.round((video.currentTime / (video.duration || MAX_SECONDS)) * 100)));
    }, 33);
    try {
      await video.play();
      await ended;
    } finally {
      clearInterval(timer);
      if (recorder.state !== "inactive") recorder.stop();
    }
    await stopped;
    const mime = type.split(";")[0];
    return { blob: new Blob(parts, { type: mime }), ext: EXTENSIONS[mime] };
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    void audio.close();
  }
}
