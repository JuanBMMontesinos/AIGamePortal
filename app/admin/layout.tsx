import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: {
    default: "Painel Administrativo | Made By AI Games",
    template: "%s",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="w-full">{children}</div>;
}
