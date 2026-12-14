"use client";

import React from "react";
import { Cookie } from "lucide-react";

export function CookieSettingsButton({ className }: { className?: string }) {
  const handleClick = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("open-cookie-preferences"));
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={
        className ||
        "hover:text-brand-purple hover:underline transition-colors cursor-pointer text-left"
      }
    >
      <span className="inline-flex items-center gap-1.5">
        {className && <Cookie className="w-3.5 h-3.5 text-brand-purple" />}
        <span>Preferências de Cookies</span>
      </span>
    </button>
  );
}
