import { describe, expect, it } from "vitest";
import {
  buildGameArtworkSearchQueries,
  FALLBACK_COVERS_BY_CATEGORY,
  getFallbackCoverForCategory,
  isAiGeneratedCoverUrl,
  isArtworkNameMatch,
  isGameNameMatch,
  isGenericNonGameTitle,
  isOfficialOrSafeCoverHost,
  isThirdPartyPressImageHost,
} from "../lib/services/cover-resolver";

describe("game-enricher & cover-resolver guards", () => {
  it("enforces strict bidirectional and ordinal matching in isGameNameMatch", () => {
    // Falsos positivos que causavam desenvolvedoras erradas (ex.: Halo -> Bungie em vez de Halo Studios)
    expect(isGameNameMatch("Halo", "Halo: Reach")).toBe(false);
    expect(isGameNameMatch("Halo: Campaign Evolved", "Halo: Combat Evolved")).toBe(false);
    expect(isGameNameMatch("Super Mario", "Mario Kart 8 Deluxe")).toBe(false);
    expect(isGameNameMatch("GTA 6", "Grand Theft Auto V")).toBe(false);

    // Matches legítimos (exatos ou variações válidas com mesmo ordinal)
    expect(isGameNameMatch("Saros", "Saros")).toBe(true);
    expect(isGameNameMatch("God of War Ragnarök", "God of War Ragnarok")).toBe(true);
    expect(isGameNameMatch("Persona 5 Royal", "Persona 5 Royal")).toBe(true);
    expect(isGameNameMatch("Grand Theft Auto VI", "Grand Theft Auto VI")).toBe(true);
  });

  it("identifies generic non-game event, lineup, and promo titles", () => {
    expect(isGenericNonGameTitle("The Game Awards")).toBe(true);
    expect(isGenericNonGameTitle("PlayStation Plus")).toBe(true);
    expect(isGenericNonGameTitle("Black Friday")).toBe(true);
    expect(isGenericNonGameTitle("Novo RPG (sem título)")).toBe(true);
    expect(isGenericNonGameTitle("Informação ainda não confirmada oficialmente")).toBe(true);

    expect(isGenericNonGameTitle("Castlevania: Belmont's Curse")).toBe(false);
    expect(isGenericNonGameTitle("Saros")).toBe(false);
  });

  it("classifies third-party gaming press hotlinks vs official/safe hosts", () => {
    expect(isThirdPartyPressImageHost("https://assets-prd.ignimgs.com/2026/12/test.jpg")).toBe(true);
    expect(isThirdPartyPressImageHost("https://assetsio.gnwcdn.com/eurogamer.jpg")).toBe(true);
    expect(isThirdPartyPressImageHost("https://cdn.mos.cms.futurecdn.net/pcg.jpg")).toBe(true);
    expect(isThirdPartyPressImageHost("https://nintendoeverything.com/wp-content/uploads/a.jpg")).toBe(true);

    expect(isThirdPartyPressImageHost("https://media.rawg.io/media/games/abc.jpg")).toBe(false);
    expect(isThirdPartyPressImageHost("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg")).toBe(false);
    expect(isThirdPartyPressImageHost("https://images.unsplash.com/photo-1550745165-9bc0b252726f")).toBe(false);

    expect(isOfficialOrSafeCoverHost("https://blog.playstation.com/tachyon/2026/12/shot.jpg")).toBe(true);
    expect(isOfficialOrSafeCoverHost("https://xboxwire.thesourcemediaassets.com/sites/2/hero.jpg")).toBe(true);
    expect(isOfficialOrSafeCoverHost("https://media.rawg.io/media/games/abc.jpg")).toBe(true);
    expect(isOfficialOrSafeCoverHost("https://shared.akamai.steamstatic.com/app/header.jpg")).toBe(true);
    expect(isOfficialOrSafeCoverHost("https://media.madebyaigames.work/covers/2026/12/test.jpg")).toBe(true);
    expect(isOfficialOrSafeCoverHost("https://media.madebyai.work/covers/2026/12/test.jpg")).toBe(true);
    expect(isOfficialOrSafeCoverHost("https://assets-prd.ignimgs.com/2026/12/test.jpg")).toBe(false);
  });

  it("supports acronym/suffix expansion, subtitled artwork matching, and anti-repetition fallbacks", () => {
    expect(buildGameArtworkSearchQueries("Star Wars KOTOR 2 Remake")[0]).toBe(
      "Star Wars Knights of the Old Republic 2"
    );
    expect(
      isArtworkNameMatch(
        "Star Wars Knights of the Old Republic 2",
        "STAR WARS™ Knights of the Old Republic™ II - The Sith Lords"
      )
    ).toBe(true);
    expect(isAiGeneratedCoverUrl("https://podcast.madebyaigames.work/covers/2026/12/x.jpg")).toBe(true);
    expect(isAiGeneratedCoverUrl("https://podcast.madebyai.work/covers/2026/12/x.jpg")).toBe(true);
    expect(FALLBACK_COVERS_BY_CATEGORY.industria.length).toBeGreaterThanOrEqual(6);
    const first = FALLBACK_COVERS_BY_CATEGORY.industria[0];
    expect(getFallbackCoverForCategory("industria", "same-seed", [first])).not.toBe(first);
  });
});
