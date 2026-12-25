-- Tablas propias. Las de sesión y usuario ("user", "session", "account", "verification") las crea Better Auth.
create table if not exists progress (
  user_id text primary key references "user"(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists reminder (
  user_id text primary key references "user"(id) on delete cascade,
  at_time text not null check (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text not null,
  push boolean not null default true,
  email boolean not null default false,
  last_sent date
);

create table if not exists push_subscription (
  endpoint text primary key,
  user_id text not null references "user"(id) on delete cascade,
  p256dh text not null,
  auth text not null
);

-- last_sent es de las notificaciones; el email lleva su propia reserva para poder reintentarlo sin repetir la notificación.
alter table reminder add column if not exists last_email date;

-- Pruebas de envío por persona, canal y día (UTC).
create table if not exists test_send (
  user_id text not null references "user"(id) on delete cascade,
  channel text not null check (channel in ('push', 'email')),
  day date not null,
  sent integer not null,
  primary key (user_id, channel, day)
);

-- Tope global de emails de prueba. No depende de "user": borrar la cuenta no lo reinicia.
create table if not exists test_email_total (
  day date primary key,
  sent integer not null
);
