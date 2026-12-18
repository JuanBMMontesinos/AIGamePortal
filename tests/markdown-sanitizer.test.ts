import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  normalizeEscapedMarkdown,
  sanitizePlainSynopsis,
  validateArticleMarkdown,
  validateHubSynopsis,
} from "../lib/utils/markdown-sanitizer";
import { ParsedArticleContent } from "../lib/utils/content-parser";

describe("markdown-sanitizer", () => {
  it("normalizes literal escaped newlines and collapsed tables cleanly", () => {
    const raw =
      "## Fortnite ainda lidera em receitas\\n\\nEstudo recente da Newzoo aponta impacto.\\n\\n## Ficha Técnica Rápida\\n| Dado | Detalhe | | --- | --- | | Jogo | Grand Theft Auto VI | | Plataforma | PS5 e Xbox Series |";

    const fixed = normalizeEscapedMarkdown(raw);
    expect(fixed).not.toContain("\\n");
    expect(fixed).toContain("\n| Jogo | Grand Theft Auto VI |\n| Plataforma | PS5 e Xbox Series |");

    const validation = validateArticleMarkdown(fixed);
    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);

    const html = renderToStaticMarkup(
      React.createElement(ParsedArticleContent, { content: fixed })
    );
    expect(html).not.toContain("\\n");
    expect(html).toContain("<h2");
    expect(html).toContain("<table");
  });

  it("splits paired '## Title ## Body', inline <br>/<p>, and tables without separator row", () => {
    const raw =
      "## Proposta Extrema ## Durante a gravação, Kamiya comentou o plano. <br> ## Ficha Técnica Rápida ## | Item | Detalhe | | Criador | Hideki Kamiya | | Estúdio | Clovers |";

    const fixed = normalizeEscapedMarkdown(raw);
    expect(fixed).toContain("## Proposta Extrema\n\nDurante a gravação");
    expect(fixed).toContain("## Ficha Técnica Rápida\n\n| Item | Detalhe |\n| --- | --- |");

    const validation = validateArticleMarkdown(fixed);
    expect(validation.valid).toBe(true);

    const html = renderToStaticMarkup(
      React.createElement(ParsedArticleContent, { content: fixed })
    );
    const plain = html.replace(/<[^>]+>/g, " ");
    expect(plain).not.toMatch(/(?:^|\s)#{2,6}\s/);
    expect(html).toContain("<table");
  });

  it("splits multiple inline headings on the same line and double-space heading-body", () => {
    const raw =
      "## Primeiro Bloco  O primeiro parágrafo começa após espaço duplo e tem várias frases.  ## Segundo Bloco  Outro parágrafo segue direto ## Terceiro Bloco Final";

    const fixed = normalizeEscapedMarkdown(raw);
    expect(fixed).toContain("## Primeiro Bloco\n\nO primeiro parágrafo");
    expect(fixed).toContain("## Segundo Bloco\n\nOutro parágrafo");
    expect(fixed).toContain("\n\n## Terceiro Bloco Final");
  });

  it("preserves literal \\n inside fenced code blocks", () => {
    const raw =
      "## Exemplo de configuração\\n\\nTexto normal.\n\n```ts\nconst line = \"a\\\\nb\\\\nc\";\n```";

    const fixed = normalizeEscapedMarkdown(raw);
    expect(fixed).toContain("const line = \"a\\\\nb\\\\nc\";");
    expect(fixed).toContain("## Exemplo de configuração\n\nTexto normal.");
  });

  it("approves clean articles with long GFM tables and bullet lists without runaway_sentence false positives", () => {
    const tableRows = [
      ["Resolucao nativa", "4K dinamico com reconstrucao temporal no modo qualidade"],
      ["Taxa de quadros", "60 quadros por segundo estaveis em combates intensos"],
      ["Modo desempenho", "120 Hz com reducao adaptativa de sombras dinamicas"],
      ["Armazenamento", "84 GB livres requeridos no SSD interno NVMe"],
      ["Multiplayer online", "Suporte completo para ate 16 jogadores com crossplay"],
      ["Campanha solo", "Cerca de 35 horas estimadas para missoes principais"],
      ["Audio espacial", "Mixagem tridimensional compativel com Tempest e Dolby"],
      ["Idiomas de texto", "Menus e legendas localizadas em portugues do Brasil"],
      ["Dublagem oficial", "Vozes gravadas em estudio para protagonista e elenco"],
      ["Acessibilidade", "Remapeamento integral de botoes e filtros daltonismo"],
      ["Modo foto", "Lentes virtuais, profundidade de campo e filtros HDR"],
      ["Salvamento em nuvem", "Sincronizacao automatica entre console e PC"],
      ["Classificacao etaria", "Recomendado para maiores de 16 anos por violencia"],
      ["Motor grafico", "Unreal Engine 5 com Lumen ativo em exteriores"],
      ["Controle haptico", "Gatilhos adaptaveis simulando recuo de armas"],
      ["Suporte offline", "Historia completa acessivel sem conexao ativa"],
      ["Expansoes futuras", "Dois capitulos adicionais previstos para o proximo ano"],
      ["Trilha sonora", "Mais de 40 faixas orquestrais originais compostas para o titulo"],
    ];
    const longRowEntries = tableRows
      .map(([k, v]) => `| ${k} | ${v} |`)
      .join("\n");

    const bulletNotes = [
      "Ajuste fino na curva de aceleracao analogica durante miras de precisao em longas distancias",
      "Novo sistema climatico altera aderencia de veiculos em pistas encharcadas por chuva forte",
      "Inimigos flanqueiam coberturas destruidas quando perdem linha de visao direta do jogador",
      "Economia de melhoria de armaduras agora recompensa exploracao vertical em ruinas antigas",
      "Menu radial redesenhado facilita troca rapida de consumiveis no meio dos chefes principais",
      "Mapas subterraneos ganharam marcadores opcionais configuraveis pelo jogador no HUD minimalista",
      "Desempenho em cidades densas recebeu otimizacoes no carregamento assincrono de texturas pesadas",
      "Tutorial inicial pode ser pulado integralmente por veteranos logo na primeira abertura do save",
      "Trilha adaptativa transiciona perfeitamente entre momentos furtivos e arenas com chefes colossais",
      "Desafios semanais opcionais oferecem cosmeticos exclusivos sem microtransacoes pagas adicionais",
      "Modo New Game Plus preserva habilidades desbloqueadas e introduce variantes de inimigos raros",
      "Temporizadores de recarga exibem indicadores visuais claros no centro opcional da retícula tatica",
      "Servidores dedicados sul-americanos reduzem latencia media abaixo de 30 milissegundos em testes",
      "Opcao para desligar desfoque de movimento e granulacao cinematografica fica disponivel desde o inicio",
    ];
    const longList = bulletNotes.map((line) => `- ${line}`).join("\n");

    const clean = `## Resumo Tecnico\n\nA atualizacao trouxe mudancas equilibradas para o jogo.\n\n| Item | Detalhe |\n| --- | --- |\n${longRowEntries}\n\n## Lista de Ajustes\n\n${longList}\n`;

    const check = validateArticleMarkdown(clean);
    expect(check.issues).not.toContain("runaway_sentence");
    expect(check.valid).toBe(true);
    expect(check.issues).toEqual([]);
  });

  it("sanitizes hub synopses to plain text and truncates on sentence/word boundaries", () => {
    const messy =
      "## Sobre o Jogo\\n\\n**Halo: Campaign Evolved** é um projeto com [link](https://example.com) e foco em ação tática no universo clássico.";
    const clean = sanitizePlainSynopsis(messy, 120);

    expect(clean).not.toContain("##");
    expect(clean).not.toContain("**");
    expect(clean).not.toContain("\\n");
    expect(clean).not.toContain("https://example.com");
    expect(clean.length).toBeLessThanOrEqual(121);
  });

  it("flags looping, markdown-leaking, and runaway hub synopses via validateHubSynopsis", () => {
    const healthy =
      "Saros é um título de ação em terceira pessoa ambientado em um planeta hostil marcado por eclipses cíclicos. A cada ciclo, o jogador adapta seu arsenal para enfrentar inimigos implacáveis e desvendar segredos da colônia perdida.";
    expect(validateHubSynopsis(healthy).valid).toBe(true);

    const looping = Array.from(
      { length: 12 },
      () => "Saros apresenta combate intenso em um planeta hostil e misterioso."
    ).join(" ");
    const loopRes = validateHubSynopsis(looping);
    expect(loopRes.valid).toBe(false);
    expect(loopRes.reasons).toContain("repetitive_ngram_loop");

    const markdownLeak =
      "Título com **negrito** e \\n\\n literal vazando para o sidebar da página do artigo.";
    const mdRes = validateHubSynopsis(markdownLeak);
    expect(mdRes.valid).toBe(false);
    expect(mdRes.reasons).toContain("literal_escaped_newline");
    expect(mdRes.reasons).toContain("raw_markdown_syntax");
  });
});
