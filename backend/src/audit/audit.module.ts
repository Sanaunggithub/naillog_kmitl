import { Global, Module } from '@nestjs/common';
import { AuditAuthEventsListener } from './audit-auth-events.listener';
import { AuditService } from './audit.service';

@Global()
@Module({
  providers: [AuditService, AuditAuthEventsListener],
  exports: [AuditService],
})
export class AuditModule {}
