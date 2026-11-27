import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedRequest } from './request.types';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { INTERFACES_KEY } from '../decorators/interfaces.decorator';
import type { AuthRole } from '../auth.types';
import type { AuthInterface } from '../auth.types';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const interfaces = this.reflector.getAllAndOverride<AuthInterface[]>(
      INTERFACES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const roles = this.reflector.getAllAndOverride<AuthRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!interfaces?.length && !roles?.length) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.authContext) return false;
    if (
      interfaces?.length &&
      !interfaces.includes(request.authContext.interface)
    )
      return false;
    return !roles?.length || roles.includes(request.authContext.role);
  }
}
