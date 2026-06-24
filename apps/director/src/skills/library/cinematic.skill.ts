import { Injectable } from "@nestjs/common";
import { EditingSkill, ProjectContext } from "../base-skill";
import { Command } from "@openvideo/core";
import { nanoid } from "nanoid";

@Injectable()
export class CinematicSkill implements EditingSkill {
  name = "cinematic";
  description =
    "Applies a cinematic look: adds a teal-orange color grade, a slow zoom-in effect, and crossfade transitions between all video clips.";
  tags = ["color", "effects", "transitions", "style"];
  isAsync = false;

  resolve(context: ProjectContext): Command[] {
    const commands: Command[] = [];
    const { videoClipIds } = context;

    if (videoClipIds.length === 0) return commands;

    // Apply color grade and zoom to all video clips
    videoClipIds.forEach((clipId) => {
      const clip = context.project.clips[clipId];
      if (!clip) return;

      const existingEffects = clip.effects || [];
      const newEffects = [
        ...existingEffects.filter((e: any) => e.key !== "colorGrade" && e.key !== "zoom"),
        {
          id: nanoid(),
          key: "colorGrade",
          name: "Teal & Orange",
          values: { intensity: 0.8 },
        },
        {
          id: nanoid(),
          key: "zoom",
          name: "Slow Zoom In",
          values: { speed: 0.05 },
        },
      ];

      commands.push({
        id: nanoid(),
        type: "clip.update",
        payload: {
          id: clipId,
          updates: {
            effects: newEffects,
          },
        },
        meta: { source: "agent" },
      });
    });

    // Add crossfades between adjacent clips
    for (let i = 0; i < videoClipIds.length - 1; i++) {
      commands.push({
        id: nanoid(),
        type: "clip.add",
        payload: {
          type: "Transition",
          transitionKey: "fade",
          fromClipId: videoClipIds[i],
          toClipId: videoClipIds[i + 1],
          timing: {
            duration: 1000000, // 1 second
          },
        },
        meta: { source: "agent" },
      });
    }

    return commands;
  }
}
