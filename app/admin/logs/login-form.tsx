"use client";

import React from "react";
import { Terminal, ShieldAlert } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminLogsLoginForm() {
  return (
    <AdminLoginCard
      icon={<Terminal className="w-7 h-7" />}
      badge="Área Restrita DevSecOps"
      badgeIcon={<ShieldAlert className="w-3.5 h-3.5 text-brand-purple" />}
      title="Central de Logs & IA"
      description="Digite a Chave Mestra configurada no ambiente para acessar o painel de auditoria e telemetria de IA."
      label="Chave Secreta de Acesso"
      placeholder="Digite ADMIN_SECRET_KEY..."
      buttonLabel="Acessar Central de Logs"
      loadingLabel="Autenticando..."
      footerText="Made By AI Games • Módulo de Observabilidade & Auditoria de IA"
    />
  );
}

export { AdminLogsLoginForm as AdminLoginForm };
