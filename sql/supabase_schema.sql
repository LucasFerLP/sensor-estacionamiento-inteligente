-- ============================================================
-- Sensor de Estacionamiento Inteligente — Base de datos
-- Ejecutar UNA VEZ en Supabase: Dashboard > SQL Editor > New query
-- ============================================================

-- Tabla donde se guarda cada lectura enviada por el Arduino.
create table if not exists public.lecturas (
  id            bigint generated always as identity primary key,
  creado_en     timestamptz not null default now(),   -- momento de la lectura
  distancia_cm  real        not null check (distancia_cm >= 0),
  zona          text        not null check (zona in (
                  'LIBRE',
                  'PRECAUCION_LEVE',
                  'PRECAUCION_MEDIA',
                  'PELIGRO',
                  'PELIGRO_MAXIMO'
                ))
);

-- Índice para consultar rápido "las últimas lecturas".
create index if not exists lecturas_creado_en_idx
  on public.lecturas (creado_en desc);

-- Permiso para que la API pública (rol "anon", usado por la clave
-- publishable) pueda acceder a la tabla. Solo leer e insertar.
grant usage on schema public to anon;
grant select, insert on table public.lecturas to anon;

-- Seguridad (Row Level Security).
-- La clave pública (anon) solo puede INSERTAR lecturas (el puente)
-- y LEERLAS (la página web). No puede modificar ni borrar.
alter table public.lecturas enable row level security;

drop policy if exists "anon puede insertar lecturas" on public.lecturas;
create policy "anon puede insertar lecturas"
  on public.lecturas for insert
  to anon
  with check (true);

drop policy if exists "anon puede leer lecturas" on public.lecturas;
create policy "anon puede leer lecturas"
  on public.lecturas for select
  to anon
  using (true);
