-- Popula o banco com volume para medir a busca por raio.
-- Uso SOMENTE em banco descartável:
--   docker exec -i lfg_volley_postgres_e2e psql -U postgres -d lfg_volley_e2e < scripts/bench-nearby-seed.sql
TRUNCATE ratings, match_players, alerts, push_tokens, matches, users CASCADE;

INSERT INTO users (id, email, name)
SELECT gen_random_uuid(), 'bench' || i || '@falta1.dev', 'Bench ' || i
FROM generate_series(1, 2000) i;

-- 200 mil partidas concentradas em 10 capitais (como dados reais), 70% já encerradas
INSERT INTO matches (
  organizer_id, modality, location_name, location_address, latitude, longitude,
  scheduled_at, confirmation_deadline, min_players, max_players, status
)
SELECT
  u.ids[1 + i % 2000],
  'V4', 'Quadra ' || i, 'Endereço ' || i,
  round((c.lat[1 + i % 10] - 0.5 + random())::numeric, 7),
  round((c.lng[1 + i % 10] - 0.5 + random())::numeric, 7),
  now() + (CASE WHEN (i / 10) % 10 < 7 THEN -1 ELSE 1 END) * (random() * interval '90 days') + interval '1 hour',
  now() + (CASE WHEN (i / 10) % 10 < 7 THEN -1 ELSE 1 END) * (random() * interval '30 days'),
  8, 10,
  (CASE WHEN (i / 10) % 10 < 7 THEN 'CLOSED' WHEN (i / 10) % 10 = 7 THEN 'CANCELLED' WHEN (i / 10) % 10 = 8 THEN 'OPEN' ELSE 'CONFIRMED' END)::match_status_enum
FROM generate_series(1, 200000) i,
  (SELECT array_agg(id) AS ids FROM users) u,
  (SELECT
    ARRAY[-23.55, -22.90, -19.92, -25.43, -30.03, -12.97, -8.05, -3.73, -15.79, -3.10] AS lat,
    ARRAY[-46.63, -43.20, -43.94, -49.27, -51.22, -38.50, -34.90, -38.52, -47.88, -60.02] AS lng
  ) c;

-- Inscrições: 8 por partida em 50 mil partidas
INSERT INTO match_players (match_id, user_id, status)
SELECT m.id, u.ids[1 + (m.rn * 7 + s * 13) % 2000], 'CONFIRMED'
FROM (SELECT id, row_number() OVER () AS rn FROM matches LIMIT 50000) m
CROSS JOIN generate_series(0, 7) s
CROSS JOIN (SELECT array_agg(id) AS ids FROM users) u
ON CONFLICT DO NOTHING;

ANALYZE;
