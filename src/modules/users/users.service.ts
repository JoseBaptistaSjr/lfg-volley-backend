import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { User } from '../../database/entities/user.entity';
import { IAuthUser } from '../../common/types/auth-user.interface';
import { UserResponseDto } from './dto/user-response.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  // Busca o usuário pelo id ou cria um novo registro se não existir.
  // Chamado em GET /users/me para garantir que o usuário existe no banco
  // após o primeiro login via Supabase Auth.
  // Tradeoff V1: implica uma escrita potencial em todo GET /users/me.
  // Otimização por cache pode ser adicionada em versões futuras.
  async findOrCreate(authUser: IAuthUser): Promise<UserResponseDto> {
    let user = await this.userRepository.findOne({
      where: { id: authUser.id },
    });

    if (!user) {
      this.logger.log(
        `Primeiro acesso do usuário ${authUser.email} — criando registro`,
      );

      user = this.userRepository.create({
        id: authUser.id,
        email: authUser.email,
        name: authUser.name,
        avatar_url: authUser.avatar_url,
      });

      await this.userRepository.save(user);
    }

    return plainToInstance(UserResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }

  // Retorna os dados do usuário pelo id.
  // Lança NotFoundException se o usuário não existir no banco.
  async getMe(userId: string): Promise<UserResponseDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    return plainToInstance(UserResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }

  // Atualiza os campos do perfil do usuário autenticado.
  // Lança NotFoundException se o usuário não existir no banco.
  // Object.assign ignora campos undefined — campos não enviados no PATCH
  // não sobrescrevem os valores existentes.
  async updateMe(
    userId: string,
    dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    Object.assign(user, dto);
    await this.userRepository.save(user);

    return plainToInstance(UserResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }
}
