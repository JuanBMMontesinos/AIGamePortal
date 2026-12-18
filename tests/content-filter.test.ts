import { describe, expect, it } from "vitest";
import { evaluateEditorialRelevance } from "../lib/services/content-filter";

describe("content-filter (evaluateEditorialRelevance)", () => {
  it("blocks off-topic retail offers and foreign region-locked promos", () => {
    const blockedCases = [
      {
        originalTitle:
          "The Ecovacs Deebot T90 Pro Omni Robot Vacuum Delivers Incredible 30,000Pa Suction for $499 During Black Friday",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "Get a 36V 500W Peak Adult Electric Bike for $210 Shipped During the AliExpress Early Black Friday Sale",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "Philips Multigroom 7000 Series Is Nearly Half Price at Amazon UK Ahead of Prime Big Deal Days",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "Audible's Holiday Deal Is the Best Way to Prepare For the Dungeon Crawler Carl TV Series",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "C4 Has Its Bombsicle Energy Drinks Discounted Still Today at Amazon for October Prime Day",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "Save $20 on GTA 5 and Sonic Frontiers Only in Best Buy Today",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "(Philippines Only) Level Up Your Holidays! PlayStation Holiday Sale 2026 Brings Savings on PlayStation 5 Peripherals and Games",
        sourceName: "PlayStation Blog",
      },
      {
        originalTitle:
          "(For Southeast Asia) First look inside the Prism Collection for PS5",
        sourceName: "PlayStation Blog",
      },
      {
        originalTitle:
          "Amazon Is Slashing $300 Off the MSI Claw 8 EX AI+ Gaming PC",
        sourceName: "IGN Games",
      },
      {
        originalTitle:
          "Oral-B Electric Toothbrush Drops to $49 on Amazon Black Friday Deal",
        sourceName: "IGN Games",
      },
    ];

    for (const item of blockedCases) {
      const res = evaluateEditorialRelevance(item);
      expect(res.allowed, `Expected block for: ${item.originalTitle}`).toBe(false);
    }
  });

  it("allows legitimate game news, corporate/legal coverage, and store sales", () => {
    const allowedCases = [
      {
        originalTitle: "Clean a whole planet with a toothbrush in Moon Sweepers",
        url: "https://www.rockpapershotgun.com/clean-a-whole-planet-with-a-toothbrush-in-moon-sweepers",
        sourceName: "Rock Paper Shotgun",
      },
      {
        originalTitle:
          "RoomBattle turns your robot vacuum cleaner into a chaotic party brawler",
        sourceName: "Rock Paper Shotgun",
      },
      {
        originalTitle: "Xbox Black Friday Sale Live Now With Hundreds of Digital Games Discounted",
        url: "https://news.xbox.com/en-us/2026/11/20/xbox-black-friday-sale/",
        sourceName: "Xbox Wire",
      },
      {
        originalTitle: "Capcom Publisher Sale Brings Big Discounts on Nintendo eShop",
        sourceName: "Nintendo Everything",
      },
      {
        originalTitle: "Steam Winter Sale Now Live Across PC Catalog",
        sourceName: "PC Gamer",
      },
      {
        originalTitle: "PlayStation Store Holiday Sale Offers Digital PS5 Games up to 70% Off",
        url: "https://blog.playstation.com/2026/12/15/playstation-store-holiday-sale/",
        sourceName: "PlayStation Blog",
      },
      {
        originalTitle: "Nintendo and Pocketpair Lawsuit Sees £3.4m Legal Dispute Update in UK",
        sourceName: "Eurogamer",
      },
      {
        originalTitle: "Fnatic and Microsoft Announce Multi-Year Esports Hardware Partnership",
        sourceName: "GamesIndustry.biz",
      },
      {
        originalTitle: "Roblox Signs Licensing Deal With PRS for Music Over Creator Royalties",
        sourceName: "GamesIndustry.biz",
      },
    ];

    for (const item of allowedCases) {
      const res = evaluateEditorialRelevance(item);
      expect(res.allowed, `Expected allow for: ${item.originalTitle}`).toBe(true);
    }
  });
});
