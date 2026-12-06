import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AddressesService } from './addresses.service.js';
import { CreateAddressDto, UpdateAddressDto } from './dto/address.dto.js';

/**
 * Address book of the authenticated user. Every handler scopes its work to
 * `user.userId`; there is no path that reads or writes another user's rows.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('USER')
@Controller('addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.addresses.list(user.userId);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.addresses.findOne(user.userId, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateAddressDto) {
    return this.addresses.create(user.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.addresses.update(user.userId, id, dto);
  }

  @Patch(':id/default')
  setDefault(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.addresses.setDefault(user.userId, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.addresses.remove(user.userId, id);
  }
}
