import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { LivestreamsService } from './livestreams.service.js';

/** Phase 9 — public livestream discovery (no auth required). */
@Controller('livestreams')
export class LivestreamsController {
  constructor(private readonly livestreams: LivestreamsService) {}

  @Get()
  list(
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('shopId') shopId?: string,
  ) {
    return this.livestreams.listLivestreams({ status, type, shopId });
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const stream = await this.livestreams.getLivestreamById(id);
    if (stream == null) {
      throw new NotFoundException('Livestream not found.');
    }
    return stream;
  }
}
