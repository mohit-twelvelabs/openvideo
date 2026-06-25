import "reflect-metadata";
import { ConfigService } from "@nestjs/config";
import { describe, it, expect, vi } from "vitest";
import { PegasusAnalyzerService } from "./pegasus-analyzer.service";

const makeConfig = (values: Record<string, string | undefined>): ConfigService =>
  ({
    get: vi.fn((key: string) => values[key]),
  }) as unknown as ConfigService;

describe("PegasusAnalyzerService", () => {
  describe("isEnabled (no network)", () => {
    it("is disabled when no API key is set", () => {
      const svc = new PegasusAnalyzerService(makeConfig({ VISUAL_ANALYZER: "twelvelabs" }));
      expect(svc.isEnabled()).toBe(false);
    });

    it("is disabled when VISUAL_ANALYZER is not 'twelvelabs'", () => {
      const svc = new PegasusAnalyzerService(makeConfig({ TWELVELABS_API_KEY: "tlk_test" }));
      expect(svc.isEnabled()).toBe(false);
    });

    it("is enabled when both key and analyzer selection are present", () => {
      const svc = new PegasusAnalyzerService(
        makeConfig({ TWELVELABS_API_KEY: "tlk_test", VISUAL_ANALYZER: "twelvelabs" }),
      );
      expect(svc.isEnabled()).toBe(true);
    });
  });

  describe("response parsing (no network)", () => {
    const svc = new PegasusAnalyzerService(makeConfig({ TWELVELABS_API_KEY: "tlk_test" }));

    it("parses well-formed JSON into the canonical scene shape", () => {
      const result = (svc as any).parse(
        '{"description":"a forest","objects":["tree"],"topics":["nature"],"keywords":["green"]}',
      );
      expect(result).toEqual({
        description: "a forest",
        objects: ["tree"],
        topics: ["nature"],
        keywords: ["green"],
      });
    });

    it("strips markdown code fences before parsing", () => {
      const result = (svc as any).parse('```json\n{"description":"hi"}\n```');
      expect(result.description).toBe("hi");
      expect(result.objects).toEqual([]);
    });

    it("falls back to raw text when output is not JSON", () => {
      const result = (svc as any).parse("not json at all");
      expect(result.description).toBe("not json at all");
      expect(result.objects).toEqual([]);
      expect(result.topics).toEqual([]);
      expect(result.keywords).toEqual([]);
    });
  });

  // Live wiring check — skipped automatically unless TWELVELABS_API_KEY is set.
  // Pegasus reads the actual footage, so this exercises the real analyze call.
  const live = process.env.TWELVELABS_API_KEY ? it : it.skip;
  live(
    "analyzes a public sample video and returns a structured scene description",
    async () => {
      const svc = new PegasusAnalyzerService(
        makeConfig({
          TWELVELABS_API_KEY: process.env.TWELVELABS_API_KEY,
          VISUAL_ANALYZER: "twelvelabs",
        }),
      );
      const result = await svc.analyzeScene(
        "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4",
        0,
        10,
      );
      expect(typeof result.description).toBe("string");
      expect(result.description.length).toBeGreaterThan(0);
      expect(Array.isArray(result.objects)).toBe(true);
    },
    120_000,
  );
});
