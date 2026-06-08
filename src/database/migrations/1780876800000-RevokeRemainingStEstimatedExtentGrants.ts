import { MigrationInterface, QueryRunner } from 'typeorm';

// Migration complementar à SupabaseSecurityHardening1780790400000.
//
// DIAGNÓSTICO PÓS-MIGRATION ANTERIOR:
//   Após a migration de hardening, a validação revelou que os grants de
//   EXECUTE em public.st_estimatedextent para 'anon' e 'authenticated'
//   não foram removidos, apesar dos REVOKE explícitos.
//   O Supabase mantém grants diretos a essas roles independentemente do
//   grant a PUBLIC — revogar de PUBLIC remove apenas o grant de herança,
//   mas não os grants explícitos a roles específicas.
//
//   Confirmado via pg_roles + has_function_privilege:
//     st_estimatedextent(text,text)              | anon          | true
//     st_estimatedextent(text,text,text)         | anon          | true
//     st_estimatedextent(text,text,text,boolean) | anon          | true
//     st_estimatedextent(text,text)              | authenticated | true
//     st_estimatedextent(text,text,text)         | authenticated | true
//     st_estimatedextent(text,text,text,boolean) | authenticated | true
//
// O QUE ESTA MIGRATION FAZ:
//   Itera dinamicamente sobre todos os overloads de public.st_estimatedextent
//   via pg_proc e revoga EXECUTE de PUBLIC, anon e authenticated para cada um.
//   Abordagem dinâmica garante que overloads adicionais (se existirem na versão
//   do PostGIS instalada) sejam cobertos sem alterar o código da migration.
//
// POR QUE ABORDAGEM DINÂMICA:
//   A migration anterior usou REVOKEs estáticos por assinatura e não funcionou
//   completamente para anon/authenticated. A abordagem via pg_proc usa OIDs
//   reais das funções e format() para construir o REVOKE com a assinatura exata
//   retornada pelo catálogo — elimina ambiguidade de tipos e espaços.
//
// INNER BEGIN/EXCEPTION POR ITERAÇÃO:
//   O bloco de exceção fica dentro do loop para que uma falha em um overload
//   não interrompa o processamento dos demais. Cada REVOKE é independente.
//
// O QUE ESTA MIGRATION NÃO FAZ:
//   - NÃO toca em rls_auto_enable (já corrigido pela migration anterior)
//   - NÃO move PostGIS de schema (requer passo manual separado)
//   - NÃO altera search_path, tabelas, dados ou regras de negócio
//
// COMPATIBILIDADE:
//   - NÃO afeta ST_DWithin nem ST_MakePoint (funções usadas pelo backend)
//   - NÃO afeta os roles postgres/service_role
export class RevokeRemainingStEstimatedExtentGrants1780876800000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        fn_sig TEXT;
      BEGIN
        FOR fn_sig IN
          SELECT
            n.nspname || '.' || p.proname
              || '(' || pg_get_function_identity_arguments(p.oid) || ')'
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
            AND p.proname = 'st_estimatedextent'
        LOOP
          BEGIN
            EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn_sig);
            EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn_sig);
            EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', fn_sig);
          EXCEPTION
            WHEN undefined_function THEN NULL;
            WHEN undefined_object   THEN NULL;
          END;
        END LOOP;
      END;
      $$
    `);
  }

  // WARNING: executar down() reabre as permissões que esta migration fechou.
  // Os alertas 5 e 7 do Supabase Security Advisor voltarão a aparecer.
  // Use apenas em ambiente de desenvolvimento ou rollback emergencial controlado.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        fn_sig TEXT;
      BEGIN
        FOR fn_sig IN
          SELECT
            n.nspname || '.' || p.proname
              || '(' || pg_get_function_identity_arguments(p.oid) || ')'
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
            AND p.proname = 'st_estimatedextent'
        LOOP
          BEGIN
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO PUBLIC', fn_sig);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', fn_sig);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn_sig);
          EXCEPTION
            WHEN undefined_function THEN NULL;
            WHEN undefined_object   THEN NULL;
          END;
        END LOOP;
      END;
      $$
    `);
  }
}
