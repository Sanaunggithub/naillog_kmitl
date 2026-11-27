import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { HospitalAdminInvitationsController } from './hospital-admin-invitations.controller';
import { InvitationsService } from './invitations.service';
import { PublicInvitationsController } from './public-invitations.controller';
import { SystemAdminInvitationsController } from './system-admin-invitations.controller';

@Module({
  imports: [EmailModule],
  controllers: [
    SystemAdminInvitationsController,
    HospitalAdminInvitationsController,
    PublicInvitationsController,
  ],
  providers: [InvitationsService],
})
export class InvitationsModule {}
