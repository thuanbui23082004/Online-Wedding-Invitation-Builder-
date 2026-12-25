import { shareHtml } from './cards/share-html';
import { Controller, Get, Param, Header } from '@nestjs/common';
import { AppService } from './app.service';
import { CardsService } from './cards/cards.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly cardsService: CardsService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Route /share/:slug trực tiếp trên root — để khi Facebook/Zalo bot
   * truy cập URL backend (không qua Vercel rewrite), vẫn trả về OG HTML.
   */
  @Get('share/:slug')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async getShareOg(@Param('slug') slug: string) {
    return shareHtml(slug, await this.cardsService.getShareMetadata(slug));
  }
}
