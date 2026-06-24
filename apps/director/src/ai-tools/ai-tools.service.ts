import { Injectable, Logger, NotFoundException, BadRequestException } from "@nestjs/common";
import { getDB, schema, eq } from "@openvideo/db";
import { Patch, Command } from "@openvideo/core";
import { nanoid } from "nanoid";
import { CoreRegistryService } from "../core/core-registry.service";
import { BroadcastService } from "../broadcast/broadcast.service";
import { AiToolInput, AiToolResult } from "./ai-tools.types";
import { detectFillerRegions, WordTiming } from "./tools/remove-filler-words.tool";
import { detectClarityRegions } from "./tools/edit-for-clarity.tool";

const db = getDB();

@Injectable()
export class AiToolsService {
  private readonly logger = new Logger(AiToolsService.name);

  constructor(
    private coreRegistry: CoreRegistryService,
    private broadcastService: BroadcastService,
  ) {}

  /**
   * Main entry point — callable from:
   *   - HTTP controller (REST API / public API)
   *   - Director agent executor
   *   - LangGraph node (import service and call directly)
   *
   * Returns patches so callers can inspect, log, or forward them.
   * Broadcasting to WebSocket clients is optional (pass broadcast=false for internal calls).
   */
  async run(
    toolId: string,
    input: AiToolInput,
    options: { broadcast?: boolean } = { broadcast: true },
  ): Promise<AiToolResult> {
    this.logger.log(`Running AI tool: ${toolId} on project ${input.projectId}`);

    // Sync server core to client state before running
    if (input.snapshot) {
      const core = await this.coreRegistry.get(input.projectId);
      core.reset(input.snapshot as any);
      this.logger.log(`Reset ServerCore from client snapshot for project ${input.projectId}`);
    }

    let patches: Patch[];

    switch (toolId) {
      case "remove-filler-words":
        patches = await this.runRemoveFillerWords(input);
        break;
      case "edit-for-clarity":
        patches = await this.runEditForClarity(input);
        break;
      default:
        throw new BadRequestException(`Unknown AI tool: ${toolId}`);
    }

    if (options.broadcast !== false && patches.length > 0) {
      this.broadcastService.broadcast(input.projectId, {
        type: "patch",
        patches,
      } as any);
    }

    return {
      toolId,
      projectId: input.projectId,
      patches,
      commandsApplied: patches.length,
    };
  }

  // ---------------------------------------------------------------------------
  // Tool implementations
  // ---------------------------------------------------------------------------

  private async runEditForClarity(input: AiToolInput): Promise<Patch[]> {
    const { projectId, assetId, clipId, url } = input;

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      throw new Error("GEMINI_API_KEY not configured");
    }

    const words = await this.loadTranscript(projectId, assetId, clipId, url);
    if (words.length === 0) {
      this.logger.warn("No transcript words found — nothing to edit");
      return [];
    }

    const cutRegions = await detectClarityRegions(words, geminiKey);
    this.logger.log(`Gemini identified ${cutRegions.length} region(s) to cut for clarity`);

    if (cutRegions.length === 0) return [];

    // Reuse the same sequential cut executor as remove-filler-words
    return this.executeCuts(projectId, cutRegions);
  }

  private async runRemoveFillerWords(input: AiToolInput): Promise<Patch[]> {
    const { projectId, assetId, clipId, url } = input;

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      throw new Error("GEMINI_API_KEY not configured");
    }

    const words = await this.loadTranscript(projectId, assetId, clipId, url);
    if (words.length === 0) {
      this.logger.warn("No transcript words found — nothing to remove");
      return [];
    }

    const fillerRegions = await detectFillerRegions(words, geminiKey);
    this.logger.log(`Found ${fillerRegions.length} filler region(s) in transcript`);

    if (fillerRegions.length === 0) return [];

    return this.executeCuts(projectId, fillerRegions);
  }

  /**
   * Shared sequential cut executor used by remove-filler-words, edit-for-clarity,
   * and any future tool that produces a list of { startMs, endMs } regions to remove.
   */
  private async executeCuts(
    projectId: string,
    regions: Array<{ startMs: number; endMs: number }>,
  ): Promise<Patch[]> {
    const core = await this.coreRegistry.get(projectId);
    const allPatches: Patch[] = [];

    const unsubscribe = core.onPatch((patches) => {
      allPatches.push(...patches);
    });

    this.logger.log(`executeCuts: applying ${regions.length} cut region(s)`);

    try {
      for (const region of regions) {
        const regionStartUs = region.startMs * 1000;
        const regionEndUs = region.endMs * 1000;

        const currentSnapshot = core.getSnapshot();
        const matchingClip = this.findClipAtAssetTime(currentSnapshot, regionStartUs, regionEndUs);

        if (!matchingClip) {
          this.logger.warn(
            `No clip matched region [${region.startMs}-${region.endMs}ms] (${regionStartUs}-${regionEndUs}µs)`,
          );
          continue;
        }

        const { clipId, timelineStartUs, timelineEndUs, clipDisplayFrom, clipDisplayTo } =
          matchingClip;

        const cutStart = Math.round(timelineStartUs);
        const cutEnd = Math.round(timelineEndUs);
        const gapUs = cutEnd - cutStart;
        if (gapUs < 50_000) continue;

        const atStart = cutStart <= clipDisplayFrom + 1000;
        const atEnd = cutEnd >= clipDisplayTo - 1000;

        // The clip whose left edge is the cut start. After isolating the left
        // boundary, this is the fragment we ultimately remove.
        let cutClipId = clipId;

        // Step 1: isolate the left boundary (only if the cut starts mid-clip).
        if (!atStart) {
          core.execute({
            id: nanoid(),
            type: "clip.split",
            payload: { id: clipId, time: cutStart },
            meta: { source: "agent" },
          });
          const rightId = this.findClipStartingAt(core.getSnapshot(), cutStart, clipId);
          if (!rightId) continue;
          cutClipId = rightId;
        }

        // Step 2: isolate the right boundary (only if the cut ends mid-clip).
        // The clip to shift left afterward is whatever follows the cut.
        let shiftFromClipId: string | null = null;
        if (!atEnd) {
          core.execute({
            id: nanoid(),
            type: "clip.split",
            payload: { id: cutClipId, time: cutEnd },
            meta: { source: "agent" },
          });
          shiftFromClipId = this.findClipStartingAt(core.getSnapshot(), cutEnd, cutClipId);
        } else {
          // Cut runs to the clip end — the clip to shift is the next one on the track.
          shiftFromClipId = this.findNextClipOnTrack(core.getSnapshot(), cutClipId);
        }

        // Step 3: remove the isolated cut fragment.
        const snapshotBeforeRemove = core.getSnapshot();
        core.execute({
          id: nanoid(),
          type: "clip.remove",
          payload: { ids: [cutClipId] },
          meta: { source: "agent" },
        });

        // Step 4: close the gap by shifting subsequent clips left.
        if (shiftFromClipId) {
          this.shiftClipsLeft(core, shiftFromClipId, gapUs, snapshotBeforeRemove);
        }
      }
    } finally {
      unsubscribe();
    }

    await this.coreRegistry.persist(projectId);
    return allPatches;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Finds the clip whose asset-time window contains the given region.
   * Returns the clip ID and the region converted to timeline-time.
   */
  private findClipAtAssetTime(
    snapshot: any,
    regionStartUs: number,
    regionEndUs: number,
  ): {
    clipId: string;
    timelineStartUs: number;
    timelineEndUs: number;
    clipDisplayFrom: number;
    clipDisplayTo: number;
  } | null {
    // If a cut boundary lands within this distance of a clip edge, snap to the
    // edge so we don't leave behind tiny lead-in/trailing silence fragments.
    const SNAP_US = 300_000; // 300ms

    for (const [clipId, clip] of Object.entries<any>(snapshot.clips)) {
      const timing = clip.timing;
      if (!timing?.display) continue;
      const clipType = (clip.type ?? "").toLowerCase();
      if (clipType !== "video" && clipType !== "audio") continue;

      const trimFrom = timing.trim?.from ?? 0;
      const displayFrom = timing.display.from;
      const displayTo = timing.display.to;
      const playbackRate = timing.playbackRate ?? 1;

      let timelineStartUs = displayFrom + (regionStartUs - trimFrom) / playbackRate;
      let timelineEndUs = displayFrom + (regionEndUs - trimFrom) / playbackRate;

      if (timelineStartUs >= displayTo || timelineEndUs <= displayFrom) {
        continue;
      }

      // Clamp to clip bounds
      timelineStartUs = Math.max(timelineStartUs, displayFrom);
      timelineEndUs = Math.min(timelineEndUs, displayTo);

      // Snap to clip edges to absorb tiny silences
      if (timelineStartUs - displayFrom <= SNAP_US) {
        timelineStartUs = displayFrom;
      }
      if (displayTo - timelineEndUs <= SNAP_US) {
        timelineEndUs = displayTo;
      }

      return {
        clipId,
        timelineStartUs,
        timelineEndUs,
        clipDisplayFrom: displayFrom,
        clipDisplayTo: displayTo,
      };
    }
    return null;
  }

  /**
   * After a split at `splitTime`, finds the new clip that starts at that position.
   * Excludes the original clip ID (which is now the left part).
   */
  private findClipStartingAt(
    snapshot: any,
    splitTime: number,
    excludeClipId: string,
  ): string | null {
    for (const [clipId, clip] of Object.entries<any>(snapshot.clips)) {
      if (clipId === excludeClipId) continue;
      const from = clip.timing?.display?.from;
      if (from !== undefined && Math.abs(from - splitTime) < 1000) {
        return clipId;
      }
    }
    return null;
  }

  /**
   * Returns the ID of the clip immediately following `clipId` on its track,
   * or null if it is the last clip.
   */
  private findNextClipOnTrack(snapshot: any, clipId: string): string | null {
    const track = snapshot.tracks.find((t: any) => t.clipIds.includes(clipId));
    if (!track) return null;
    const idx = track.clipIds.indexOf(clipId);
    return track.clipIds[idx + 1] ?? null;
  }

  /**
   * Shifts a clip and all subsequent clips on the same track left by `gapUs`.
   * This closes the visual gap left by the removed filler fragment.
   */
  private shiftClipsLeft(core: any, startClipId: string, gapUs: number, snapshot: any): void {
    // Find the track containing the start clip
    const track = snapshot.tracks.find((t: any) => t.clipIds.includes(startClipId));
    if (!track) return;

    // Get all clips from this clip onward in track order
    const startIdx = track.clipIds.indexOf(startClipId);
    const clipIdsToShift: string[] = track.clipIds.slice(startIdx);

    for (const clipId of clipIdsToShift) {
      const clip = snapshot.clips[clipId];
      if (!clip?.timing?.display) continue;

      const shiftCmd: Command = {
        id: nanoid(),
        type: "clip.update",
        payload: {
          id: clipId,
          updates: {
            timing: {
              display: {
                from: clip.timing.display.from - gapUs,
                to: clip.timing.display.to - gapUs,
              },
            },
          },
        },
        meta: { source: "agent" },
      };
      core.execute(shiftCmd);
    }
  }

  /**
   * Loads word-level transcript.
   * Resolution order: assetId (DB) → clipId src (live core → Deepgram) → explicit url (Deepgram).
   */
  private async loadTranscript(
    projectId: string,
    assetId?: string,
    clipId?: string,
    url?: string,
  ): Promise<WordTiming[]> {
    if (assetId) {
      const [row] = await db
        .select()
        .from(schema.assetTranscript)
        .where(eq(schema.assetTranscript.assetId, assetId))
        .limit(1);

      if (!row) {
        throw new NotFoundException(
          `No transcript found for asset ${assetId}. Run indexing first.`,
        );
      }

      // segments: { text, startMs, endMs, words?: [{word, startMs, endMs}] }
      const words: WordTiming[] = [];
      for (const seg of row.segments as any[]) {
        if (seg.words && Array.isArray(seg.words)) {
          words.push(...seg.words);
        } else if (seg.startMs !== undefined && seg.endMs !== undefined) {
          words.push({ word: seg.text, startMs: seg.startMs, endMs: seg.endMs });
        }
      }
      return words;
    }

    if (url) {
      return this.transcribeUrl(url);
    }

    if (clipId) {
      const core = await this.coreRegistry.get(projectId);
      const snapshot = core.getSnapshot();
      const clip = snapshot.clips[clipId];
      if (!clip) {
        throw new NotFoundException(`Clip ${clipId} not found in project ${projectId}`);
      }
      const src = (clip as any).src;
      if (!src) {
        throw new BadRequestException(`Clip ${clipId} has no media src to transcribe`);
      }
      return this.transcribeUrl(src);
    }

    throw new BadRequestException("Provide assetId, clipId, or url");
  }

  private async transcribeUrl(url: string): Promise<WordTiming[]> {
    const deepgramKey = process.env.DEEPGRAM_API_KEY;
    if (!deepgramKey) {
      throw new Error("DEEPGRAM_API_KEY not configured");
    }

    const response = await fetch(
      "https://api.deepgram.com/v1/listen?model=nova-2&language=en&words=true&filler_words=true&punctuate=true",
      {
        method: "POST",
        headers: {
          Authorization: `Token ${deepgramKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url }),
      },
    );

    if (!response.ok) {
      throw new Error(`Deepgram error: ${response.status}`);
    }

    const data: any = await response.json();
    const rawWords = data.results?.channels?.[0]?.alternatives?.[0]?.words || [];

    this.logger.log(
      `Deepgram transcribed ${rawWords.length} word(s), time range: 0–${Math.round((rawWords[rawWords.length - 1]?.end ?? 0) * 1000)}ms`,
    );

    return rawWords.map((w: any) => ({
      word: w.punctuated_word || w.word,
      startMs: Math.round(w.start * 1000),
      endMs: Math.round(w.end * 1000),
    }));
  }
}
