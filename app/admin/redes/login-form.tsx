"use client";

import React from "react";
import { ShieldCheck, Share2 } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminSocialLoginForm() {
  return (
    <AdminLoginCard
      accent="sky"
      icon={<Share2 className="w-7 h-7" />}
      badge="Gestão X (Twitter) & Telegram"
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
      title="Painel de Redes Sociais"
      description="Digite a Chave Mestra para controlar a habilitação e os envios automatizados para o X (Twitter) e Telegram."
      label="Chave Mestra de Administrador"
      placeholder="Digite sua ADMIN_SECRET_KEY..."
      buttonLabel="Entrar no Painel de Redes"
      loadingLabel="Validando Acesso..."
      showBackLink
    />
  );
}
