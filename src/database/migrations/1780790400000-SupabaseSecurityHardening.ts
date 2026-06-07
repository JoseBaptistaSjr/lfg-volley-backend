import { MigrationInterface, QueryRunner } from 'typeorm';

// Hardenização de segurança motivada pelos alertas do Supabase Security Advisor.
//
// O QUE ESTA MIGRATION FAZ:
//   1. Cria o schema 'extensions' (idempotente, prepara para extensões futuras)
//   2. Revoga EXECUTE de public.rls_auto_enable() de PUBLIC, anon e authenticated
//      → resolve alertas 4 e 6 (Public/Signed-In Can Execute SECURITY DEFINER)
//   3. Revoga EXECUTE de public.st_estimatedextent(...) (3 overloads) de PUBLIC, anon e authenticated
//      → resolve alertas 5 e 7 (Public/Signed-In Can Execute SECURITY DEFINER - PostGIS)
//
// POR QUE REVOGAR DE PUBLIC TAMBÉM:
//   Em PostgreSQL, permissões concedidas a PUBLIC são herdadas por todas as roles,
//   incluindo anon e authenticated. Revogar apenas de anon/authenticated sem revogar
//   de PUBLIC deixa a permissão ativa via herança — a correção ficaria incompleta.
//   A verificação de eficácia deve checar grantee IN ('PUBLIC', 'anon', 'authenticated')
//   em information_schema.role_routine_grants.
//
// O QUE ESTA MIGRATION NÃO FAZ (risco alto, requer passo manual):
//   - NÃO move PostGIS de public para extensions (alertas 1 e 2).
//     Motivo: ST_DWithin e ST_MakePoint são chamados sem prefixo de schema em
//     matches.service.ts e alerts.service.ts. Mover PostGIS sem ajustar
//     search_path da conexão TypeORM quebraria todas as queries geoespaciais.
//     Instruções para o passo manual estão ao final deste arquivo em comentário.
//
// ALERTA 3 (Leaked Password Protection):
//   Resolução exclusivamente manual: Supabase > Authentication > Settings.
//
// COMPATIBILIDADE:
//   - NÃO afeta ST_DWithin nem ST_MakePoint (funções usadas pelo backend)
//   - NÃO afeta os roles postgres/service_role (acesso mantido para uso interno do Supabase)
//   - DO/EXCEPTION em cada bloco: ignora silenciosamente se a função não existir
export class SupabaseSecurityHardening1780790400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Schema extensions — idempotente, não altera nada operacionalmente.
    // Prepara o banco para instalar extensões fora de public no futuro.
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS extensions`);

    // 2. rls_auto_enable: função interna do Supabase, não usada pelo backend NestJS.
    // Exposta via PostgREST (/rest/v1/rpc/rls_auto_enable) sem necessidade.
    // REVOKE de PUBLIC bloqueia a herança da permissão para todas as roles.
    // REVOKE de anon e authenticated é redundante após o REVOKE de PUBLIC, mas
    // explícito para garantir que concessões diretas futuras a essas roles
    // também sejam removidas nesta mesma execução.
    // O role postgres/service_role mantém acesso — Supabase usa internamente.
    // EXCEPTION cobre o caso de a função não existir neste banco específico.
    await queryRunner.query(`
      DO $$
      BEGIN
        REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
        REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon;
        REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    // 3. st_estimatedextent: função PostGIS com SECURITY DEFINER.
    // Acessa pg_stats com privilégios elevados — não deve ser exposta via RPC.
    // O backend NestJS não usa st_estimatedextent em nenhuma query.
    // PostGIS 3.x tem 3 overloads — um DO block por assinatura para tolerar
    // ausência de qualquer variante na versão instalada no Supabase.
    // Cada overload revoga de PUBLIC, anon e authenticated pelo mesmo motivo
    // descrito acima para rls_auto_enable.

    // Overload 1 de 3: st_estimatedextent(schema_name, table_name, geocolumn, use_spheroid)
    await queryRunner.query(`
      DO $$
      BEGIN
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean)
          FROM PUBLIC;
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean)
          FROM anon;
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean)
          FROM authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    // Overload 2 de 3: st_estimatedextent(schema_name, table_name, geocolumn_name)
    await queryRunner.query(`
      DO $$
      BEGIN
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text)
          FROM PUBLIC;
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text)
          FROM anon;
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text)
          FROM authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    // Overload 3 de 3: st_estimatedextent(table_name, geocolumn_name) sem schema
    await queryRunner.query(`
      DO $$
      BEGIN
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text)
          FROM PUBLIC;
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text)
          FROM anon;
        REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text)
          FROM authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);
  }

  // WARNING: executar down() reabre as permissões que esta migration fechou.
  // Os alertas 4, 5, 6 e 7 do Supabase Security Advisor voltarão a aparecer.
  // Use apenas em ambiente de desenvolvimento ou rollback emergencial controlado.
  public async down(queryRunner: QueryRunner): Promise<void> {
    // Restaura EXECUTE para rls_auto_enable em PUBLIC, anon e authenticated.
    // GRANT TO PUBLIC restaura o comportamento padrão do PostgreSQL para
    // funções criadas sem REVOKE explícito.
    await queryRunner.query(`
      DO $$
      BEGIN
        GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC;
        GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO anon;
        GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    // Restaura EXECUTE para st_estimatedextent — um DO block por overload.
    // Motivo: DO block único com EXCEPTION engole os GRANTs restantes caso
    // uma assinatura não exista; blocos independentes garantem que cada
    // overload é restaurado mesmo que outro não exista no banco.

    await queryRunner.query(`
      DO $$
      BEGIN
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean)
          TO PUBLIC;
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean)
          TO anon;
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean)
          TO authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text)
          TO PUBLIC;
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text)
          TO anon;
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text)
          TO authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text)
          TO PUBLIC;
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text)
          TO anon;
        GRANT EXECUTE ON FUNCTION public.st_estimatedextent(text, text)
          TO authenticated;
      EXCEPTION
        WHEN undefined_function THEN NULL;
        WHEN undefined_object   THEN NULL;
      END;
      $$
    `);

    // Drop extensions schema somente se estiver vazio.
    // RESTRICT (comportamento padrão) impede o drop se houver objetos dentro.
    await queryRunner.query(`DROP SCHEMA IF EXISTS extensions RESTRICT`);
  }
}

// =============================================================================
// PASSO MANUAL — ALERTAS 1 e 2 (spatial_ref_sys RLS + PostGIS in Public)
// =============================================================================
//
// Para resolver completamente os alertas 1 e 2, é necessário mover PostGIS
// para o schema extensions. ISSO NÃO PODE SER FEITO VIA MIGRATION sem antes
// ajustar search_path — caso contrário ST_DWithin e ST_MakePoint param de funcionar.
//
// Procedimento seguro (testar em staging primeiro):
//
// PASSO A — Atualizar src/config/database.config.ts para incluir extensions no
// search_path da conexão TypeORM. Adicionar em TypeOrmModuleOptions:
//
//   extra: {
//     options: '-c search_path=extensions,public',
//   },
//
// PASSO B — Após deploy do código com search_path atualizado, executar no banco:
//
//   ALTER EXTENSION postgis SET SCHEMA extensions;
//
// PASSO C — Verificar que as queries funcionam após a mudança:
//
//   SELECT ST_DWithin(
//     ST_MakePoint(-46.6333, -23.5505)::geography,
//     ST_MakePoint(-46.6400, -23.5600)::geography,
//     10000
//   );
//
// PASSO D — Criar nova migration com ENABLE ROW LEVEL SECURITY ON spatial_ref_sys
// após confirmar que PostGIS está em extensions e o app funciona normalmente.
// =============================================================================
