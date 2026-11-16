-- Relatório do piloto. Somente leitura: pode rodar direto em produção.
--   psql "$DATABASE_URL" -f scripts/pilot-metrics.sql
-- Exclui os jogadores fictícios do seed de demonstração.

\echo '== Usuários =='
SELECT
  COUNT(*) AS cadastrados,
  COUNT(*) FILTER (WHERE self_level IS NOT NULL) AS perfil_completo,
  COUNT(*) FILTER (WHERE no_show_count > 0) AS com_furo
FROM users
WHERE email NOT LIKE '%@falta1.dev';

\echo '== Partidas por status =='
SELECT m.status, COUNT(*) AS partidas
FROM matches m
JOIN users u ON u.id = m.organizer_id
WHERE u.email NOT LIKE '%@falta1.dev'
GROUP BY m.status
ORDER BY partidas DESC;

\echo '== Partidas que fecharam quórum =='
SELECT
  COUNT(*) FILTER (WHERE m.status IN ('CONFIRMED', 'CLOSED')) AS confirmadas,
  COUNT(*) AS total,
  ROUND(100.0 * COUNT(*) FILTER (WHERE m.status IN ('CONFIRMED', 'CLOSED'))
    / NULLIF(COUNT(*), 0), 1) AS percentual
FROM matches m
JOIN users u ON u.id = m.organizer_id
WHERE u.email NOT LIKE '%@falta1.dev';

\echo '== Inscrições por status =='
SELECT mp.status, COUNT(*) AS inscricoes
FROM match_players mp
JOIN users u ON u.id = mp.user_id
WHERE u.email NOT LIKE '%@falta1.dev'
GROUP BY mp.status
ORDER BY inscricoes DESC;

\echo '== Avaliações =='
SELECT
  COUNT(*) AS avaliacoes,
  COUNT(DISTINCT r.rater_id) AS avaliadores,
  COUNT(DISTINCT r.match_id) AS partidas_avaliadas
FROM ratings r
JOIN users u ON u.id = r.rater_id
WHERE u.email NOT LIKE '%@falta1.dev';

\echo '== Push =='
SELECT
  COUNT(*) FILTER (WHERE pt.active) AS tokens_ativos,
  COUNT(*) FILTER (WHERE NOT pt.active) AS tokens_inativos
FROM push_tokens pt
JOIN users u ON u.id = pt.user_id
WHERE u.email NOT LIKE '%@falta1.dev';
