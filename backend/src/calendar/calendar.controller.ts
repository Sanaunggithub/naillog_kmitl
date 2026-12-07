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
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import { CalendarDayResponse, CalendarMonthResponse } from './calendar.docs';

@ApiTags('Calendar')
@ApiResponse({ status: 400, type: ErrorResponse })
@ApiResponse({ status: 401, type: ErrorResponse })
@ApiResponse({ status: 403, type: ErrorResponse })
@ApiResponse({ status: 404, type: ErrorResponse })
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
  @ApiOperation({ summary: 'List photo-log counts for a month' })
  @ApiResponse({ status: 200, type: CalendarMonthResponse })
  month(
    @CurrentContext() context: AuthContext,
    @Query() query: CalendarQueryDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.calendar.month(context, query);
  }

  @Get('day')
  @ApiOperation({ summary: 'List photo logs for a calendar day' })
  @ApiResponse({ status: 200, type: CalendarDayResponse })
  day(
    @CurrentContext() context: AuthContext,
    @Query() query: CalendarDayQueryDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.calendar.day(context, query);
  }
}
