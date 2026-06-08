import { MigrationInterface, QueryRunner } from 'typeorm';

// Remove grants desnecessários de anon, authenticated e PUBLIC das tabelas do app.
//
// CONTEXTO:
//   Auditoria de segurança (2026-06-08) identificou que todas as tabelas do app
//   possuem ALL PRIVILEGES para anon e authenticated — grants concedidos
//   automaticamente pelo Supabase ao criar tabelas no schema public.
//   Esses grants não têm uso legítimo neste projeto:
//     - O mobile usa Supabase apenas para Auth (supabase.auth.*); dados
//       trafegam pela API NestJS via Axios com JWT no header.
//     - O backend acessa o banco via TypeORM como 'postgres' (DATABASE_URL).
//     - 'postgres' é owner de todas as tabelas do app e bypassa RLS.
//     - Nenhuma chamada usa supabase.from() no mobile ou no backend.
//
// POR QUE É SEGURO REVOGAR:
//   RLS está habilitado em todas as tabelas do app e nenhuma policy pública
//   existe — anon/authenticated já estão bloqueados em nível de linha.
//   Revogar os grants adiciona uma segunda barreira (defesa em profundidade):
//   mesmo que RLS seja acidentalmente desabilitado, os grants impedirão acesso.
//
// POR QUE VAI FUNCIONAR (diferente da situação PostGIS):
//   As tabelas do app são owned by 'postgres', que é também o grantor original.
//   Teste confirmatório executado em BEGIN/ROLLBACK mostrou zero warnings e
//   zero grants restantes após os REVOKEs. Comportamento oposto ao PostGIS,
//   onde grants são de 'supabase_admin' e REVOKE emite WARNING sem efeito.
//
// TABELAS NÃO TOCADAS:
//   - spatial_ref_sys, geometry_columns, geography_columns (PostGIS/supabase_admin)
//   - Funções PostGIS (supabase_admin)
//   - search_path, RLS policies, dados ou estrutura de colunas
export class RevokePublicGrantsOnAppTables1780963200000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.users FROM PUBLIC, anon, authenticated`,
    );
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.matches FROM PUBLIC, anon, authenticated`,
    );
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.match_players FROM PUBLIC, anon, authenticated`,
    );
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.ratings FROM PUBLIC, anon, authenticated`,
    );
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.push_tokens FROM PUBLIC, anon, authenticated`,
    );
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.alerts FROM PUBLIC, anon, authenticated`,
    );
    await queryRunner.query(
      `REVOKE ALL PRIVILEGES ON TABLE public.migrations FROM PUBLIC, anon, authenticated`,
    );
  }

  // WARNING: executar down() restaura grants desnecessários que aumentam
  // a superfície de ataque. Usar apenas para rollback emergencial controlado.
  // O RLS permanece habilitado após o rollback, mas os grants reabrem
  // acesso direto via PostgREST caso RLS seja desabilitado acidentalmente.
  // Nota: não restauramos PUBLIC porque o diagnóstico confirmou que os grants
  // existentes eram explícitos para anon/authenticated, não herdados de PUBLIC.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.users TO anon, authenticated`,
    );
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.matches TO anon, authenticated`,
    );
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.match_players TO anon, authenticated`,
    );
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.ratings TO anon, authenticated`,
    );
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.push_tokens TO anon, authenticated`,
    );
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.alerts TO anon, authenticated`,
    );
    await queryRunner.query(
      `GRANT ALL PRIVILEGES ON TABLE public.migrations TO anon, authenticated`,
    );
  }
}
