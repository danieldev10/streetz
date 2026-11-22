import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ActiveAccountGuard } from "../auth/guards/active-account.guard";
import { StorageModule } from "../storage/storage.module";
import { NotificationsController } from "./notifications.controller";
import { NotificationsGateway } from "./notifications.gateway";
import { NotificationsService } from "./notifications.service";

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsGateway, ActiveAccountGuard],
  exports: [NotificationsService, NotificationsGateway]
})
export class NotificationsModule {}
