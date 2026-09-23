import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AdminCategoriesController } from './admin-categories.controller.js';
import { CategoriesPublicController } from './categories-public.controller.js';
import { CategoriesService } from './categories.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  controllers: [CategoriesPublicController, AdminCategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
