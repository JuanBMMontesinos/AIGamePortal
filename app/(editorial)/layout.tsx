import React from "react";
import { getAdsenseScriptSrc } from "@/lib/config/adsense";

export default function EditorialLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <script async src={getAdsenseScriptSrc()} crossOrigin="anonymous" />
      {children}
    </>
  );
}
