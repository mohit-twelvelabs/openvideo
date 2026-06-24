"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStore } from "zustand";
import { useProjectStore } from "@/stores/project-store";
import { core, projectStore } from "@/lib/project";
import { directorConfig } from "@/lib/director-config";
import { trpc } from "@/lib/trpc";
import {
  RiQuillPenLine,
  RiMicLine,
  RiDeleteBack2Line,
  RiLoopLeftLine,
  RiSpace,
  RiBookmarkLine,
  RiMagicLine,
  RiEyeLine,
  RiUserVoiceLine,
  RiContrastLine,
  RiCameraSwitchLine,
  RiSparkling2Line,
  RiBlurOffLine,
  RiScissorsCutLine,
  RiStarLine,
  RiSearchLine,
  RiTranslate2,
} from "@remixicon/react";

type AiTool = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  disabled?: boolean;
  description: { title: string; content: string };
};

type AiGroup = {
  title: string;
  tools: AiTool[];
};

const groups: AiGroup[] = [
  {
    title: "Sound good",
    tools: [
      {
        id: "edit-for-clarity",
        label: "Edit for clarity",
        icon: RiQuillPenLine,
        description: {
          title: "Cut to the chase",
          content: "Remove filler words, digressions, blather — all the obvious cuts",
        },
      },
      {
        id: "studio-sound",
        label: "Studio Sound",
        icon: RiMicLine,
        description: {
          title: "Studio-quality sound in a click",
          content: "Remove background noise & enhance voices",
        },
      },
      {
        id: "remove-filler-words",
        label: "Remove filler words",
        icon: RiDeleteBack2Line,
        description: {
          title: "Sound smarter",
          content: "Remove uhms, uhs, repeated words, and other verbal clutter",
        },
      },
      {
        id: "remove-retakes",
        label: "Remove retakes",
        icon: RiLoopLeftLine,
        description: {
          title: "Get to the good stuff",
          content: "Cut all but your best takes",
        },
      },
      {
        id: "shorten-word-gaps",
        label: "Shorten word gaps",
        icon: RiSpace,
        description: {
          title: "Do away with awkward silences",
          content: "Shrink or cut silences & lapses in conversation",
        },
      },
      {
        id: "add-chapters",
        label: "Add chapters",
        icon: RiBookmarkLine,
        description: {
          title: "Divide & conquer",
          content: "Divide into chapters & add markers",
        },
      },
    ],
  },
  {
    title: "Look good",
    tools: [
      {
        id: "quick-design",
        label: "Quick design",
        icon: RiMagicLine,
        description: {
          title: "Design your video",
          content: "Let AI add scenes, layouts, and some B-roll for an eye-catching look",
        },
      },
      {
        id: "eye-contact",
        label: "Eye Contact",
        icon: RiEyeLine,
        description: {
          title: "No teleprompter, no problem",
          content:
            "Shift your on-screen eyes to the camera, even if your on-face eyes were looking elsewhere",
        },
      },
      {
        id: "center-active-speaker",
        label: "Center active speaker",
        icon: RiUserVoiceLine,
        badge: "Beta",
        description: {
          title: "Look who's talking",
          content: "Keep the active speaker smack-dab in the center",
        },
      },
      {
        id: "green-screen",
        label: "Green screen",
        icon: RiContrastLine,
        description: {
          title: "No green screen, no problem",
          content:
            "Remove your background so you can replace it with something more professional/less awful",
        },
      },
      {
        id: "automatic-multicam",
        label: "Automatic multicam",
        icon: RiCameraSwitchLine,
        disabled: true,
        description: {
          title: "Who's speaking and who isn't",
          content: "Automatically pick layouts & cameras to show active conversations",
        },
      },
      {
        id: "generate-media",
        label: "Generate media",
        icon: RiSparkling2Line,
        description: {
          title: "Type words, create media",
          content: "Describe any image or video you can imagine; AI Tools will create it for you",
        },
      },
      {
        id: "blur-speaker-background",
        label: "Blur speaker background",
        icon: RiBlurOffLine,
        badge: "Beta",
        description: {
          title: "All eyes on you",
          content: "Blur your background so nobody gets distracted by whatever that is behind you",
        },
      },
    ],
  },
  {
    title: "Repurpose",
    tools: [
      {
        id: "create-clips",
        label: "Create clips",
        icon: RiScissorsCutLine,
        description: {
          title: "Viral bait, while you wait",
          content: "AI Tools picks your most viral-worthy moments & creates clips that pop",
        },
      },
      {
        id: "create-highlight-reel",
        label: "Create highlight reel",
        icon: RiStarLine,
        description: {
          title: "Supercut, super-fast",
          content: "Create a new composition with all your best moments",
        },
      },
      {
        id: "find-highlights",
        label: "Find highlights",
        icon: RiSearchLine,
        description: {
          title: "Did I say something interesting?",
          content: "Let AI Tools find the most compelling parts for you",
        },
      },
      {
        id: "translate",
        label: "Translate",
        icon: RiTranslate2,
        description: {
          title: "Go global",
          content: "Translate your transcript, captions and audio to other languages",
        },
      },
    ],
  },
];

export default function PanelAi() {
  const spaceId = useProjectStore((s) => s.spaceId);
  const [runningTool, setRunningTool] = useState<string | null>(null);

  const selectedIds = useStore(projectStore, (s) => s.selectedIds);
  const clips = useStore(projectStore, (s) => s.clips);

  const { data: tokenData } = trpc.session.getToken.useQuery(
    { spaceId: spaceId! },
    { enabled: !!spaceId },
  );

  const handleToolClick = async (toolId: string) => {
    if (!spaceId || runningTool) return;

    // Resolve the selected clip to get its media source
    const selectedClipId = selectedIds[0];
    const selectedClip = selectedClipId ? clips[selectedClipId] : null;
    const clipUrl = (selectedClip as any)?.src ?? null;

    setRunningTool(toolId);
    try {
      const res = await fetch(`${directorConfig.baseUrl}/ai-tools/${toolId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokenData?.token ? { Authorization: `Bearer ${tokenData.token}` } : {}),
        },
        body: JSON.stringify({
          projectId: spaceId,
          ...(selectedClipId ? { clipId: selectedClipId } : {}),
          ...(clipUrl ? { url: clipUrl } : {}),
          snapshot: core.project.export(),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error(`[AI Tool] ${toolId} failed:`, err);
      } else {
        const data = await res.json();
        if (data.patches?.length > 0) {
          core.applyPatch(data.patches);
        }
      }
    } catch (e) {
      console.error(`[AI Tool] ${toolId} error:`, e);
    } finally {
      setRunningTool(null);
    }
  };

  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-3 p-3 py-4">
        {groups.map((group) => (
          <div key={group.title} className="flex flex-col gap-1 bg-secondary/30 p-3">
            <h3 className="mb-1 px-1 text-xs font-semibold text-foreground">{group.title}</h3>
            {group.tools.map((tool) => (
              <Tooltip key={tool.id} delayDuration={200}>
                <TooltipTrigger asChild>
                  <button
                    disabled={tool.disabled || !!runningTool}
                    onClick={() => handleToolClick(tool.id)}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-1 py-2 text-left transition-colors",
                      tool.disabled || (runningTool && runningTool !== tool.id)
                        ? "cursor-not-allowed text-muted-foreground/40"
                        : runningTool === tool.id
                          ? "text-foreground"
                          : "text-foreground hover:bg-white/[0.04]",
                    )}
                  >
                    {runningTool === tool.id ? (
                      <svg
                        className="size-[18px] shrink-0 animate-spin text-foreground/60"
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v8H4z"
                        />
                      </svg>
                    ) : (
                      <tool.icon
                        className={cn(
                          "size-[18px] shrink-0",
                          tool.disabled ? "opacity-60" : "text-foreground/80",
                        )}
                      />
                    )}
                    <span className="flex-1 truncate text-xs">{tool.label}</span>
                    {tool.badge && runningTool !== tool.id && (
                      <Badge
                        variant="secondary"
                        className="h-5 rounded-md bg-secondary px-2 text-[10px] font-medium text-muted-foreground"
                      >
                        {tool.badge}
                      </Badge>
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent
                  side="right"
                  align="start"
                  sideOffset={8}
                  className="flex max-w-[240px] flex-col items-start gap-0.5"
                >
                  <span className="text-xs font-semibold">{tool.description.title}</span>
                  <span className="text-xs leading-snug text-background/70">
                    {tool.description.content}
                  </span>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
