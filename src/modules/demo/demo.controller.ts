import { Controller, Get } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/decorators/api-endpoint.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { DEMO_USERS } from '../../database/seeds/demo-users';
import { DemoUserResponseDto } from './dto/demo-user-response.dto';

// Registrado apenas em AUTH_MODE=demo (ver AppModule).
@ApiTags('Demo')
@Controller('demo')
export class DemoController {
  @Public()
  @ApiSecurity({})
  @ApiEndpoint({
    summary: 'Lista os jogadores de demonstração',
    description: 'Use o id de um jogador como token: Bearer <id>.',
    type: DemoUserResponseDto,
    isArray: true,
  })
  @Get('users')
  listUsers(): DemoUserResponseDto[] {
    return DEMO_USERS.map(({ id, name, self_level }) => ({
      id,
      name,
      self_level,
    }));
  }
}
