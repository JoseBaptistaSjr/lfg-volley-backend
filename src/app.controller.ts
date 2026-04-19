import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { Public } from './common/decorators/public.decorator';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Health check público — dispensado de autenticação via @Public()
  @Public()
  @Get('health')
  getHealth(): { status: string } {
    return this.appService.getHealth();
  }
}
