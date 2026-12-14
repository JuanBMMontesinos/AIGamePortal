import { Metadata } from "next";
import { isServerAdminAuthenticated } from "@/lib/utils/admin-auth";
import { getGeminiKeysAdmin, calculateGeminiKeysKPIs } from "@/lib/data/gemini-keys-admin";
import { AdminGeminiKeysView } from "./admin-view";
import { AdminLoginGate } from "@/components/admin/admin-login-card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pool de Chaves Gemini API | Administração Made By AI Games",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminGeminiKeysPage() {
  const isAuthenticated = await isServerAdminAuthenticated();

  if (!isAuthenticated) {
    return <AdminLoginGate panel="chaves-ia" />;
  }

  const keys = await getGeminiKeysAdmin();
  const kpis = calculateGeminiKeysKPIs(keys);

  return <AdminGeminiKeysView initialKeys={keys} initialKpis={kpis} />;
}
