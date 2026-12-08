"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { mosaicClass, type Photo } from "@/data/photos";
import { preparePhoto } from "@/lib/image";
import { fmtBytes, slugify, uploadFile, type Mode } from "./shared";

type Phase = "queued" | "preparing" | "uploading" | "done" | "error";

type Job = {
  id: string;
  name: string;
  size: number;
  phase: Phase;
  note?: string;
};

/**
 * The "Photos" tab of the admin: drop images, they are resized in the browser,
 * uploaded, and appear in the site's Gallery in the order shown here.
 *
 * Its Save button and weight counter live in the admin header, next to the
 * Videos ones — rendered there through `actionsSlot` while the tab is open.
 */
export default function PhotosPanel({
  initial,
  mode,
  active,
  actionsSlot,
  onCountChange,
}: {
  initial: Photo[];
  mode: Mode;
  active: boolean;
  actionsSlot: HTMLElement | null;
  onCountChange?: (n: number) => void;
}) {
  const [list, setList] = useState<Photo[]>(initial);
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
    onCountChange?.(list.length);
  }, [list, onCountChange]);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  // Where the dragged photo would land: next to `id`, on `side`.
  const [dropAt, setDropAt] = useState<{ id: string; side: "before" | "after" } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Two ways to look at the same list: the mosaic (arrange — it is the
  // Gallery, laid out exactly as on the site) and the details (captions).
  const [view, setView] = useState<"mosaic" | "details">("mosaic");
  const [preview, setPreview] = useState<"desktop" | "mobile">("desktop");
  const [focusId, setFocusId] = useState<string | null>(null);

  /** From the mosaic: jump to that photo's fields. */
  const editDetails = (id: string) => {
    setView("details");
    setFocusId(id);
  };
  useEffect(() => {
    if (!focusId || view !== "details") return;
    const el = document.getElementById(`photo-${focusId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.querySelector("input")?.focus({ preventScroll: true });
    const t = setTimeout(() => setFocusId(null), 1600);
    return () => clearTimeout(t);
  }, [focusId, view]);

  const totalBytes = list.reduce((s, p) => s + (p.bytes ?? 0), 0);

  const persist = async (next: Photo[]) => {
    setSaving(true);
    const res = await fetch("/api/admin/photos", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos: next }),
    }).catch(() => null);
    setSaving(false);
    if (res?.ok) setDirty(false);
    return !!res?.ok;
  };

  /** Replace the list and save it straight away (order changes, uploads). */
  const commit = (next: Photo[]) => {
    listRef.current = next;
    setList(next);
    return persist(next);
  };

  const update = (id: string, patch: Partial<Photo>) => {
    setList((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    setDirty(true);
  };

  /** Layout change: saved straight away, like a reorder. */
  const setBig = (id: string, big: boolean) =>
    commit(
      listRef.current.map((p) => (p.id === id ? { ...p, big: big || undefined } : p))
    );

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    const cur = listRef.current;
    if (target < 0 || target >= cur.length) return;
    const next = [...cur];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };

  /** Index the dragged photo would be inserted at, or null for a no-op. */
  const insertionIndex = (
    target: { id: string; side: "before" | "after" } | null
  ): number | null => {
    if (!target || !dragId) return null;
    const cur = listRef.current;
    const from = cur.findIndex((p) => p.id === dragId);
    const to = cur.findIndex((p) => p.id === target.id);
    if (from < 0 || to < 0) return null;
    let at = to + (target.side === "after" ? 1 : 0);
    if (from < at) at -= 1; // the photo leaves its old slot first
    return at === from ? null : at;
  };

  const endDrag = () => {
    setDragId(null);
    setDropAt(null);
  };

  const drop = () => {
    const at = insertionIndex(dropAt);
    const from = listRef.current.findIndex((p) => p.id === dragId);
    endDrag();
    if (at === null || from < 0) return;
    const next = [...listRef.current];
    const [moved] = next.splice(from, 1);
    next.splice(at, 0, moved);
    commit(next);
  };

  // The line is only drawn where dropping would actually move something —
  // not on either side of the photo being dragged.
  const showLine = insertionIndex(dropAt) !== null;

  // Shared by both views: the list accepts the drop (so letting go in the gap
  // between two photos — right on the line — works), each item reports which
  // side of it the pointer is on.
  const listDropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (dragId) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      drop();
    },
  };
  const trackSide = (id: string) => (e: React.DragEvent<HTMLElement>) => {
    if (!dragId) return;
    // Left half → before it, right half → after it.
    const r = e.currentTarget.getBoundingClientRect();
    const side = e.clientX < r.left + r.width / 2 ? "before" : "after";
    if (dropAt?.id !== id || dropAt.side !== side) setDropAt({ id, side });
  };
  const startDrag = (id: string) => (e: React.DragEvent) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
  };
  const dragClasses = (id: string) =>
    (dragId === id ? " is-dragging" : "") +
    (showLine && dropAt?.id === id ? ` is-drop-${dropAt.side}` : "");

  const remove = async (photo: Photo) => {
    if (!confirm(`Delete ${photo.title ? `"${photo.title}"` : "this photo"}?`)) return;
    await commit(listRef.current.filter((p) => p.id !== photo.id));
    fetch("/api/admin/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: [photo.src, photo.thumb].filter(Boolean) }),
    }).catch(() => {});
  };

  const setJob = (id: string, patch: Partial<Job>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  const handleFiles = async (files: File[]) => {
    const images = files.filter(
      (f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)
    );
    if (!images.length) return;

    const queued: Job[] = images.map((f) => ({
      id: crypto.randomUUID(),
      name: f.name,
      size: f.size,
      phase: "queued",
    }));
    setJobs((prev) => [...prev, ...queued]);

    // One at a time: each step holds a full-resolution decode in memory.
    for (let k = 0; k < images.length; k++) {
      const file = images[k];
      const jobId = queued[k].id;
      setJob(jobId, { phase: "preparing" });

      let prepared: Awaited<ReturnType<typeof preparePhoto>>;
      try {
        prepared = await preparePhoto(file);
      } catch {
        setJob(jobId, {
          phase: "error",
          note: "Can't read this file in this browser — export it as JPEG",
        });
        continue;
      }

      try {
        setJob(jobId, {
          phase: "uploading",
          note: `${prepared.width}×${prepared.height} · ${fmtBytes(file.size)} → ${fmtBytes(prepared.full.size)}`,
        });
        const slug = slugify(file.name, "photo");
        const src = await uploadFile(prepared.full, `${slug}.${prepared.ext}`, mode, undefined, "photos");
        const thumb = await uploadFile(prepared.thumb, `${slug}-thumb.${prepared.ext}`, mode, undefined, "photos");

        const photo: Photo = {
          id: crypto.randomUUID(),
          src,
          thumb,
          width: prepared.width,
          height: prepared.height,
          bytes: prepared.full.size,
          bytesThumb: prepared.thumb.size,
          // No title from the file name: camera names (DSC_0423) make poor
          // captions. Empty stays hidden on the site.
        };
        await commit([...listRef.current, photo]);
        setJob(jobId, { phase: "done" });
        setTimeout(() => setJobs((prev) => prev.filter((j) => j.id !== jobId)), 2500);
      } catch (err) {
        setJob(jobId, {
          phase: "error",
          note: err instanceof Error ? err.message : "upload failed",
        });
      }
    }
  };

  const doneCount = jobs.filter((j) => j.phase === "done").length;

  const actions = (
    <>
      {list.length > 0 && (
        <span className="admin-total">
          {fmtBytes(totalBytes)} total · {list.length} photo
          {list.length > 1 ? "s" : ""}
        </span>
      )}
      <button
        className={"admin-btn" + (dirty ? " admin-btn-primary" : "")}
        disabled={!dirty || saving}
        onClick={() => persist(listRef.current)}
      >
        {saving ? "Saving…" : dirty ? "Save" : "Saved ✓"}
      </button>
    </>
  );

  return (
    <div hidden={!active}>
      {active && actionsSlot && createPortal(actions, actionsSlot)}

      <div
        className={"admin-drop" + (dragOver ? " is-over" : "")}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(Array.from(e.dataTransfer.files));
        }}
        onClick={() => fileInput.current?.click()}
      >
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) handleFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <strong>Drop your photos here</strong>
        <span>
          or click to choose — JPEG / PNG / WebP, any size: they are resized
          for the web before upload
        </span>
      </div>

      {jobs.length > 0 && (
        <>
          {jobs.length > 1 && (
            <div className="admin-jobs-head">
              {doneCount} / {jobs.length} done — photos are processed one at a time
            </div>
          )}
          <ul className="admin-jobs">
            {jobs.map((j) => (
              <li
                key={j.id}
                className={
                  "admin-job" +
                  (j.phase === "error" ? " is-error" : "") +
                  (j.phase === "done" ? " is-done" : "")
                }
              >
                <span className="admin-job-name">
                  {j.name}{" "}
                  <span className="admin-job-size">({fmtBytes(j.size)})</span>
                </span>
                <span className="admin-job-phase">
                  {j.phase === "queued" && "Queued…"}
                  {j.phase === "preparing" && "Resizing…"}
                  {j.phase === "uploading" && "Uploading…"}
                  {j.phase === "done" && "Done ✓"}
                  {j.phase === "error" && (j.note || "Error")}
                </span>
                {j.note && j.phase !== "error" && (
                  <span className="admin-job-note">{j.note}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {list.length > 0 && (
        <div className="admin-photo-toolbar">
          <div className="admin-seg" role="tablist" aria-label="View">
            <button
              className={view === "mosaic" ? "is-active" : ""}
              onClick={() => setView("mosaic")}
            >
              Mosaic
            </button>
            <button
              className={view === "details" ? "is-active" : ""}
              onClick={() => setView("details")}
            >
              Details
            </button>
          </div>
          {view === "mosaic" && (
            <div className="admin-seg" aria-label="Preview">
              <button
                className={preview === "desktop" ? "is-active" : ""}
                onClick={() => setPreview("desktop")}
              >
                Desktop
              </button>
              <button
                className={preview === "mobile" ? "is-active" : ""}
                onClick={() => setPreview("mobile")}
              >
                Phone
              </button>
            </div>
          )}
        </div>
      )}

      {list.length > 1 && (
        <p className="admin-hint">
          {view === "mosaic"
            ? "This is the Gallery as visitors see it — drag a photo to move it, click it to edit its caption."
            : "Drag a thumbnail to reorder — the Gallery follows this order."}
        </p>
      )}

      {view === "mosaic" && (
        <div
          className={"admin-mosaic-frame" + (preview === "mobile" ? " is-mobile" : "")}
        >
          <ul className="mosaic admin-mosaic" {...listDropProps}>
            {list.map((p, i) => (
              <li
                key={p.id}
                className={`${mosaicClass(p)} admin-tile` + dragClasses(p.id)}
                draggable
                onDragStart={startDrag(p.id)}
                onDragEnd={endDrag}
                onDragOver={trackSide(p.id)}
                onClick={() => editDetails(p.id)}
                title={p.title || "Click to add a caption"}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumb ?? p.src} alt="" draggable={false} loading="lazy" />
                <span className="admin-tile-index">{String(i + 1).padStart(2, "0")}</span>
                <button
                  className="admin-tile-size"
                  title={p.big ? "Back to normal size" : "Big — highlight this photo"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setBig(p.id, !p.big);
                  }}
                >
                  {p.big ? "↙" : "↗"}
                </button>
                <button
                  className="admin-tile-delete"
                  aria-label="Delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(p);
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ol className="admin-photos" hidden={view !== "details"} {...listDropProps}>
        {list.map((p, i) => (
          <li
            key={p.id}
            id={`photo-${p.id}`}
            className={
              "admin-photo" + dragClasses(p.id) + (focusId === p.id ? " is-focus" : "")
            }
            onDragOver={trackSide(p.id)}
          >
            <div
              className="admin-photo-thumb"
              draggable
              onDragStart={startDrag(p.id)}
              onDragEnd={endDrag}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb ?? p.src} alt="" draggable={false} loading="lazy" />
            </div>

            <div className="admin-photo-meta">
              <span className="admin-index">{String(i + 1).padStart(2, "0")}</span>
              <span className="admin-size">
                {p.width && p.height ? `${p.width}×${p.height} · ` : ""}
                {fmtBytes(p.bytes)}
              </span>
              <span className="admin-photo-actions">
                <button
                  className="admin-arrow"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  aria-label="Move earlier"
                >
                  ←
                </button>
                <button
                  className="admin-arrow"
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label="Move later"
                >
                  →
                </button>
                <button
                  className="admin-delete admin-delete-sm"
                  onClick={() => remove(p)}
                  aria-label="Delete"
                >
                  ✕
                </button>
              </span>
            </div>

            <div className="admin-fields">
              <label className="admin-field admin-field-full">
                <span>Title</span>
                <input
                  value={p.title ?? ""}
                  placeholder="Leave empty to hide"
                  onChange={(e) => update(p.id, { title: e.target.value })}
                />
              </label>
              <label className="admin-field">
                <span>Category</span>
                <input
                  value={p.category ?? ""}
                  placeholder="Portrait…"
                  onChange={(e) => update(p.id, { category: e.target.value })}
                />
              </label>
              <label className="admin-field admin-field-year">
                <span>Year</span>
                <input
                  type="number"
                  value={p.year ?? ""}
                  placeholder="—"
                  onChange={(e) =>
                    update(p.id, {
                      year: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </label>
              <label className="admin-check admin-field-full">
                <input
                  type="checkbox"
                  checked={!!p.big}
                  onChange={(e) => setBig(p.id, e.target.checked)}
                />
                <span>Big — twice the size in the gallery</span>
              </label>
              <label className="admin-field admin-field-full">
                <span>Client</span>
                <input
                  value={p.client ?? ""}
                  placeholder="Client / magazine"
                  onChange={(e) => update(p.id, { client: e.target.value })}
                />
              </label>
            </div>
          </li>
        ))}
      </ol>

      {list.length === 0 && jobs.length === 0 && (
        <p className="admin-hint">
          No photos yet. The Gallery tab only appears on the site once there is
          at least one.
        </p>
      )}
    </div>
  );
}
