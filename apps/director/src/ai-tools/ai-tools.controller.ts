import { Controller, Post, Param, Body, UseGuards, HttpCode, HttpStatus } from "@nestjs/common";
import { JwtGuard } from "../auth/jwt.guard";
import { Ctx, RequestContext } from "../common/request-context";
import { AiToolsService } from "./ai-tools.service";
import { AiToolInput } from "./ai-tools.types";

class RunToolDto {
  projectId: string;
  assetId?: string;
  clipId?: string;
  url?: string;
  params?: Record<string, any>;
  broadcast?: boolean;
  snapshot?: Record<string, any>;
}

@Controller("ai-tools")
@UseGuards(JwtGuard)
export class AiToolsController {
  constructor(private aiToolsService: AiToolsService) {}

  /**
   * POST /ai-tools/:toolId
   *
   * Runs an AI tool against a project.
   * Patches are applied to the server-side core and broadcast to all
   * connected clients via Socket.io. The response also returns the patches
   * so API consumers can apply them locally without a WebSocket connection.
   *
   * Auth: JWT (editor UI) or x-api-token header (external API / credits).
   */
  @Post(":toolId")
  @HttpCode(HttpStatus.OK)
  async run(@Param("toolId") toolId: string, @Body() body: RunToolDto, @Ctx() ctx: RequestContext) {
    const input: AiToolInput = {
      projectId: body.projectId,
      assetId: body.assetId,
      clipId: body.clipId,
      url: body.url,
      params: body.params,
      snapshot: body.snapshot,
    };

    const result = await this.aiToolsService.run(toolId, input, {
      broadcast: body.broadcast === true,
    });

    return {
      ok: true,
      toolId: result.toolId,
      projectId: result.projectId,
      commandsApplied: result.commandsApplied,
      patches: result.patches,
    };
  }
}
