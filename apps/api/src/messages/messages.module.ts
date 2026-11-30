import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ActiveAccountGuard } from "../auth/guards/active-account.guard";
import { StorageModule } from "../storage/storage.module";
import { ConversationsController, MessagesController } from "./messages.controller";
import { MessagesGateway } from "./messages.gateway";
import { MessagesService } from "./messages.service";

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [MessagesController, ConversationsController],
  providers: [MessagesService, MessagesGateway, ActiveAccountGuard],
  exports: [MessagesService, MessagesGateway]
})
export class MessagesModule {}
