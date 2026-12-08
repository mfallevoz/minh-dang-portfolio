"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mosaicClass, photoOrientation, thumbWidth, type Photo } from "@/data/photos";
import type { Dictionary } from "@/i18n";

/**
 * The photo gallery — a full-screen layer over the carousel, entered and left
 * through the same glitch cut as everything else.
 *
 * Layout is a mosaic with one row height: horizontals two columns wide,
 * verticals one, and any photo marked "big" doubled. Pure CSS (`.mosaic` in
 * globals.css) — the admin uses the same classes, so what the photographer
 * arranges is exactly what visitors see.
 */
export default function Gallery({
  photos,
  dict,
}: {
  photos: Photo[];
  dict: Dictionary;
}) {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      {/* Photos scroll under the top bar; this keeps its text on black. */}
      <div className="gallery-topfade" aria-hidden="true" />
      <div className="gallery" aria-label={dict.gallery.label}>
        <div className="gallery-head">
          <span className="section-label">{dict.gallery.label}</span>
          <span className="gallery-count">{String(photos.length).padStart(2, "0")}</span>
        </div>

        <ul className="gallery-grid mosaic">
          {photos.map((p, i) => {
            // Width of the cell, in columns of the widest layout (6): 1, 2 or 4.
            const span = (photoOrientation(p) === "landscape" ? 2 : 1) * (p.big ? 2 : 1);
            const tw = thumbWidth(p);
            const meta = [p.category, p.client, p.year].filter(Boolean).join(" · ");
            return (
              <li
                key={p.id}
                className={`gallery-item ${mosaicClass(p)}`}
              >
                <button
                  className="gallery-open"
                  onClick={() => setOpen(i)}
                  aria-label={p.title || dict.gallery.open}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.thumb ?? p.src}
                    srcSet={
                      p.thumb && tw && p.width
                        ? `${p.thumb} ${tw}w, ${p.src} ${p.width}w`
                        : undefined
                    }
                    // Cell width as a share of the screen: 6 columns on desktop,
                    // 8 on very wide screens, 4 on tablets, 2 on phones.
                    sizes={[
                      `(max-width: 640px) ${Math.min(100, span * 50)}vw`,
                      `(max-width: 1000px) ${Math.min(100, span * 25)}vw`,
                      `(min-width: 1800px) ${(span * 12.5).toFixed(1)}vw`,
                      `${(span * 16.7).toFixed(1)}vw`,
                    ].join(", ")}
                    width={p.width}
                    height={p.height}
                    alt={p.title ?? ""}
                    loading={i < 8 ? "eager" : "lazy"}
                    decoding="async"
                    draggable={false}
                  />
                  {(p.title || meta) && (
                    <span className="gallery-caption">
                      {p.title && <span className="gallery-caption-title">{p.title}</span>}
                      {meta && <span className="gallery-caption-meta">{meta}</span>}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {open !== null && (
        <Lightbox
          photos={photos}
          index={open}
          dict={dict}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** Full-screen view: arrows / swipe to move, Esc or ✕ to close. */
function Lightbox({
  photos,
  index,
  dict,
  onIndex,
  onClose,
}: {
  photos: Photo[];
  index: number;
  dict: Dictionary;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const n = photos.length;
  const p = photos[index];
  const go = useCallback(
    (dir: -1 | 1) => onIndex((index + dir + n) % n),
    [index, n, onIndex]
  );
  const closeRef = useRef<HTMLButtonElement>(null);

  // Keyboard, and focus handed back to where it was on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => previous?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  // Fetch the neighbours ahead, so stepping through feels instant.
  useEffect(() => {
    if (n < 2) return;
    [photos[(index + 1) % n], photos[(index - 1 + n) % n]].forEach((q) => {
      const img = new Image();
      img.src = q.src;
    });
  }, [index, n, photos]);

  // Swipe (touch / pen). Pinch-zoom is left to the browser.
  const start = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  };

  const meta = [p.category, p.client, p.year].filter(Boolean).join(" · ");

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={p.title || dict.gallery.label}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={p.id}
        className="lightbox-img"
        src={p.src}
        width={p.width}
        height={p.height}
        alt={p.title ?? ""}
        draggable={false}
        // The thumb is already cached: it holds the frame while the full
        // image arrives, instead of a black box.
        style={p.thumb ? { backgroundImage: `url(${p.thumb})` } : undefined}
      />

      {n > 1 && (
        <>
          <button
            className="lightbox-nav lightbox-prev"
            onClick={() => go(-1)}
            aria-label={dict.gallery.prev}
          >
            ←
          </button>
          <button
            className="lightbox-nav lightbox-next"
            onClick={() => go(1)}
            aria-label={dict.gallery.next}
          >
            →
          </button>
        </>
      )}

      <button
        ref={closeRef}
        className="lightbox-close nav-link"
        onClick={onClose}
      >
        {dict.gallery.close} ✕
      </button>

      {(p.title || meta) && (
        <div className="lightbox-caption">
          {p.title && <div className="lightbox-title">{p.title}</div>}
          {meta && <div className="lightbox-meta">{meta}</div>}
        </div>
      )}
      <div className="lightbox-count">
        {String(index + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
      </div>
    </div>
  );
}
