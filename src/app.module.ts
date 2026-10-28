import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import databaseConfig from './config/database.config';
import supabaseConfig from './config/supabase.config';
import { UsersModule } from './modules/users/users.module';
import { MatchesModule } from './modules/matches/matches.module';
import { MatchPlayersModule } from './modules/match-players/match-players.module';
import { RatingsModule } from './modules/ratings/ratings.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { SupabaseAuthGuard } from './common/guards/supabase-auth.guard';
import { TransformResponseInterceptor } from './common/interceptors/transform-response.interceptor';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    // Variáveis de ambiente disponíveis globalmente em todos os módulos
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      load: [databaseConfig, supabaseConfig],
    }),

    // TypeORM com configuração assíncrona para aguardar ConfigModule carregar
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService): TypeOrmModuleOptions =>
        configService.getOrThrow<TypeOrmModuleOptions>('database'),
    }),

    // Rate limiting global: 60 requisições por minuto por IP.
    // THROTTLE_LIMIT permite elevar o limite nos testes E2E.
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: Number(process.env.THROTTLE_LIMIT ?? 60),
      },
    ]),
    // Jobs agendados (ciclo de vida das partidas: expirar e encerrar)
    ScheduleModule.forRoot(),
    UsersModule,
    MatchesModule,
    MatchPlayersModule,
    RatingsModule,
    NotificationsModule,
    AlertsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // GlobalExceptionFilter garante que erros inesperados nunca exponham stack traces
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    // ThrottlerGuard aplicado globalmente via APP_GUARD — atinge todos os endpoints
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // SupabaseAuthGuard como segundo APP_GUARD — executa após ThrottlerGuard.
    // useExisting (em vez de useClass) permite substituir o guard nos testes
    // E2E com overrideProvider(SupabaseAuthGuard).
    SupabaseAuthGuard,
    {
      provide: APP_GUARD,
      useExisting: SupabaseAuthGuard,
    },
    // TransformResponseInterceptor wrapa todas as respostas de sucesso em { data: ... }
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformResponseInterceptor,
    },
  ],
})
export class AppModule {}
