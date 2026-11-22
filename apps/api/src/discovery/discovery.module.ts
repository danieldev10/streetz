import { Module } from "@nestjs/common";
import { ActiveAccountGuard } from "../auth/guards/active-account.guard";
import { NotificationsModule } from "../notifications/notifications.module";
import { StorageModule } from "../storage/storage.module";
import { DiscoveryController } from "./discovery.controller";
import { DiscoveryService } from "./discovery.service";
import { PublicDiscoveryController } from "./public-discovery.controller";

@Module({
  imports: [NotificationsModule, StorageModule],
  controllers: [DiscoveryController, PublicDiscoveryController],
  providers: [DiscoveryService, ActiveAccountGuard]
})
export class DiscoveryModule {}
