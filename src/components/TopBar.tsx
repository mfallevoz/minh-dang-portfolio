"use client";

import Wordmark from "./Wordmark";
import type { Dictionary } from "@/i18n";

export type View = "carousel" | "gallery" | "about" | "contact";

/**
 * Fixed top bar. Purely presentational: the buttons trigger the animated
 * navigation handled by the Carousel. Its items are spread with equal gaps,
 * whether there are four (with the Gallery) or three.
 */
export default function TopBar({
  dict,
  view,
  onHome,
  onGallery,
  onAbout,
  onContact,
}: {
  dict: Dictionary;
  view: View;
  onHome: () => void;
  /** Absent when there are no photos — the tab is simply not shown. */
  onGallery?: () => void;
  onAbout: () => void;
  onContact: () => void;
}) {
  return (
    <header className="topbar">
      <button className="logo" onClick={onHome} aria-label={dict.nav.home}>
        <Wordmark />
      </button>

      {/* One slot, two roles: from the reel it leads to the photos; inside
          the Gallery it becomes the way back to the films. */}
      {onGallery && (
        <button
          className="nav-link"
          onClick={view === "gallery" ? onHome : onGallery}
        >
          {view === "gallery" ? dict.nav.footage : dict.nav.gallery}
        </button>
      )}

      <button
        className={"nav-link" + (view === "about" ? " is-active" : "")}
        onClick={onAbout}
      >
        {dict.nav.about}
      </button>

      <button
        className={"nav-link" + (view === "contact" ? " is-active" : "")}
        onClick={onContact}
      >
        {dict.nav.contact}
      </button>
    </header>
  );
}
