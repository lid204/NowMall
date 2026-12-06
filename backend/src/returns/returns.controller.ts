import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateReturnDto, SubmitReturnShipmentDto } from './dto/return.dto.js';
import { ReturnsService } from './returns.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('USER')
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  @Post()
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateReturnDto) {
    return this.returnsService.createReturn(user.userId, dto);
  }

  @Get('my')
  my(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: { status?: string; page?: string; limit?: string },
  ) {
    return this.returnsService.listMyReturns(user.userId, {
      status: query.status,
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.returnsService.getMyReturn(user.userId, id);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.returnsService.cancelMyReturn(user.userId, id);
  }

  /** Buyer submits the return parcel's carrier + tracking (APPROVED → RETURNING). */
  @Patch(':id/shipment')
  shipment(@CurrentUser() user: AuthUserPayload, @Param('id') id: string, @Body() dto: SubmitReturnShipmentDto) {
    return this.returnsService.submitShipment(user.userId, id, dto);
  }
}
