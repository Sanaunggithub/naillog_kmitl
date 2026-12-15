import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { PhotoExportsController } from './photo-exports.controller';
import { PhotoExportsService } from './photo-exports.service';

@Module({
  imports: [MediaModule],
  controllers: [PhotoExportsController],
  providers: [PhotoExportsService],
})
export class PhotoExportsModule {}
