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
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { QuickSearchResponse, SearchPageResponse } from './search.docs';

@ApiTags('Search')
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
  @ApiOperation({ summary: 'Quick search across patients, logs and notes' })
  @ApiResponse({ status: 200, type: QuickSearchResponse })
  quick(
    @CurrentContext() context: AuthContext,
    @Query() query: QuickSearchDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.searchService.quick(context, query);
  }

  @Get()
  @ApiOperation({ summary: 'Search patients, logs or notes' })
  @ApiResponse({ status: 200, type: SearchPageResponse })
  search(@CurrentContext() context: AuthContext, @Query() query: SearchDto) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.searchService.search(context, query);
  }
}
