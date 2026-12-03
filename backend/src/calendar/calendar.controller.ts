import {
  Controller,
  ForbiddenException,
  Get,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { CalendarDayQueryDto, CalendarQueryDto } from './calendar.dto';
import { CalendarService } from './calendar.service';

@Controller('calendar')
@Roles('doctor', 'hospital_staff', 'hospital_admin')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  month(
    @CurrentContext() context: AuthContext,
    @Query() query: CalendarQueryDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.calendar.month(context, query);
  }

  @Get('day')
  day(
    @CurrentContext() context: AuthContext,
    @Query() query: CalendarDayQueryDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.calendar.day(context, query);
  }
}
