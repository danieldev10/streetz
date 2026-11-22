import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { getAccountAccessBlock } from "../../users/account-status";
import { AuthUser } from "../types/auth-user";

@Injectable()
export class ActiveAccountGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const authUser = request.user;

    if (!authUser) {
      throw new UnauthorizedException("Login is required.");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: authUser.id },
      select: {
        accountStatus: true,
        suspendedUntil: true
      }
    });

    if (!user) {
      throw new UnauthorizedException("Session user no longer exists.");
    }

    const accountBlock = getAccountAccessBlock(user);

    if (accountBlock) {
      throw new ForbiddenException(accountBlock);
    }

    return true;
  }
}
