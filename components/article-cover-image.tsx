"use client";

import { useState } from "react";
import Image from "next/image";
import { Sparkles } from "lucide-react";
import { isValidImageUrl } from "@/lib/utils";

interface ArticleCoverImageProps {
  src: string | null;
  alt: string;
  isAiGenerated?: boolean;
}

export function ArticleCoverImage({
  src,
  alt,
  isAiGenerated = false,
}: ArticleCoverImageProps) {
  const [error, setError] = useState(false);

  const hasValidRemote = !error && isValidImageUrl(src);
  const resolvedSrc = hasValidRemote ? src! : "/og-image.png";

  return (
    <figure className="my-8">
      <div className="rounded-2xl md:rounded-3xl overflow-hidden border border-zinc-200 dark:border-gamer-800 shadow-lg relative aspect-[16/9] w-full bg-zinc-900">
        <Image
          src={resolvedSrc}
          alt={alt}
          fill
          priority
          fetchPriority="high"
          sizes="(max-width: 1024px) 100vw, 896px"
          className="object-cover object-center"
          onError={() => {
            if (!error) setError(true);
          }}
        />
      </div>
      {isAiGenerated && hasValidRemote && (
        <figcaption className="mt-2.5 flex items-center justify-end gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
          <Sparkles className="w-3 h-3 text-brand-purple/80 shrink-0" aria-hidden="true" />
          <span>Ilustração editorial gerada por IA — Made By AI Games</span>
        </figcaption>
      )}
    </figure>
  );
}
