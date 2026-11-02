import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import databaseConfig from './config/database.config';
import { buildLoggerParams } from './config/logger.config';
import supabaseConfig from './config/supabase.config';
import { UsersModule } from './modules/users/users.module';
import { MatchesModule } from './modules/matches/matches.module';
import { MatchPlayersModule } from './modules/match-players/match-players.module';
import { RatingsModule } from './modules/ratings/ratings.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { SupabaseAuthGuard } from './common/guards/supabase-auth.guard';
import { DemoAuthGuard } from './common/guards/demo-auth.guard';
import { DemoModule } from './modules/demo/demo.module';
import { isDemoAuth } from './config/auth-mode';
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

    // Logs estruturados com id de requisição (ver config/logger.config.ts)
    LoggerModule.forRoot(buildLoggerParams()),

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
    // Avaliado depois do ConfigModule.forRoot(), que já carregou o .env
    ...(isDemoAuth() ? [DemoModule] : []),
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
    // Guard de autenticação como segundo APP_GUARD — executa após ThrottlerGuard.
    // useFactory seleciona o guard do modo atual e permite substituí-lo nos
    // testes E2E com overrideProvider(SupabaseAuthGuard).
    SupabaseAuthGuard,
    DemoAuthGuard,
    {
      provide: APP_GUARD,
      inject: [SupabaseAuthGuard, DemoAuthGuard],
      useFactory: (supabase: SupabaseAuthGuard, demo: DemoAuthGuard) =>
        isDemoAuth() ? demo : supabase,
    },
    // TransformResponseInterceptor wrapa todas as respostas de sucesso em { data: ... }
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformResponseInterceptor,
    },
  ],
})
export class AppModule {}
