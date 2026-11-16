import './utils/set-demo-env';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DEMO_USERS } from '../src/database/seeds/demo-users';

// Nada é substituído aqui: o guard real do modo demo está em uso.
describe('Modo demo (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer() as App);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sobe sem variáveis do Supabase e lista os jogadores publicamente', async () => {
    const res = await http().get('/api/v1/demo/users').expect(200);

    expect(res.body.data).toHaveLength(DEMO_USERS.length);
    expect(res.body.data[0]).toEqual({
      id: DEMO_USERS[0].id,
      name: DEMO_USERS[0].name,
      self_level: DEMO_USERS[0].self_level,
    });
  });

  it('autentica um jogador do seed e rejeita qualquer outro token', async () => {
    const res = await http()
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${DEMO_USERS[1].id}`)
      .expect(200);
    expect(res.body.data.name).toBe(DEMO_USERS[1].name);

    await http()
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer 7b0b8b4e-0000-4000-8000-000000000000')
      .expect(401);
    await http().get('/api/v1/users/me').expect(401);
  });
});
