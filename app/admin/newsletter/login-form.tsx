"use client";

import React from "react";
import { ShieldCheck, Mail } from "lucide-react";
import { AdminLoginCard } from "@/components/admin/admin-login-card";

export function AdminNewsletterLoginForm() {
  return (
    <AdminLoginCard
      icon={<Mail className="w-7 h-7" />}
      badge="Gestão de Newsletter"
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
      title="Painel da Newsletter"
      description="Digite a Chave Mestra para controlar a habilitação do envio semanal e gerenciar assinantes."
      label="Chave Mestra de Administrador"
      placeholder="Digite sua ADMIN_SECRET_KEY..."
      buttonLabel="Entrar no Painel da Newsletter"
      loadingLabel="Validando Acesso..."
      showBackLink
    />
  );
}
