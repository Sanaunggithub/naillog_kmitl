import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { CreateTagDto, UpdateTagDto } from './dto/tag.dto';
import { TagsService } from './tags.service';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import { TagDeleteResponse, TagResponse } from './tags.docs';

@ApiTags('Tags')
@Controller('tags')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a personal patient tag' })
  @ApiResponse({ status: 201, type: TagResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: TAG_NAME_EXISTS.',
  })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  create(@CurrentContext() context: AuthContext, @Body() input: CreateTagDto) {
    return this.tags.create(context, input);
  }

  @Get()
  @ApiOperation({ summary: 'List personal patient tags' })
  @ApiResponse({ status: 200, type: TagResponse, isArray: true })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  list(@CurrentContext() context: AuthContext) {
    return this.tags.list(context);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a personal patient tag' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: TagResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: TAG_NAME_EXISTS.',
  })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  update(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) tagId: string,
    @Body() input: UpdateTagDto,
  ) {
    return this.tags.update(context, tagId, input);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a personal patient tag' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: TagDeleteResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  remove(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) tagId: string,
  ) {
    return this.tags.remove(context, tagId);
  }
}
