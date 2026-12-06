import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CreateReviewDto } from './dto/create-review.dto.js';
import { ReviewsService } from './reviews.service.js';

@UseGuards(JwtAuthGuard)
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  /** POST /reviews — create review */
  @Post()
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateReviewDto) {
    return this.reviewsService.createReview(user.userId, dto);
  }

  /** GET /reviews/my — list user's reviews */
  @Get('my')
  my(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: { page?: string; limit?: string },
  ) {
    return this.reviewsService.listMyReviews(user.userId, {
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  /** GET /reviews/product/:productId — product reviews (public) */
  @Get('product/:productId')
  product(
    @Param('productId') productId: string,
    @Query() query: { page?: string; limit?: string },
  ) {
    return this.reviewsService.listProductReviews(productId, {
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  /** GET /reviews/product/:productId/summary — product rating summary (public) */
  @Get('product/:productId/summary')
  summary(@Param('productId') productId: string) {
    return this.reviewsService.productRatingSummary(productId);
  }
}
