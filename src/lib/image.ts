// ─────────────────────────────────────────────────────────────────────────
//  PHOTO PREPARATION (browser-side)
//
//  Camera files run 20–50 MB; a visitor needs a fraction of that. Each photo
//  is decoded and re-encoded here, before upload, into two sizes:
//    • full  — long edge ≤ FULL_EDGE, for the full-screen view
//    • thumb — long edge ≤ THUMB_EDGE, for the grid
//  Unlike video, canvas resizing is fast and reliable in every browser, so the
//  admin can do it rather than just audit the file.
//
//  Side effect worth having: re-encoding drops EXIF metadata, GPS included.
// ─────────────────────────────────────────────────────────────────────────
import { FULL_EDGE, THUMB_EDGE } from "@/data/photos";

const FULL_QUALITY = 0.86;
const THUMB_QUALITY = 0.8;

export type PreparedPhoto = {
  full: Blob;
  thumb: Blob;
  width: number; // of `full`
  height: number;
  ext: "webp" | "jpg";
};

/** Decode through <img>: applies EXIF orientation everywhere, unlike some
 *  createImageBitmap implementations. */
function decode(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Downscale to fit `maxEdge`. Halves in steps first: a single jump from 6000px
 * to 1000px skips most source pixels and shimmers on fine detail (fabric,
 * hair, foliage) — exactly what a photographer will notice.
 */
function resize(
  source: CanvasImageSource,
  sw: number,
  sh: number,
  maxEdge: number
): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(sw, sh));
  const tw = Math.max(1, Math.round(sw * scale));
  const th = Math.max(1, Math.round(sh * scale));

  let cur: CanvasImageSource = source;
  let cw = sw;
  let ch = sh;
  const temps: HTMLCanvasElement[] = [];
  while (cw / 2 >= tw * 1.5) {
    const nw = Math.round(cw / 2);
    const nh = Math.round(ch / 2);
    const step = canvas(nw, nh);
    const ctx = step.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cur, 0, 0, nw, nh);
    temps.push(step);
    cur = step;
    cw = nw;
    ch = nh;
  }

  const out = canvas(tw, th);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#000"; // transparent PNGs land on the site's black
  ctx.fillRect(0, 0, tw, th);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cur, 0, 0, tw, th);

  temps.forEach((t) => (t.width = t.height = 0)); // free the memory now
  return out;
}

function toBlob(c: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, q));
}

/** WebP where the browser can encode it (~30% lighter), JPEG otherwise. */
async function encode(
  c: HTMLCanvasElement,
  q: number,
  prefer: "webp" | "jpg"
): Promise<{ blob: Blob; ext: "webp" | "jpg" }> {
  if (prefer === "webp") {
    const webp = await toBlob(c, "image/webp", q);
    // Browsers without a WebP encoder silently hand back a PNG instead.
    if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp" };
  }
  const jpg = await toBlob(c, "image/jpeg", q);
  if (!jpg) throw new Error("encode failed");
  return { blob: jpg, ext: "jpg" };
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const img = await decode(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) throw new Error("unreadable");

  const fullCanvas = resize(img, w, h, FULL_EDGE);
  const full = await encode(fullCanvas, FULL_QUALITY, "webp");

  // From the full canvas, not the original: one less huge decode, same result.
  const thumbCanvas = resize(fullCanvas, fullCanvas.width, fullCanvas.height, THUMB_EDGE);
  const thumb = await encode(thumbCanvas, THUMB_QUALITY, full.ext);

  const out = {
    full: full.blob,
    thumb: thumb.blob,
    width: fullCanvas.width,
    height: fullCanvas.height,
    ext: full.ext,
  };
  fullCanvas.width = fullCanvas.height = 0;
  thumbCanvas.width = thumbCanvas.height = 0;
  return out;
}
