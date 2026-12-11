import assert from "node:assert/strict";
import {
  AMAZON_DEFAULT_TAG,
  CURATED_AMAZON_PRODUCTS,
  DEAD_AMAZON_ASINS,
  buildSafeAmazonSearchUrl,
  extractAmazonAsin,
  isAmazonSearchUrl,
  isCuratedProductEligible,
  isDirectAmazonProductUrl,
  normalizeAmazonProductUrl,
  toCuratedAffiliateProduct,
} from "../lib/services/affiliate-curation";
import { findBestAffiliateDeal, getFeaturedSidebarProduct } from "../lib/data/affiliates";
import { injectAffiliateLinks } from "../lib/services/affiliate-matcher";
import { AffiliateProduct, Post } from "../types/database";

function runTests() {
  console.log("====================================================================");
  console.log("🧪 Testes de Curadoria & Regras de Monetização (Amazon Brasil)");
  console.log("====================================================================");

  // 1. Validação e normalização de ASIN / URLs
  assert.equal(extractAmazonAsin("B0F8R9NDXC"), "B0F8R9NDXC");
  assert.equal(
    extractAmazonAsin("https://www.amazon.com.br/dp/B0F8R9NDXC/ref=sr_1_1?qid=123&sr=8-1"),
    "B0F8R9NDXC"
  );
  assert.equal(
    extractAmazonAsin("https://www.amazon.com.br/gp/product/B0FPGF9J2J?psc=1"),
    "B0FPGF9J2J"
  );
  assert.equal(
    normalizeAmazonProductUrl("https://www.amazon.com.br/dp/B0F8R9NDXC/ref=sr_1_1?qid=123"),
    `https://www.amazon.com.br/dp/B0F8R9NDXC?tag=${AMAZON_DEFAULT_TAG}`
  );
  assert.equal(normalizeAmazonProductUrl("b0fpgf9j2j"), `https://www.amazon.com.br/dp/B0FPGF9J2J?tag=${AMAZON_DEFAULT_TAG}`);
  assert.equal(normalizeAmazonProductUrl("https://www.amazon.com.br/s?k=Twine&tag=aigameportal-20"), null);
  assert.equal(isAmazonSearchUrl("https://www.amazon.com.br/s?k=Twine&tag=aigameportal-20"), true);
  assert.equal(isDirectAmazonProductUrl("https://www.amazon.com.br/s?k=Twine"), false);
  assert.equal(isDirectAmazonProductUrl("https://www.amazon.com.br/dp/B0F8R9NDXC?tag=aigameportal-20"), true);
  console.log("  ✅ 1. extractAmazonAsin, isDirectAmazonProductUrl e normalizeAmazonProductUrl validados.");

  // 2. Elegibilidade de curadoria (rejeita busca, legado e ASIN morto)
  const legacyTwineProduct: AffiliateProduct = {
    id: "legacy-twine",
    title: "Twine (Edições e Acessórios)",
    category: "Jogo",
    keywords: ["twine", "indie", "narrativa"],
    store_name: "Amazon Brasil",
    affiliate_url: "https://www.amazon.com.br/s?k=Twine&tag=aigameportal-20",
    image_url: "https://images.unsplash.com/photo-1606813907291-d86efa9b94db",
    price_estimate: null,
    is_active: true,
    created_at: "2026-09-14T00:00:00Z",
    updated_at: "2026-09-14T00:00:00Z",
  };
  assert.equal(isCuratedProductEligible(legacyTwineProduct), false);

  const deadPs5Product: AffiliateProduct = {
    ...legacyTwineProduct,
    id: "dead-ps5",
    title: "Console PlayStation 5 Slim 1TB Edição Digital",
    affiliate_url: `https://www.amazon.com.br/dp/${DEAD_AMAZON_ASINS[0]}?tag=aigameportal-20`,
  };
  assert.equal(isCuratedProductEligible(deadPs5Product), false);

  const curatedCatalog = CURATED_AMAZON_PRODUCTS.map(toCuratedAffiliateProduct);
  assert.equal(curatedCatalog.length, 20);
  for (const item of curatedCatalog) {
    assert.equal(isCuratedProductEligible(item), true, `Item curado deveria ser elegível: ${item.title}`);
  }
  console.log("  ✅ 2. isCuratedProductEligible rejeita /s?k=Twine, ASINs mortos e aceita os 20 itens curados.");

  // 3. Matching em 6 cenários reais (incluindo banco poluído com registros legados)
  const pollutedCatalog = [legacyTwineProduct, deadPs5Product, ...curatedCatalog];

  const scenarios: { label: string; post: Partial<Post>; expectedKeywords?: string[] }[] = [
    {
      label: "Notícia sobre Twine (ferramenta indie PC)",
      post: {
        id: "post-twine",
        slug: "twine-nova-versao-narrativa-interativa",
        title: "Twine ganha atualização para criação de jogos narrativos indie no PC",
        excerpt: "A ferramenta gratuita usada em jogos indie no Steam recebeu novidades.",
        content: "Desenvolvedores independentes que publicam no Steam agora contam com novos recursos no Twine.",
        categories: { id: "cat-pc", name: "PC Gaming", slug: "pc-gaming" } as any,
        game_metadata: { game_name: "Twine", platforms: ["PC"] } as any,
      },
    },
    {
      label: "Notícia sobre PlayStation 5",
      post: {
        id: "post-ps5",
        slug: "playstation-5-novo-recurso-dualsense",
        title: "PlayStation 5 recebe atualização de firmware com melhorias para o console",
        excerpt: "A Sony liberou novidades para usuários do PS5 Slim.",
        content: "O console PlayStation 5 continua recebendo recursos inéditos.",
        categories: { id: "cat-ps", name: "PlayStation", slug: "playstation" } as any,
        game_metadata: { game_name: "PlayStation 5", platforms: ["PS5"] } as any,
      },
    },
    {
      label: "Notícia sobre Nintendo Switch 2",
      post: {
        id: "post-switch2",
        slug: "nintendo-switch-2-novidades-lancamento",
        title: "Nintendo Switch 2 bate novo recorde de vendas globais",
        excerpt: "O novo console híbrido da Nintendo segue em alta demanda.",
        content: "Jogadores procuram o Nintendo Switch 2 com bundles oficiais.",
        categories: { id: "cat-nintendo", name: "Nintendo", slug: "nintendo" } as any,
        game_metadata: { game_name: "Nintendo Switch 2", platforms: ["Nintendo Switch 2"] } as any,
      },
    },
    {
      label: "Notícia sobre Xbox Game Pass",
      post: {
        id: "post-xbox",
        slug: "xbox-game-pass-catalogo-dezembro",
        title: "Xbox Game Pass anuncia nova leva de jogos para console e PC",
        excerpt: "Assinantes do serviço da Microsoft recebem grandes lançamentos.",
        content: "Os assinantes do Xbox Game Pass poderão jogar novos títulos nesta semana.",
        categories: { id: "cat-xbox", name: "Xbox", slug: "xbox" } as any,
        game_metadata: { game_name: "Xbox Game Pass", platforms: ["Xbox Series X|S", "PC"] } as any,
      },
    },
    {
      label: "Notícia sobre NVIDIA GeForce RTX",
      post: {
        id: "post-rtx",
        slug: "nvidia-geforce-rtx-dlss-novidade",
        title: "NVIDIA anuncia melhorias de DLSS para placas GeForce RTX",
        excerpt: "Nova atualização melhora desempenho com ray tracing em GPUs recentes.",
        content: "Usuários de placas GeForce RTX terão ganhos expressivos de FPS.",
        categories: { id: "cat-hw", name: "Hardware", slug: "hardware" } as any,
        game_metadata: { game_name: "GeForce RTX", platforms: ["PC"] } as any,
      },
    },
    {
      label: "Notícia genérica de estúdio / indústria",
      post: {
        id: "post-generic",
        slug: "estudio-anuncia-reestruturacao-global",
        title: "Estúdio veterano anuncia reestruturação interna para próximo ano fiscal",
        excerpt: "Executivo comentou metas para futuros projetos sem revelar títulos.",
        content: "A empresa afirmou que continuará investindo em propriedades intelectuais originais.",
        categories: { id: "cat-geral", name: "Geral", slug: "geral" } as any,
      },
    },
  ];

  for (const s of scenarios) {
    const deal = findBestAffiliateDeal(s.post, pollutedCatalog);
    assert.ok(deal, `Deveria retornar um produto curado para: ${s.label}`);
    assert.equal(
      isCuratedProductEligible(deal),
      true,
      `Produto retornado para "${s.label}" não é elegível: ${deal.title} (${deal.affiliate_url})`
    );
    assert.equal(isAmazonSearchUrl(deal.affiliate_url), false, `Nunca pode retornar /s?k= para ${s.label}`);
    assert.equal(isDirectAmazonProductUrl(deal.affiliate_url), true, `Deve retornar /dp/ direto para ${s.label}`);

    // 4. Multi-slot com excludeIds deve retornar produto distinto e elegível
    const secondary = findBestAffiliateDeal(s.post, pollutedCatalog, { excludeIds: [deal.id] });
    assert.ok(secondary, `Deveria retornar produto secundário para ${s.label}`);
    assert.notEqual(secondary.id, deal.id, `Produto secundário deve ser diferente do principal em ${s.label}`);
    assert.equal(isCuratedProductEligible(secondary), true);
  }
  console.log("  ✅ 3 & 4. findBestAffiliateDeal (6 cenários + multi-slot) retornou 100% links /dp/ elegíveis.");

  // 5. injectAffiliateLinks ignora legado /s?k= e injeta apenas links curados com rel="sponsored nofollow"
  const articleMarkdown =
    "O jogo de plataforma **ASTRO BOT** recebeu elogios por aproveitar o **DualSense** e o poder do **Twine** no desenvolvimento.";
  const injected = injectAffiliateLinks(articleMarkdown, pollutedCatalog, {
    maxLinks: 3,
    postId: "post-123",
  });
  assert.equal(injected.matchedProducts.some((p) => p.id === legacyTwineProduct.id), false);
  assert.equal(injected.matchedProducts.some((p) => p.id === deadPs5Product.id), false);
  assert.ok(injected.linksCount >= 1);
  assert.match(injected.processedContent, /rel="sponsored nofollow"/);
  for (const p of injected.matchedProducts) {
    assert.equal(isCuratedProductEligible(p), true);
  }
  console.log("  ✅ 5. injectAffiliateLinks ignora /s?k= e ASINs mortos e preserva rel='sponsored nofollow'.");

  // 6. buildSafeAmazonSearchUrl força departamento gamer/informática
  const twineSearchUrl = buildSafeAmazonSearchUrl("Twine", "PC");
  assert.match(twineSearchUrl, /i=computers/);
  assert.match(twineSearchUrl, /tag=aigameportal-20/);
  const gameSearchUrl = buildSafeAmazonSearchUrl("Astro Bot", "Jogo");
  assert.match(gameSearchUrl, /i=videogames/);
  assert.match(gameSearchUrl, /tag=aigameportal-20/);
  console.log("  ✅ 6. buildSafeAmazonSearchUrl aplica departamento i=videogames/i=computers e tag oficial.");

  // 7. Featured Sidebar Product nunca retorna ASIN morto
  const sidebarProd = getFeaturedSidebarProduct(pollutedCatalog);
  assert.equal(isCuratedProductEligible(sidebarProd), true);
  assert.notEqual(extractAmazonAsin(sidebarProd.affiliate_url), "B0CL5KNB9M");
  console.log("  ✅ 7. getFeaturedSidebarProduct retorna PS5 curado em estoque.");

  console.log("\n🎉 Todos os testes de curadoria e regras de monetização passaram!");
}

runTests();
