import { GoogleGenAI } from "@google/genai";

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface FillerRegion {
  startMs: number;
  endMs: number;
  word: string;
}

const SYSTEM_PROMPT = `You are a professional video editor cleaning up speech. You will be given a transcript with word-level timing data.
Your job is to identify ALL filler sounds, filler words, and verbal padding that should be removed. Be aggressive but preserve words that carry real meaning.

Remove these when used as verbal clutter:
- Filler sounds: uh, uhh, um, umm, er, erm, hmm, ah, ahh, mm-hmm
- Sentence-starter padding: "so", "well", "okay", "alright", "right", "yeah", "now" when they are just throat-clearing
- Empty intensifiers: "basically", "literally", "actually", "honestly", "seriously", "frankly", "really" when used as filler
- Hedging fillers: "kind of", "sort of", "like", "you know", "I mean", "I guess", "I suppose" when they add no meaning
- Repeated words that are immediate stutters (e.g. "the the the", "that's that's", "feedback, feedback")
- Trailing filler words at the end of a sentence (e.g. "yeah, that's basically", "or whatever", "you know what I mean")
- Stray transitional words that serve no purpose

Keep these:
- Words that carry semantic meaning, even if they are on the filler list
- Comparisons, verbs, genuine affirmations, and real connectors
- "I mean" when it clarifies something important (e.g. "I mean it")
- "like" when it means similar to or enjoying something
- "well" when it signals a contrast or exception
- "so" when it introduces a real conclusion or cause-effect

Return ONLY a valid JSON array. Each item must have:
- startMs: number (milliseconds)
- endMs: number (milliseconds)
- word: string (the filler word/phrase)

Example: [{"startMs": 1200, "endMs": 1500, "word": "um"}, ...]
If nothing should be removed, return: []`;

/**
 * Pure function — no NestJS, no side effects.
 * Uses Gemini to contextually detect filler words/sounds.
 * Unlike a static list, it understands "I mean it" ≠ filler.
 * Callable from HTTP handler, Director agent, or LangGraph node.
 */
export async function detectFillerRegions(
  words: WordTiming[],
  geminiApiKey: string,
): Promise<FillerRegion[]> {
  if (words.length === 0) return [];
  const maxEndMs = Math.max(...words.map((w) => w.endMs));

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

  let regions: FillerRegion[] = [];
  try {
    regions = JSON.parse(raw);
  } catch {
    throw new Error(`Failed to parse Gemini response as JSON: ${raw}`);
  }

  if (!Array.isArray(regions)) return [];

  const valid = regions
    .filter(
      (r) =>
        typeof r.startMs === "number" &&
        typeof r.endMs === "number" &&
        r.endMs > r.startMs &&
        r.startMs < maxEndMs,
    )
    .map((r) => ({ ...r, endMs: Math.min(r.endMs, maxEndMs) }));

  // Merge adjacent regions within 100ms of each other
  if (valid.length === 0) return [];
  valid.sort((a, b) => a.startMs - b.startMs);

  const merged: FillerRegion[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i++) {
    const last = merged[merged.length - 1];
    if (valid[i].startMs - last.endMs <= 100) {
      last.endMs = valid[i].endMs;
      last.word = `${last.word} ${valid[i].word}`;
    } else {
      merged.push({ ...valid[i] });
    }
  }

  return merged;
}
