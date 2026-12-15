import Image from "next/image";

export const BRAND_LOGO_ALT = "Made By AI Games — O Pulso Gamer em Tempo Real";

interface BrandLogoProps {
  variant: "header" | "footer";
}

const LOGO_WIDTH = 488;
const LOGO_HEIGHT = 112;

export function BrandLogo({ variant }: BrandLogoProps) {
  const sizeClass =
    variant === "header"
      ? "h-9 sm:h-11 lg:h-[50px] w-auto"
      : "h-10 sm:h-[44px] w-auto";
  const loading = variant === "header" ? "eager" : "lazy";

  const sharedClasses = `${sizeClass} select-none object-contain font-brand font-bold uppercase tracking-wider text-[11px] leading-tight transition-transform duration-200 group-hover:scale-[1.02]`;

  return (
    <span className="inline-flex items-center shrink-0">
      <Image
        src="/brand/logo-portal-dark.png"
        alt={BRAND_LOGO_ALT}
        width={LOGO_WIDTH}
        height={LOGO_HEIGHT}
        loading={loading}
        decoding="async"
        style={{ color: "inherit" }}
        className={`hidden dark:block ${sharedClasses}`}
      />
      <Image
        src="/brand/logo-portal-light.png"
        alt={BRAND_LOGO_ALT}
        width={LOGO_WIDTH}
        height={LOGO_HEIGHT}
        loading={loading}
        decoding="async"
        style={{ color: "inherit" }}
        className={`block dark:hidden ${sharedClasses}`}
      />
    </span>
  );
}
