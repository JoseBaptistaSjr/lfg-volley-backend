import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { Public } from './common/decorators/public.decorator';

@ApiTags('Health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Health check público — dispensado de autenticação via @Public()
  @Public()
  @ApiSecurity({})
  @ApiOperation({ summary: 'Health check (público)' })
  @Get('health')
  getHealth(): { status: string } {
    return this.appService.getHealth();
  }
}
