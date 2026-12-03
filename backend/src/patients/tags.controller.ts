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
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  create(@CurrentContext() context: AuthContext, @Body() input: CreateTagDto) {
    return this.tags.create(context, input);
  }

  @Get()
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  list(@CurrentContext() context: AuthContext) {
    return this.tags.list(context);
  }

  @Patch(':id')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  update(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) tagId: string,
    @Body() input: UpdateTagDto,
  ) {
    return this.tags.update(context, tagId, input);
  }

  @Delete(':id')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  remove(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) tagId: string,
  ) {
    return this.tags.remove(context, tagId);
  }
}
