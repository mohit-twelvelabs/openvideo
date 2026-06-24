import { Patch } from "@openvideo/core";

export interface AiToolInput {
  projectId: string;
  assetId?: string;
  clipId?: string;
  url?: string;
  params?: Record<string, any>;
  snapshot?: Record<string, any>;
}

export interface AiToolResult {
  toolId: string;
  projectId: string;
  patches: Patch[];
  commandsApplied: number;
}
