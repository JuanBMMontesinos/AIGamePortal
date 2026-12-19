import { Metadata } from "next";
import {
  getPodcastKPIsAdmin,
  getPodcastSettingsAdmin,
  listPodcastEpisodesAdmin,
} from "@/lib/data/podcast-admin";
import { AdminPodcastView } from "./admin-view";
import { AdminLoginGate } from "@/components/admin/admin-login-card";
import { isServerAdminAuthenticated } from "@/lib/utils/admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Painel do Podcast | Administração Made By AI Games",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminPodcastPage() {
  const isAuthenticated = await isServerAdminAuthenticated();

  if (!isAuthenticated) {
    return <AdminLoginGate panel="podcast" />;
  }

  const [settings, kpis, episodes] = await Promise.all([
    getPodcastSettingsAdmin(),
    getPodcastKPIsAdmin(),
    listPodcastEpisodesAdmin(50),
  ]);

  return (
    <AdminPodcastView
      initialSettings={settings}
      initialKpis={kpis}
      initialEpisodes={episodes}
    />
  );
}
