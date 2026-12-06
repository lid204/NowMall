import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LivestreamReportsService } from './livestream-reports.service.js';

const pendingReport = {
  id: 'r1',
  livestreamId: 'live1',
  reporterId: 'viewer1',
  reason: 'SCAM_PROHIBITED',
  description: 'Suspicious offer',
  status: 'PENDING',
  createdAt: new Date('2026-11-19T12:00:00Z'),
  livestream: { id: 'live1', title: 'Sale', status: 'LIVE', shop: { id: 'shop1', name: 'Shop' } },
  reporter: { email: 'viewer@example.test' },
};

function makePrisma() {
  return {
    livestreamReport: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
  };
}

function makeLivestreams() {
  return {
    requireLivestream: vi.fn(),
    endLivestream: vi.fn(),
  };
}

describe('LivestreamReportsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let livestreams: ReturnType<typeof makeLivestreams>;
  let service: LivestreamReportsService;

  beforeEach(() => {
    prisma = makePrisma();
    livestreams = makeLivestreams();
    service = new LivestreamReportsService(prisma as never, livestreams as never);
  });

  it('validates the livestream then creates a pending report with trimmed description', async () => {
    livestreams.requireLivestream.mockResolvedValue({ id: 'live1' });
    prisma.livestreamReport.create.mockResolvedValue({ id: 'r1', status: 'PENDING' });

    await service.create('live1', 'viewer1', {
      reason: 'SCAM_PROHIBITED',
      description: '  Suspicious offer  ',
    });

    expect(livestreams.requireLivestream).toHaveBeenCalledWith('live1');
    expect(prisma.livestreamReport.create).toHaveBeenCalledWith({
      data: {
        livestreamId: 'live1',
        reporterId: 'viewer1',
        reason: 'SCAM_PROHIBITED',
        description: 'Suspicious offer',
      },
    });
  });

  it('lists reports newest first with an optional status filter and safe projection', async () => {
    prisma.livestreamReport.findMany.mockResolvedValue([pendingReport]);

    await service.list('PENDING');

    expect(prisma.livestreamReport.findMany).toHaveBeenCalledWith({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      include: {
        livestream: {
          select: {
            id: true,
            title: true,
            status: true,
            shop: { select: { id: true, name: true } },
          },
        },
        reporter: { select: { email: true } },
      },
    });
  });

  it('dismisses only a still-pending report with compare-and-set', async () => {
    prisma.livestreamReport.findUnique.mockResolvedValue(pendingReport);
    prisma.livestreamReport.updateMany.mockResolvedValue({ count: 1 });
    prisma.livestreamReport.findUniqueOrThrow.mockResolvedValue({ ...pendingReport, status: 'DISMISSED' });

    const result = await service.resolve('r1', 'admin1', 'DISMISS');

    expect(result.status).toBe('DISMISSED');
    expect(livestreams.endLivestream).not.toHaveBeenCalled();
    expect(prisma.livestreamReport.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', status: 'PENDING' },
      data: { status: 'DISMISSED' },
    });
  });

  it('force-ends a live stream through its lifecycle before resolving the report', async () => {
    prisma.livestreamReport.findUnique.mockResolvedValue(pendingReport);
    prisma.livestreamReport.updateMany.mockResolvedValue({ count: 1 });
    prisma.livestreamReport.findUniqueOrThrow.mockResolvedValue({ ...pendingReport, status: 'RESOLVED' });

    await service.resolve('r1', 'admin1', 'FORCE_END');

    expect(livestreams.endLivestream).toHaveBeenCalledWith('live1', 'admin1');
    expect(livestreams.endLivestream.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.livestreamReport.updateMany.mock.invocationCallOrder[0] ?? Number.MAX_SAFE_INTEGER,
    );
  });

  it('resolves a pending report without another transition when the stream already ended', async () => {
    prisma.livestreamReport.findUnique.mockResolvedValue({
      ...pendingReport,
      livestream: { ...pendingReport.livestream, status: 'ENDED' },
    });
    prisma.livestreamReport.updateMany.mockResolvedValue({ count: 1 });
    prisma.livestreamReport.findUniqueOrThrow.mockResolvedValue({ ...pendingReport, status: 'RESOLVED' });

    await service.resolve('r1', 'admin1', 'FORCE_END');

    expect(livestreams.endLivestream).not.toHaveBeenCalled();
    expect(prisma.livestreamReport.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'RESOLVED' } }),
    );
  });

  it('rejects scheduled streams, missing reports, repeated resolution, and a lost CAS race', async () => {
    prisma.livestreamReport.findUnique.mockResolvedValue(null);
    await expect(service.resolve('missing', 'admin1', 'DISMISS')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.livestreamReport.findUnique.mockResolvedValue({ ...pendingReport, status: 'DISMISSED' });
    await expect(service.resolve('r1', 'admin1', 'DISMISS')).rejects.toBeInstanceOf(
      ConflictException,
    );

    prisma.livestreamReport.findUnique.mockResolvedValue({
      ...pendingReport,
      livestream: { ...pendingReport.livestream, status: 'SCHEDULED' },
    });
    await expect(service.resolve('r1', 'admin1', 'FORCE_END')).rejects.toThrow(
      'Only a live livestream can be force-ended',
    );

    prisma.livestreamReport.findUnique.mockResolvedValue(pendingReport);
    livestreams.endLivestream.mockResolvedValue({ status: 'ENDED' });
    prisma.livestreamReport.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.resolve('r1', 'admin1', 'FORCE_END')).rejects.toThrow(
      'resolved concurrently',
    );
  });
});
