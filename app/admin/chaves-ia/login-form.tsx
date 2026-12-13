"use client";

import React from "react";
import { Cpu, ShieldAlert } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminGeminiKeysLoginForm() {
  return (
    <AdminLoginCard
      icon={<Cpu className="w-7 h-7" />}
      badge="Área Restrita DevSecOps"
      badgeIcon={<ShieldAlert className="w-3.5 h-3.5 text-brand-purple" />}
      title="Pool de Chaves Gemini API"
      description="Informe a senha mestra para gerenciar contas, failover de cotas e telemetria de IA."
      label="Senha Mestra Administrativa"
      placeholder="Digite a ADMIN_SECRET_KEY..."
      buttonLabel="Acessar Painel de Chaves"
      loadingLabel="Validando Acesso..."
    />
  );
}
