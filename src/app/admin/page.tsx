import { isAuthed } from "@/lib/auth";
import { getStoredProjects } from "@/lib/projects";
import { getPhotos } from "@/lib/photos";
import { storageMode } from "@/lib/storage";
import LoginForm from "@/components/admin/LoginForm";
import AdminApp from "@/components/admin/AdminApp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin — Lucid", robots: { index: false } };

export default async function AdminPage() {
  if (!(await isAuthed())) {
    return <LoginForm />;
  }
  const [projects, photos] = await Promise.all([getStoredProjects(), getPhotos()]);
  return <AdminApp initial={projects} initialPhotos={photos} mode={storageMode} />;
}
