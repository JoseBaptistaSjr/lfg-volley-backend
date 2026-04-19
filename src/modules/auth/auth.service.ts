import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { User } from '../../database/entities/user.entity';
import { IAuthUser } from '../../common/types/auth-user.interface';
import { AuthResponseDto } from './dto/auth-response.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  // Valida o usuário autenticado e garante que existe na tabela users.
  // Cria o registro no primeiro login com dados extraídos do JWT.
  // Retorna os dados do usuário como AuthResponseDto.
  async validateAndUpsertUser(authUser: IAuthUser): Promise<AuthResponseDto> {
    let user = await this.userRepository.findOne({
      where: { id: authUser.id },
    });

    if (!user) {
      this.logger.log(
        `Primeiro login do usuário ${authUser.email} — criando registro`,
      );

      user = this.userRepository.create({
        id: authUser.id,
        email: authUser.email,
        name: authUser.name,
        avatar_url: authUser.avatar_url,
      });

      await this.userRepository.save(user);
    }

    return plainToInstance(AuthResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }

  // Retorna os dados do usuário autenticado pelo id.
  // Lança UnauthorizedException se o usuário não for encontrado no banco
  // (ex: token válido mas registro deletado manualmente).
  async getMe(userId: string): Promise<AuthResponseDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    return plainToInstance(AuthResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }
}
