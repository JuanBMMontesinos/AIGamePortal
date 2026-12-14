import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const publicDir = path.resolve("public");
const iconSrcPath = path.join(publicDir, "logo-icon.jpg");
const bannerSrcPath = path.join(publicDir, "logo-banner.png");

if (!fs.existsSync(iconSrcPath) || !fs.existsSync(bannerSrcPath)) {
  throw new Error(
    "Arquivos de origem public/logo-icon.jpg e public/logo-banner.png são obrigatórios para gerar os assets."
  );
}

async function generateAssets() {
  // 1. Logo oficial quadrada (512x512 PNG para Schema Publisher Logo & Touch Icons)
  const logoOutPath = path.join(publicDir, "logo.png");
  await sharp(iconSrcPath)
    .resize(512, 512, { fit: "cover", position: "centre" })
    .png({ compressionLevel: 9 })
    .toFile(logoOutPath);

  const logoMeta = await sharp(logoOutPath).metadata();
  const logoSize = fs.statSync(logoOutPath).size;
  console.log(`Created public/logo.png (${logoMeta.width}x${logoMeta.height}, ${logoSize} bytes)`);

  // 2. OpenGraph Card oficial (1200x630 PNG com logo-banner centralizado sobre fundo #0a0a0f)
  const ogWidth = 1200;
  const ogHeight = 630;

  const bannerBuffer = await sharp(bannerSrcPath)
    .resize(1080, 344, { fit: "inside" })
    .png()
    .toBuffer();

  const overlaySvg = Buffer.from(`
    <svg width="${ogWidth}" height="${ogHeight}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="glowLeft" cx="20%" cy="20%" r="55%">
          <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#0a0a0f" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="glowRight" cx="85%" cy="85%" r="55%">
          <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#0a0a0f" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#glowLeft)"/>
      <rect width="100%" height="100%" fill="url(#glowRight)"/>
      <rect x="24" y="24" width="${ogWidth - 48}" height="${ogHeight - 48}" rx="28" fill="none" stroke="#8b5cf6" stroke-opacity="0.35" stroke-width="2"/>
    </svg>
  `);

  const ogOutPath = path.join(publicDir, "og-image.png");
  await sharp({
    create: {
      width: ogWidth,
      height: ogHeight,
      channels: 4,
      background: { r: 10, g: 10, b: 15, alpha: 1 },
    },
  })
    .composite([
      { input: overlaySvg, top: 0, left: 0 },
      { input: bannerBuffer, gravity: "center" },
    ])
    .png({ compressionLevel: 9 })
    .toFile(ogOutPath);

  const ogMeta = await sharp(ogOutPath).metadata();
  const ogSize = fs.statSync(ogOutPath).size;
  console.log(`Created public/og-image.png (${ogMeta.width}x${ogMeta.height}, ${ogSize} bytes)`);
}

generateAssets().catch((err) => {
  console.error("Erro ao gerar assets da marca:", err);
  process.exit(1);
});
