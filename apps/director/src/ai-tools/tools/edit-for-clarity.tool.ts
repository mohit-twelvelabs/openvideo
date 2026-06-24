import { GoogleGenAI } from "@google/genai";
import { WordTiming } from "./remove-filler-words.tool";

export interface CutRegion {
  startMs: number;
  endMs: number;
  reason: string;
}

const SYSTEM_PROMPT = `You are a professional video editor. You will be given a transcript with word-level timing data.
Your job is to identify segments that should be cut to make the video clearer and more concise.

Cut the following:
- Filler words and sounds (uh, um, er, hmm, like, basically, you know, etc.)
- Sentence restarts and false starts ("I was going to — I mean what I meant was...")
- Repetitive phrases that say the same thing twice (e.g. "customer feedback, feedback from customers...")
- Obvious digressions that don't add value to the main point
- Rambling tangents that drift off topic
- Long awkward pauses that break the flow
- Trailing filler sentences at the end of a thought (e.g. "yeah, that's basically what I wanted to say")

For example, in a sentence like "Okay, so, um, what I wanted to talk about today is customer feedback. Customer feedback, feedback from customers, is really important because...", you should cut:
- "Okay, so, um"
- "feedback, feedback from customers," so only one "customer feedback" remains
- The trailing sentence "Uh, yeah, that's, that's basically what I wanted to say"

Important: When a phrase is repeated, include the redundant portion in the cut region. Do not leave behind awkward fragments like "the is that" or half-sentences.

Do NOT cut:
- Deliberate pauses for emphasis
- Content that is part of the main message even if imperfectly worded
- Short natural pauses between sentences

Return ONLY a valid JSON array of cut regions. Each item must have:
- startMs: number (milliseconds from start of audio)
- endMs: number (milliseconds from start of audio)
- reason: string (brief label, e.g. "filler", "restart", "repetition", "digression", "ramble")

Example: [{"startMs": 1200, "endMs": 1800, "reason": "filler"}, ...]

If there is nothing to cut, return an empty array: []`;

/**
 * Pure function — no NestJS deps.
 * Sends transcript to Gemini and returns a list of time regions to cut.
 * Callable from HTTP handler, Director agent, or LangGraph node.
 */
export async function detectClarityRegions(
  words: WordTiming[],
  geminiApiKey: string,
): Promise<CutRegion[]> {
  if (words.length === 0) return [];
  const maxEndMs = Math.max(...words.map((w) => w.endMs));

  // Build a compact transcript string with timing for the LLM
  const transcriptLines = words.map((w) => `[${w.startMs}-${w.endMs}ms] ${w.word}`).join(" ");

  const prompt = `${SYSTEM_PROMPT}\n\nTranscript:\n${transcriptLines}`;

  const ai = new GoogleGenAI({ apiKey: geminiApiKey });

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  });

  const raw = response.text ?? "[]";

  let regions: CutRegion[] = [];
  try {
    regions = JSON.parse(raw);
  } catch {
    throw new Error(`Failed to parse Gemini response as JSON: ${raw}`);
  }

  if (!Array.isArray(regions)) return [];

  // Validate, clamp to actual transcript duration, and filter malformed entries
  const valid = regions
    .filter(
      (r) =>
        typeof r.startMs === "number" &&
        typeof r.endMs === "number" &&
        r.endMs > r.startMs &&
        r.startMs < maxEndMs,
    )
    .map((r) => ({ ...r, endMs: Math.min(r.endMs, maxEndMs) }));

  // Merge adjacent regions within 150ms of each other
  if (valid.length === 0) return [];
  valid.sort((a, b) => a.startMs - b.startMs);

  const merged: CutRegion[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i++) {
    const last = merged[merged.length - 1];
    if (valid[i].startMs - last.endMs <= 150) {
      last.endMs = valid[i].endMs;
    } else {
      merged.push({ ...valid[i] });
    }
  }

  return merged;
}
