import { Injectable } from "@nestjs/common";
import { EditingSkill, ProjectContext } from "../base-skill";
import { Command } from "@openvideo/core";
import { nanoid } from "nanoid";

@Injectable()
export class TextPresetSkill implements EditingSkill {
  name = "text-preset";
  description =
    "Creates animated visual compositions on the timeline (e.g. lower thirds, callout boxes, title cards) combining shape backgrounds, text layout, and synchronized animations.";
  tags = ["text", "preset", "lower-third", "shapes", "title", "animations"];
  isAsync = false;

  resolve(context: ProjectContext, params?: Record<string, any>): Command[] {
    const commands: Command[] = [];
    const { project } = context;

    if (!params) {
      throw new Error("Parameters are required for the text-preset skill.");
    }

    const preset = params.preset;
    const title = params.title || "Title Text";
    const subtitle = params.subtitle;

    // Time durations are in microseconds (1s = 1,000,000us)
    const startTime = params.startTime !== undefined ? Number(params.startTime) : 0;
    const duration = params.duration !== undefined ? Number(params.duration) : 5000000;
    const endTime = startTime + duration;

    const canvasWidth = project.settings?.width || 1920;
    const canvasHeight = project.settings?.height || 1080;

    // Check if there is an Overlay/Text track or create one
    let trackId = project.tracks.find(
      (t) => t.type === "text" || t.name === "Overlays" || t.name === "Text Track",
    )?.id;

    if (!trackId) {
      trackId = "track_" + nanoid(10);
      commands.push({
        id: nanoid(),
        type: "track.add",
        payload: {
          id: trackId,
          name: "Text Overlays",
          type: "text",
          accepts: ["text", "shape"],
        },
        meta: { source: "agent" },
      });
    }

    // Unique IDs for the layout elements
    const shapeId = `shape_bg_${nanoid(8)}`;
    const titleId = `text_title_${nanoid(8)}`;
    const subtitleId = `text_sub_${nanoid(8)}`;

    switch (preset) {
      case "cinematic-lower-third": {
        const shapeWidth = 600;
        const shapeHeight = 120;
        // Position at bottom-left corner with margin
        const shapeX = params.x !== undefined ? Number(params.x) : 100;
        const shapeY = params.y !== undefined ? Number(params.y) : canvasHeight - 220;

        // 1. Background semi-transparent rectangle shape
        commands.push({
          id: nanoid(),
          type: "clip.add",
          payload: {
            trackId,
            clip: {
              id: shapeId,
              type: "Shape",
              shapeType: "rectangle",
              name: "Lower Third BG",
              timing: {
                display: { from: startTime, to: endTime },
                trim: { from: 0, to: duration },
                duration,
                playbackRate: 1,
              },
              transform: {
                x: shapeX,
                y: shapeY,
                width: shapeWidth,
                height: shapeHeight,
                angle: 0,
                opacity: 1,
                zIndex: 10,
              },
              style: {
                fill: "#18181b", // zinc-900
                fillOpacity: 0.8,
                borderRadius: 8,
                stroke: {
                  color: "#3f3f46", // zinc-700 border
                  width: 1.5,
                },
              },
              animations: [
                // Slide in from left
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 600000,
                    delay: 0,
                    easing: "easeOutCubic",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { x: -400, opacity: 0 },
                    "100%": { x: 0, opacity: 1 },
                  },
                },
                // Fade out at end
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 400000,
                    delay: duration - 400000,
                    easing: "easeInCubic",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { opacity: 1 },
                    "100%": { opacity: 0 },
                  },
                },
              ],
            },
          },
          meta: { source: "agent" },
        });

        // 2. Main Name text
        commands.push({
          id: nanoid(),
          type: "clip.add",
          payload: {
            trackId,
            clip: {
              id: titleId,
              type: "Text",
              name: "Lower Third Title",
              text: title,
              timing: {
                display: { from: startTime, to: endTime },
                trim: { from: 0, to: duration },
                duration,
                playbackRate: 1,
              },
              transform: {
                x: shapeX + 24, // inner left padding
                y: shapeY + 20, // inner top padding
                width: shapeWidth - 48,
                height: 40,
                angle: 0,
                opacity: 1,
                zIndex: 11,
              },
              style: {
                fontSize: 32,
                fontFamily: "Roboto-Bold",
                fontWeight: "700",
                fontUrl:
                  "https://fonts.gstatic.com/s/roboto/v29/KFOlCnqEu92Fr1MmWUlvAx05IsDqlA.ttf",
                color: "#ffffff",
                align: "left",
              },
              animations: [
                // Slide/fade up after background begins sliding
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 500000,
                    delay: 200000,
                    easing: "easeOutQuad",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { opacity: 0, y: 15 },
                    "100%": { opacity: 1, y: 0 },
                  },
                },
                // Exit fade out
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 400000,
                    delay: duration - 400000,
                    easing: "easeInCubic",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { opacity: 1 },
                    "100%": { opacity: 0 },
                  },
                },
              ],
            },
          },
          meta: { source: "agent" },
        });

        // 3. Subtitle role text (if provided)
        if (subtitle) {
          commands.push({
            id: nanoid(),
            type: "clip.add",
            payload: {
              trackId,
              clip: {
                id: subtitleId,
                type: "Text",
                name: "Lower Third Subtitle",
                text: subtitle,
                timing: {
                  display: { from: startTime, to: endTime },
                  trim: { from: 0, to: duration },
                  duration,
                  playbackRate: 1,
                },
                transform: {
                  x: shapeX + 24,
                  y: shapeY + 70, // offset below title
                  width: shapeWidth - 48,
                  height: 30,
                  angle: 0,
                  opacity: 1,
                  zIndex: 11,
                },
                style: {
                  fontSize: 20,
                  fontFamily: "Roboto-Medium",
                  fontWeight: "500",
                  fontUrl:
                    "https://fonts.gstatic.com/s/roboto/v29/KFOlCnqEu92Fr1MmEU9vAx05IsDqlA.ttf",
                  color: "#a1a1aa", // zinc-400
                  align: "left",
                },
                animations: [
                  // Slower cascade entrance
                  {
                    id: nanoid(),
                    type: "keyframes",
                    options: {
                      id: nanoid(),
                      duration: 500000,
                      delay: 350000,
                      easing: "easeOutQuad",
                      iterCount: 1,
                    },
                    params: {
                      "0%": { opacity: 0, y: 10 },
                      "100%": { opacity: 1, y: 0 },
                    },
                  },
                  // Exit fade out
                  {
                    id: nanoid(),
                    type: "keyframes",
                    options: {
                      id: nanoid(),
                      duration: 400000,
                      delay: duration - 400000,
                      easing: "easeInCubic",
                      iterCount: 1,
                    },
                    params: {
                      "0%": { opacity: 1 },
                      "100%": { opacity: 0 },
                    },
                  },
                ],
              },
            },
            meta: { source: "agent" },
          });
        }
        break;
      }

      case "glass-callout": {
        const shapeWidth = 450;
        const shapeHeight = 70;
        // Position at bottom-left corner with margin, slightly higher
        const shapeX = params.x !== undefined ? Number(params.x) : 100;
        const shapeY = params.y !== undefined ? Number(params.y) : canvasHeight - 340;

        // 1. Semi-transparent blurred shape background
        commands.push({
          id: nanoid(),
          type: "clip.add",
          payload: {
            trackId,
            clip: {
              id: shapeId,
              type: "Shape",
              shapeType: "rectangle",
              name: "Callout BG",
              timing: {
                display: { from: startTime, to: endTime },
                trim: { from: 0, to: duration },
                duration,
                playbackRate: 1,
              },
              transform: {
                x: shapeX,
                y: shapeY,
                width: shapeWidth,
                height: shapeHeight,
                angle: 0,
                opacity: 1,
                zIndex: 10,
              },
              style: {
                fill: "#09090b", // zinc-950
                fillOpacity: 0.6,
                borderRadius: 999, // round pill badge
                stroke: {
                  color: "#d4d4d8", // zinc-300 light white border
                  width: 1,
                },
              },
              animations: [
                // Zoom-in bounce scale entrance
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 600000,
                    delay: 0,
                    easing: "easeOutBack",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { scale: 0, opacity: 0 },
                    "100%": { scale: 1, opacity: 1 },
                  },
                },
                // Zoom-out exit
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 500000,
                    delay: duration - 500000,
                    easing: "easeInBack",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { scale: 1, opacity: 1 },
                    "100%": { scale: 0, opacity: 0 },
                  },
                },
              ],
            },
          },
          meta: { source: "agent" },
        });

        // 2. High-contrast bold tag text
        commands.push({
          id: nanoid(),
          type: "clip.add",
          payload: {
            trackId,
            clip: {
              id: titleId,
              type: "Text",
              name: "Callout Text",
              text: title.toUpperCase(),
              timing: {
                display: { from: startTime, to: endTime },
                trim: { from: 0, to: duration },
                duration,
                playbackRate: 1,
              },
              transform: {
                x: shapeX + 30,
                y: shapeY + 22,
                width: shapeWidth - 60,
                height: 30,
                angle: 0,
                opacity: 1,
                zIndex: 11,
              },
              style: {
                fontSize: 22,
                fontFamily: "Roboto-Bold",
                fontWeight: "800",
                fontUrl:
                  "https://fonts.gstatic.com/s/roboto/v29/KFOlCnqEu92Fr1MmWUlvAx05IsDqlA.ttf",
                color: "#f4f4f5", // zinc-100
                align: "center",
              },
              animations: [
                // Delay tag entrance slightly
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 400000,
                    delay: 200000,
                    easing: "easeOutQuad",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { opacity: 0, scale: 0.8 },
                    "100%": { opacity: 1, scale: 1 },
                  },
                },
                // Zoom-out exit
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 500000,
                    delay: duration - 500000,
                    easing: "easeInBack",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { scale: 1, opacity: 1 },
                    "100%": { scale: 0, opacity: 0 },
                  },
                },
              ],
            },
          },
          meta: { source: "agent" },
        });
        break;
      }

      case "bold-title-card": {
        const textWidth = canvasWidth * 0.8;
        const textHeight = 160;
        const textX = params.x !== undefined ? Number(params.x) : (canvasWidth - textWidth) / 2;
        const textY = params.y !== undefined ? Number(params.y) : (canvasHeight - textHeight) / 2;

        // Large centered typography card (without background shape)
        commands.push({
          id: nanoid(),
          type: "clip.add",
          payload: {
            trackId,
            clip: {
              id: titleId,
              type: "Text",
              name: "Title Card",
              text: title,
              timing: {
                display: { from: startTime, to: endTime },
                trim: { from: 0, to: duration },
                duration,
                playbackRate: 1,
              },
              transform: {
                x: textX,
                y: textY,
                width: textWidth,
                height: textHeight,
                angle: 0,
                opacity: 1,
                zIndex: 15,
              },
              style: {
                fontSize: 84,
                fontFamily: "Roboto-Black",
                fontWeight: "900",
                fontUrl:
                  "https://fonts.gstatic.com/s/roboto/v29/KFOlCnqEu92Fr1MmYUtvAx05IsDqlA.ttf",
                color: "#ffffff",
                align: "center",
                stroke: {
                  color: "#000000",
                  width: 3,
                },
                shadow: {
                  color: "#000000",
                  alpha: 0.5,
                  blur: 10,
                  offsetX: 4,
                  offsetY: 4,
                },
              },
              animations: [
                // Elastic slide-up and fade-in
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 800000,
                    delay: 0,
                    easing: "easeOutBack",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { y: 150, opacity: 0, scale: 0.9 },
                    "100%": { y: 0, opacity: 1, scale: 1 },
                  },
                },
                // Fall-down and fade-out at end
                {
                  id: nanoid(),
                  type: "keyframes",
                  options: {
                    id: nanoid(),
                    duration: 500000,
                    delay: duration - 500000,
                    easing: "easeInQuad",
                    iterCount: 1,
                  },
                  params: {
                    "0%": { y: 0, opacity: 1 },
                    "100%": { y: 80, opacity: 0 },
                  },
                },
              ],
            },
          },
          meta: { source: "agent" },
        });

        // Add subtitle below centered card if provided
        if (subtitle) {
          commands.push({
            id: nanoid(),
            type: "clip.add",
            payload: {
              trackId,
              clip: {
                id: subtitleId,
                type: "Text",
                name: "Title Card Subtitle",
                text: subtitle,
                timing: {
                  display: { from: startTime, to: endTime },
                  trim: { from: 0, to: duration },
                  duration,
                  playbackRate: 1,
                },
                transform: {
                  x: textX,
                  y: textY + 110, // positioned below main title
                  width: textWidth,
                  height: 60,
                  angle: 0,
                  opacity: 1,
                  zIndex: 15,
                },
                style: {
                  fontSize: 36,
                  fontFamily: "Roboto-Medium",
                  fontWeight: "500",
                  fontUrl:
                    "https://fonts.gstatic.com/s/roboto/v29/KFOlCnqEu92Fr1MmEU9vAx05IsDqlA.ttf",
                  color: "#f4f4f5",
                  align: "center",
                  stroke: {
                    color: "#000000",
                    width: 2,
                  },
                  shadow: {
                    color: "#000000",
                    alpha: 0.5,
                    blur: 6,
                    offsetX: 2,
                    offsetY: 2,
                  },
                },
                animations: [
                  // Slightly delayed cascade entrance
                  {
                    id: nanoid(),
                    type: "keyframes",
                    options: {
                      id: nanoid(),
                      duration: 800000,
                      delay: 250000,
                      easing: "easeOutBack",
                      iterCount: 1,
                    },
                    params: {
                      "0%": { y: 100, opacity: 0 },
                      "100%": { y: 0, opacity: 1 },
                    },
                  },
                  // Fall-down exit
                  {
                    id: nanoid(),
                    type: "keyframes",
                    options: {
                      id: nanoid(),
                      duration: 500000,
                      delay: duration - 500000,
                      easing: "easeInQuad",
                      iterCount: 1,
                    },
                    params: {
                      "0%": { y: 0, opacity: 1 },
                      "100%": { y: 80, opacity: 0 },
                    },
                  },
                ],
              },
            },
            meta: { source: "agent" },
          });
        }
        break;
      }

      default:
        throw new Error(
          `Preset "${preset}" is not supported. Use cinematic-lower-third, glass-callout, or bold-title-card.`,
        );
    }

    return commands;
  }
}
