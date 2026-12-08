import "server-only";
import { promises as fs } from "fs";
import path from "path";
import type { StoredProject } from "@/data/projects";
import type { Photo } from "@/data/photos";

// Two storage backends, picked automatically:
//  • Vercel Blob   → when BLOB_READ_WRITE_TOKEN is set (production on Vercel)
//  • Local files   → otherwise (dev: writes to public/videos, public/photos
//                    and data/*.json)
const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
export const storageMode: "blob" | "local" = useBlob ? "blob" : "local";

const PROJECTS_KEY = "config/projects.json";
const PHOTOS_KEY = "config/photos.json";

// Where uploads land locally. Blob uploads carry the folder in their pathname.
export type UploadFolder = "videos" | "photos";

// ───────────────────────── Local backend ─────────────────────────
const dataDir = path.join(process.cwd(), "data");
const publicDir = path.join(process.cwd(), "public");
const localFile = (key: string) => path.join(dataDir, path.basename(key));

async function localRead<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(localFile(key), "utf8")) as T;
  } catch {
    return null;
  }
}
async function localWrite(key: string, data: unknown): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(localFile(key), JSON.stringify(data, null, 2), "utf8");
}
async function localSaveUpload(
  bytes: Buffer,
  filename: string,
  folder: UploadFolder
): Promise<string> {
  const dir = path.join(publicDir, folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, path.basename(filename)), bytes);
  return `/${folder}/${path.basename(filename)}`;
}
async function localDeleteUpload(url: string): Promise<void> {
  // Only ever inside the upload folders — never a path that climbs out.
  const target = path.resolve(publicDir, "." + url);
  const allowed = ["videos", "photos"].some((f) =>
    target.startsWith(path.join(publicDir, f) + path.sep)
  );
  if (!allowed) return;
  try {
    await fs.unlink(target);
  } catch {
    /* already gone */
  }
}

// ───────────────────────── Vercel Blob backend ─────────────────────────
async function blobRead<T>(key: string): Promise<T | null> {
  const { list } = await import("@vercel/blob");
  const { blobs } = await list({ prefix: key, limit: 1 });
  if (!blobs.length) return null;
  const res = await fetch(blobs[0].url, { cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()) as T;
}
async function blobWrite(key: string, data: unknown): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(key, JSON.stringify(data, null, 2), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}
async function blobDeleteUpload(url: string): Promise<void> {
  const { del } = await import("@vercel/blob");
  try {
    await del(url);
  } catch {
    /* already gone */
  }
}

// ───────────────────────── Public API ─────────────────────────
export async function readProjects(): Promise<StoredProject[] | null> {
  return useBlob
    ? blobRead<StoredProject[]>(PROJECTS_KEY)
    : localRead<StoredProject[]>(PROJECTS_KEY);
}
export async function writeProjects(list: StoredProject[]): Promise<void> {
  return useBlob ? blobWrite(PROJECTS_KEY, list) : localWrite(PROJECTS_KEY, list);
}
export async function readPhotos(): Promise<Photo[] | null> {
  return useBlob ? blobRead<Photo[]>(PHOTOS_KEY) : localRead<Photo[]>(PHOTOS_KEY);
}
export async function writePhotos(list: Photo[]): Promise<void> {
  return useBlob ? blobWrite(PHOTOS_KEY, list) : localWrite(PHOTOS_KEY, list);
}
// Used by the local backend's upload route. Blob uploads happen client-side.
export async function saveUpload(
  bytes: Buffer,
  filename: string,
  folder: UploadFolder = "videos"
): Promise<string> {
  return localSaveUpload(bytes, filename, folder);
}
export async function deleteUpload(url: string): Promise<void> {
  return useBlob ? blobDeleteUpload(url) : localDeleteUpload(url);
}
