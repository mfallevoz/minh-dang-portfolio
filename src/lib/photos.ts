import "server-only";
import { readPhotos, writePhotos } from "./storage";
import type { Photo } from "@/data/photos";

// Same rule as the video list: a storage failure must never 500 the public
// site — an empty gallery simply hides its tab.
export async function getPhotos(): Promise<Photo[]> {
  try {
    return (await readPhotos()) ?? [];
  } catch {
    return [];
  }
}

export async function savePhotos(list: Photo[]): Promise<void> {
  await writePhotos(list);
}
