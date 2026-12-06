import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { LivestreamReportStatus } from '@prisma/client';
import { LivestreamsService } from '../livestreams/livestreams.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateLivestreamReportDto } from './dto/index.js';

const REPORT_INCLUDE = {
  livestream: {
    select: {
      id: true,
      title: true,
      status: true,
      shop: { select: { id: true, name: true } },
    },
  },
  reporter: { select: { email: true } },
} as const;

@Injectable()
export class LivestreamReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly livestreams: LivestreamsService,
  ) {}

  async create(livestreamId: string, reporterId: string, dto: CreateLivestreamReportDto) {
    await this.livestreams.requireLivestream(livestreamId);
    const description = dto.description?.trim();
    return this.prisma.livestreamReport.create({
      data: {
        livestreamId,
        reporterId,
        reason: dto.reason,
        description: description === '' ? null : description,
      },
    });
  }

  list(status?: LivestreamReportStatus) {
    return this.prisma.livestreamReport.findMany({
      where: status == null ? {} : { status },
      orderBy: { createdAt: 'desc' },
      include: REPORT_INCLUDE,
    });
  }

  async resolve(reportId: string, actorUserId: string, action: 'FORCE_END' | 'DISMISS') {
    const report = await this.prisma.livestreamReport.findUnique({
      where: { id: reportId },
      include: REPORT_INCLUDE,
    });
    if (report == null) throw new NotFoundException('Livestream report not found');
    if (report.status !== 'PENDING') {
      throw new ConflictException(`Livestream report is already ${report.status.toLowerCase()}`);
    }

    if (action === 'FORCE_END') {
      if (report.livestream.status === 'LIVE') {
        await this.livestreams.endLivestream(report.livestreamId, actorUserId);
      } else if (report.livestream.status !== 'ENDED') {
        throw new ConflictException('Only a live livestream can be force-ended');
      }
    }

    const status: LivestreamReportStatus = action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED';
    const changed = await this.prisma.livestreamReport.updateMany({
      where: { id: reportId, status: 'PENDING' },
      data: { status },
    });
    if (changed.count !== 1) {
      throw new ConflictException('Livestream report was resolved concurrently');
    }

    return this.prisma.livestreamReport.findUniqueOrThrow({
      where: { id: reportId },
      include: REPORT_INCLUDE,
    });
  }
}
