import {
  Controller,
  Get,
  ForbiddenException,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ConsentService } from './consent.service';

@Controller('consent')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class ConsentController {
  constructor(private readonly consent: ConsentService) {}

  @Get('current')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getCurrent(@CurrentContext() context: AuthContext) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.getCurrent(context.hospitalId);
  }
}
