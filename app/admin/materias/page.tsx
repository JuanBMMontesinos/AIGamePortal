import { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminLoginGate } from "@/components/admin/admin-login-card";
import { isServerAdminAuthenticated } from "@/lib/utils/admin-auth";
import { getAdminPostsList } from "@/lib/data/posts-admin";
import { AdminPostsView } from "./admin-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Revisão Editorial de Matérias | Administração Made By AI Games",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminPostsPage() {
  const isAuthenticated = await isServerAdminAuthenticated();

  if (!isAuthenticated) {
    return <AdminLoginGate panel="materias" />;
  }

  const initialData = await getAdminPostsList({ status: "all", page: 1, limit: 20 });

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 space-y-6">
      <AdminNav />
      <AdminPostsView initialData={initialData} />
    </div>
  );
}
