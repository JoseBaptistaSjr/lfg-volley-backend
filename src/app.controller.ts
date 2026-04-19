import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Health check — confirma que o servidor está respondendo.
  // Não verifica conectividade com banco nesta versão.
  @Get('health')
  getHealth(): { status: string } {
    return this.appService.getHealth();
  }
}
