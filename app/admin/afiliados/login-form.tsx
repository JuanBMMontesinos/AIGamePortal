"use client";

import React from "react";
import { ShieldCheck, Lock } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminLoginForm() {
  return (
    <AdminLoginCard
      icon={<Lock className="w-7 h-7" />}
      badge="Acesso Exclusivo"
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
      title="Portal Administrativo"
      description="Digite a Chave Mestra configurada no ambiente para gerenciar afiliados."
      label="Chave Mestra de Administrador"
      placeholder="Digite sua ADMIN_SECRET_KEY..."
      buttonLabel="Entrar no Painel"
      loadingLabel="Validando Acesso..."
      footerText="Made By AI Games © 2026 • Painel de Controle Seguro"
    />
  );
}
