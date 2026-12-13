"use client";

import React from "react";
import { ShieldCheck, BarChart3 } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminMetricsLoginForm() {
  return (
    <AdminLoginCard
      icon={<BarChart3 className="w-7 h-7" />}
      badge="Área Restrita B2B"
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
      title="Métricas & Patrocínio"
      description="Digite a Chave Mestra configurada no ambiente para acessar o painel de métricas e patrocínio."
      label="Chave Secreta de Acesso"
      placeholder="Digite ADMIN_SECRET_KEY..."
      buttonLabel="Acessar Métricas"
      loadingLabel="Autenticando..."
      footerText="Made By AI Games • Módulo de Telemetria e Patrocínio B2B"
    />
  );
}

export { AdminMetricsLoginForm as AdminLoginForm };
