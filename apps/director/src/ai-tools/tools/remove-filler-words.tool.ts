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

const SYSTEM_PROMPT = `You are a professional video editor. You will be given a transcript with word-level timing data.
Your job is to identify filler sounds and words that should be removed — but ONLY when they are used as verbal clutter, not when they carry meaning.

Remove:
- Filler sounds: uh, uhh, um, umm, er, hmm, ah, ahh
- Filler phrases used as padding (NOT when they carry meaning):
  - "you know" when used as a verbal tic, not as a genuine question
  - "i mean" when used as a filler restart, NOT when it introduces a genuine clarification (e.g. "I mean it" or "I mean, the reason is...")
  - "like" when used as a filler, NOT as a comparison ("it was like a dream")
  - "kind of", "sort of" when used as hedges with no meaning
  - "basically", "literally", "actually", "honestly" when used as empty intensifiers
  - "right", "okay" when used as filler between sentences, not as responses or affirmations

Do NOT remove:
- Any word that carries semantic meaning in context
- Natural short pauses or sentence connectors that aid comprehension
- Words that are part of a genuine sentence even if the word is on the filler list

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
