import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TwelveLabs, TwelvelabsApi } from "twelvelabs-js";

type PegasusModel = TwelvelabsApi.AnalyzeRequestModelName;

/**
 * Structured visual description of a scene, matching the shape produced by the
 * default Gemini analyzer in {@link AssetIndexerService} so the two backends are
 * interchangeable when building the asset visual timeline.
 */
export interface SceneAnalysis {
  description: string;
  objects: string[];
  topics: string[];
  keywords: string[];
}

const ANALYSIS_PROMPT = `Analyze this segment of a video.

Describe:
1. What is happening visually - actions, setting, composition, lighting, mood
2. Key objects, people, or entities visible
3. High-level topics or themes
4. Any text visible on screen
5. Important keywords that describe this segment

Return a JSON object with this exact shape:
{
  "description": "detailed visual description",
  "objects": ["object1", "object2"],
  "topics": ["topic1", "topic2"],
  "keywords": ["keyword1", "keyword2"]
}`;

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    description: { type: "string" },
    objects: { type: "array", items: { type: "string" } },
    topics: { type: "array", items: { type: "string" } },
    keywords: { type: "array", items: { type: "string" } },
  },
  required: ["description"],
} as const;

/**
 * Optional footage-analysis backend powered by TwelveLabs Pegasus.
 *
 * Pegasus is a native video-understanding model: instead of sampling keyframes
 * and describing them with a multimodal image model, it reasons over the actual
 * footage (motion, audio context, on-screen text) for a single scene window.
 *
 * This service is fully opt-in. It is only used when `TWELVELABS_API_KEY` is set
 * and `VISUAL_ANALYZER=twelvelabs`; otherwise the default Gemini keyframe
 * analyzer is used and this service stays dormant. Get a free API key with a
 * generous free tier at https://twelvelabs.io.
 */
@Injectable()
export class PegasusAnalyzerService {
  private readonly logger = new Logger(PegasusAnalyzerService.name);
  private readonly apiKey?: string;
  private readonly model: PegasusModel;
  private client?: TwelveLabs;

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.get<string>("TWELVELABS_API_KEY");
    const configured = this.configService.get<string>("TWELVELABS_PEGASUS_MODEL");
    this.model = configured === "pegasus1.2" ? "pegasus1.2" : "pegasus1.5";
  }

  /**
   * True when the operator has both provided a key and selected TwelveLabs as
   * the visual analyzer. Callers should fall back to the default backend when
   * this returns false.
   */
  isEnabled(): boolean {
    return (
      Boolean(this.apiKey) && this.configService.get<string>("VISUAL_ANALYZER") === "twelvelabs"
    );
  }

  private getClient(): TwelveLabs {
    if (!this.apiKey) {
      throw new Error("TWELVELABS_API_KEY is not configured");
    }
    if (!this.client) {
      this.client = new TwelveLabs({ apiKey: this.apiKey });
    }
    return this.client;
  }

  /**
   * Analyze a single scene window of a publicly accessible video with Pegasus
   * and return a structured visual description.
   *
   * @param videoUrl  Direct link to the raw media file (e.g. an R2 asset URL).
   * @param startSec  Scene start, in seconds from the start of the video.
   * @param endSec    Scene end, in seconds. The window must be at least 4s for
   *                  Pegasus 1.5; shorter windows are widened automatically.
   */
  async analyzeScene(videoUrl: string, startSec: number, endSec: number): Promise<SceneAnalysis> {
    // Pegasus 1.5 requires the analysis window to be >= 4 seconds.
    const safeEnd = endSec - startSec < 4 ? startSec + 4 : endSec;

    const response = await this.getClient().analyze({
      modelName: this.model,
      video: { type: "url", url: videoUrl },
      prompt: ANALYSIS_PROMPT,
      startTime: startSec,
      endTime: safeEnd,
      responseFormat: { type: "json_schema", jsonSchema: RESPONSE_SCHEMA },
      maxTokens: 1024,
    });

    const raw = response.data ?? "";
    return this.parse(raw);
  }

  /** Parse Pegasus output into the canonical scene shape, tolerating stray markdown. */
  private parse(raw: string): SceneAnalysis {
    let parsed: Partial<SceneAnalysis> = {};
    try {
      const cleaned = raw
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      this.logger.warn("Pegasus returned non-JSON output; using raw text as description.");
      parsed = { description: raw.slice(0, 500) };
    }

    return {
      description: parsed.description || "No description",
      objects: Array.isArray(parsed.objects) ? parsed.objects : [],
      topics: Array.isArray(parsed.topics) ? parsed.topics : [],
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    };
  }
}
