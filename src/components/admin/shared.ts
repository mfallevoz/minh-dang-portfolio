// Helpers shared by the Videos and Photos tabs of the admin.

export type Mode = "local" | "blob";

export function fmtBytes(n: number | undefined): string {
  if (!n && n !== 0) return "—";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

export function slugify(name: string, fallback = "video"): string {
  const dot = name.lastIndexOf(".");
  const base = dot >= 0 ? name.slice(0, dot) : name;
  return (
    base
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || fallback
  );
}

/**
 * `projectId` marks this file as the master of that project: the server-side
 * callback uses it to know which entry to re-encode and replace. Posters,
 * mobile variants and photos are uploaded without one, and pass straight
 * through.
 *
 * `folder` files photos apart from videos — under `photos/` in Blob, and in
 * `public/photos` locally.
 */
export async function uploadFile(
  blob: Blob,
  filename: string,
  mode: Mode,
  projectId?: string,
  folder?: "photos"
): Promise<string> {
  if (mode === "blob") {
    const { upload } = await import("@vercel/blob/client");
    const res = await upload(folder ? `${folder}/${filename}` : filename, blob, {
      access: "public",
      handleUploadUrl: "/api/admin/upload",
      contentType: blob.type,
      clientPayload: projectId,
    });
    return res.url;
  }
  const fd = new FormData();
  fd.append("file", blob, filename);
  fd.append("name", filename);
  if (folder) fd.append("folder", folder);
  const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
  if (!res.ok) throw new Error("Upload failed");
  return (await res.json()).url as string;
}
