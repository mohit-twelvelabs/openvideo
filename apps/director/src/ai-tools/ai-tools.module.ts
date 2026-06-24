import { Module } from "@nestjs/common";
import { AiToolsController } from "./ai-tools.controller";
import { AiToolsService } from "./ai-tools.service";
import { CoreModule } from "../core/core.module";
import { BroadcastModule } from "../broadcast/broadcast.module";

@Module({
  imports: [CoreModule, BroadcastModule],
  controllers: [AiToolsController],
  providers: [AiToolsService],
  exports: [AiToolsService], // exported so Director agent / LangGraph nodes can inject it
})
export class AiToolsModule {}
