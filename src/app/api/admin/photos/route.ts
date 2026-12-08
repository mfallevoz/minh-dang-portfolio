import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getPhotos, savePhotos } from "@/lib/photos";
import type { Photo } from "@/data/photos";

export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  return NextResponse.json({ ok: true, photos: await getPhotos() });
}

export async function PUT(req: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.photos)) {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }
  const str = (v: unknown) => {
    const s = typeof v === "string" ? v.trim() : "";
    return s === "" ? undefined : s;
  };
  const num = (v: unknown) =>
    v === undefined || v === null || v === "" || Number.isNaN(Number(v))
      ? undefined
      : Number(v);

  const clean: Photo[] = body.photos.map((p: Photo) => ({
    id: String(p.id),
    src: String(p.src),
    thumb: p.thumb ? String(p.thumb) : undefined,
    width: num(p.width),
    height: num(p.height),
    bytes: num(p.bytes),
    bytesThumb: num(p.bytesThumb),
    title: str(p.title),
    category: str(p.category),
    client: str(p.client),
    year: num(p.year),
    big: p.big === true ? true : undefined,
  }));
  await savePhotos(clean);
  return NextResponse.json({ ok: true });
}
