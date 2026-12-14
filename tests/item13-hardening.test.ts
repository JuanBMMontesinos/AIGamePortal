import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { revalidatePathMock, revalidateTagMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
  revalidateTagMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
  revalidateTag: revalidateTagMock,
}));

import { POST as revalidatePost } from "@/app/api/revalidate/route";
import { enforceAdminApiGuard, ADMIN_SECURITY_HEADERS } from "@/lib/utils/admin-auth";
import {
  createAffiliateProductAdmin,
  updateAffiliateProductAdmin,
} from "@/lib/data/affiliates";

describe("Item 13 - Endurecimento de Revalidate, Guard Admin e Image URL de Afiliados", () => {
  const prevEnv: Record<string, string | undefined> = {};
  const keysToPreserve = ["REVALIDATE_SECRET", "REVALIDATION_SECRET", "ADMIN_SECRET_KEY"];

  beforeEach(() => {
    revalidatePathMock.mockReset();
    revalidateTagMock.mockReset();
    for (const key of keysToPreserve) {
      prevEnv[key] = process.env[key];
    }
  });

  afterEach(() => {
    for (const key of keysToPreserve) {
      if (prevEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prevEnv[key];
      }
    }
  });

  describe("/api/revalidate", () => {
    it("rejeita ?secret= na query string mesmo com o segredo correto e retorna HTTP 401", async () => {
      process.env.REVALIDATE_SECRET = "super-revalidate-secret-123";

      const req = new NextRequest(
        "http://localhost:3000/api/revalidate?secret=super-revalidate-secret-123&path=/",
        {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.10" },
        }
      );

      const res = await revalidatePost(req);
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.revalidated).toBe(false);
      expect(revalidatePathMock).not.toHaveBeenCalled();
    });

    it("aceita x-revalidate-secret e revalida artigo, home, sitemaps, categoria e hub", async () => {
      process.env.REVALIDATE_SECRET = "super-revalidate-secret-123";

      const req = new NextRequest("http://localhost:3000/api/revalidate", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-revalidate-secret": "super-revalidate-secret-123",
          "x-forwarded-for": "198.51.100.11",
        },
        body: JSON.stringify({
          slug: "test-post",
          categorySlug: "pc-gaming",
          hubSlug: "gta-6",
        }),
      });

      const res = await revalidatePost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.revalidated).toBe(true);
      expect(data.paths).toEqual(
        expect.arrayContaining([
          "/noticias/test-post",
          "/",
          "/sitemap.xml",
          "/news-sitemap.xml",
          "/feed.xml",
          "/categoria/pc-gaming",
          "/jogos/gta-6",
          "/jogos",
        ])
      );
    });

    it("aceita Authorization: Bearer válido e retorna HTTP 200", async () => {
      process.env.REVALIDATE_SECRET = "super-revalidate-secret-123";

      const req = new NextRequest("http://localhost:3000/api/revalidate?path=/jogos", {
        method: "POST",
        headers: {
          authorization: "Bearer super-revalidate-secret-123",
          "x-forwarded-for": "198.51.100.12",
        },
      });

      const res = await revalidatePost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.revalidated).toBe(true);
      expect(revalidatePathMock).toHaveBeenCalledWith("/jogos");
    });
  });

  describe("Validação estrita de image_url em afiliados", () => {
    it("rejeita javascript:, data:, IP privado e domínio não autorizado em create e update", async () => {
      const invalidImages = [
        "javascript:alert(1)",
        "data:image/png;base64,iVBORw0KGgo=",
        "http://127.0.0.1/img.jpg",
        "https://evil.example/img.jpg",
      ];

      for (const badImage of invalidImages) {
        const created = await createAffiliateProductAdmin({
          title: "Controle DualSense",
          category: "Acessório",
          keywords: ["dualsense"],
          store_name: "Amazon Brasil",
          affiliate_url: "B0FPGF9J2J",
          image_url: badImage,
        });

        expect(created.success).toBe(false);
        expect(created.error).toBeTruthy();
      }

      const validCreated = await createAffiliateProductAdmin({
        title: "Controle DualSense Midnight Black",
        category: "Acessório",
        keywords: ["dualsense"],
        store_name: "Amazon Brasil",
        affiliate_url: "B0FPGF9J2J",
        image_url: "https://m.media-amazon.com/images/I/71WCygaQDAL._AC_SX679_.jpg",
      });

      expect(validCreated.success).toBe(true);
      expect(validCreated.product?.id).toBeTruthy();

      for (const badImage of invalidImages) {
        const updated = await updateAffiliateProductAdmin(validCreated.product!.id, {
          title: "Controle DualSense Midnight Black",
          category: "Acessório",
          keywords: ["dualsense"],
          store_name: "Amazon Brasil",
          affiliate_url: "B0FPGF9J2J",
          image_url: badImage,
        });

        expect(updated.success).toBe(false);
        expect(updated.error).toBeTruthy();
      }
    });
  });

  describe("enforceAdminApiGuard (autenticação + rate limit + no-store)", () => {
    it("retorna 401 com Cache-Control privado sem credencial e aplica rate limit por IP/prefixo", async () => {
      process.env.ADMIN_SECRET_KEY = "unit-test-admin-secret-xyz";
      const ip = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
      const prefix = `vitest_admin_guard_${Date.now()}`;

      const unauthReq = new NextRequest("http://localhost:3000/api/admin/affiliates", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
      });

      const unauthRes = await enforceAdminApiGuard(unauthReq, {
        rateLimit: { limit: 2, windowSeconds: 60, prefix },
      });

      expect(unauthRes).not.toBeNull();
      expect(unauthRes?.status).toBe(401);
      expect(unauthRes?.headers.get("Cache-Control")).toBe(
        ADMIN_SECURITY_HEADERS["Cache-Control"]
      );

      const authReq = new NextRequest("http://localhost:3000/api/admin/affiliates", {
        method: "POST",
        headers: {
          "x-forwarded-for": ip,
          "x-admin-key": "unit-test-admin-secret-xyz",
        },
      });

      const okRes = await enforceAdminApiGuard(authReq, {
        rateLimit: { limit: 2, windowSeconds: 60, prefix },
      });
      expect(okRes).toBeNull();

      const blockedRes = await enforceAdminApiGuard(authReq, {
        rateLimit: { limit: 2, windowSeconds: 60, prefix },
      });
      expect(blockedRes).not.toBeNull();
      expect(blockedRes?.status).toBe(429);
      expect(blockedRes?.headers.get("Cache-Control")).toBe(
        ADMIN_SECURITY_HEADERS["Cache-Control"]
      );
    });
  });
});
