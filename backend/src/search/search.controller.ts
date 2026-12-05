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
import { QuickSearchDto, SearchDto } from './search.dto';
import { SearchService } from './search.service';

@Controller('search')
@Roles('doctor', 'hospital_staff', 'hospital_admin')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('quick')
  quick(
    @CurrentContext() context: AuthContext,
    @Query() query: QuickSearchDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.searchService.quick(context, query);
  }

  @Get()
  search(@CurrentContext() context: AuthContext, @Query() query: SearchDto) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.searchService.search(context, query);
  }
}
