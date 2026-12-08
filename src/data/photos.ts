// ─────────────────────────────────────────────────────────────────────────
//  GALLERY DATA — TYPES
//
//  Photos live in their own list (`photos.json`), next to the video list but
//  separate from it: they have no encode pipeline, and keeping them apart
//  means the server-side video re-encode — which rewrites projects.json —
//  can never race a photo edit.
//
//  Every image is resized in the browser before upload (see lib/image.ts):
//  `src` is the full view (long edge ≤ FULL_EDGE), `thumb` the grid version
//  (long edge ≤ THUMB_EDGE). Text fields are optional, as for videos: empty
//  means not shown.
// ─────────────────────────────────────────────────────────────────────────

export const FULL_EDGE = 2560;
export const THUMB_EDGE = 1024;

/**
 * How much room a photo takes in the mosaic. All photos share one row height:
 * a horizontal one is two columns wide, a vertical one a single column — so
 * horizontals lead. `big` doubles either one, in width and height.
 */
export type PhotoOrientation = "landscape" | "portrait";

export type Photo = {
  id: string;
  src: string; // full-size image (lightbox)
  thumb?: string; // grid-size image
  // Dimensions of `src`. Known before the image loads, so the grid lays
  // itself out once instead of jumping as each photo arrives.
  width?: number;
  height?: number;
  bytes?: number;
  bytesThumb?: number;

  // Highlighted: twice the size in the mosaic.
  big?: boolean;

  title?: string;
  category?: string;
  client?: string;
  year?: number;
};

/** Width / height, with a sane default for entries missing dimensions. */
export function photoRatio(p: Photo): number {
  return p.width && p.height ? p.width / p.height : 3 / 2;
}

/**
 * Which cell shape a photo gets, from its proportions. Squares go vertical:
 * cropping a square to the vertical cell loses less of it than cropping it to
 * the horizontal one.
 */
export function photoOrientation(p: Photo): PhotoOrientation {
  return photoRatio(p) >= 1.15 ? "landscape" : "portrait";
}

/** Mosaic classes for a photo — shared by the site and the admin. */
export function mosaicClass(p: Photo): string {
  return `mosaic-item is-${photoOrientation(p)}${p.big ? " is-big" : ""}`;
}

/** Real pixel width of the thumb, for `srcset`. */
export function thumbWidth(p: Photo): number | undefined {
  if (!p.width || !p.height) return undefined;
  const scale = Math.min(1, THUMB_EDGE / Math.max(p.width, p.height));
  return Math.round(p.width * scale);
}
