"use client";

import React from "react";
import { ShieldCheck, MessageSquare } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminDiscordLoginForm() {
  return (
    <AdminLoginCard
      accent="emerald"
      icon={<MessageSquare className="w-7 h-7" />}
      badge="Gestão Discord & Webhooks"
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
      title="Painel do Discord"
      description="Digite a Chave Mestra para controlar a habilitação dos envios de Jogos Grátis e Breaking News para o Discord."
      label="Chave Mestra de Administrador"
      placeholder="Digite sua ADMIN_SECRET_KEY..."
      buttonLabel="Entrar no Painel do Discord"
      loadingLabel="Validando Acesso..."
      showBackLink
    />
  );
}
