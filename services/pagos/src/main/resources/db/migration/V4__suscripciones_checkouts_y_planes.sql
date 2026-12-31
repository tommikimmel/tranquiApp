-- Cada checkout de suscripción (preapproval de Mercado Pago) con el plan, ciclo y monto que se eligieron.
-- El plan recién pasa a la suscripción cuando se acredita su pago.
-- estado: PENDIENTE (sin acreditar), ACREDITADO (el que cobra la suscripción) o REEMPLAZADO (lo dejó atrás otro).
-- cancelar/cancelado_en: hay que cancelarlo en Mercado Pago / ya se canceló.
CREATE TABLE subscription_checkouts (
  preapproval_id   VARCHAR(100)   PRIMARY KEY,
  subscription_id  BIGINT         NOT NULL,
  plan_id          BIGINT         NOT NULL,
  billing_cycle    VARCHAR(20)    NOT NULL,
  amount_ars       NUMERIC(12,2)  NOT NULL,
  estado           VARCHAR(20)    NOT NULL,
  cancelar         BOOLEAN        NOT NULL DEFAULT false,
  cancelado_en     TIMESTAMP,
  created_at       TIMESTAMP      NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX idx_subscription_checkouts_sub_id ON subscription_checkouts (subscription_id);

-- Marca de que la carga inicial desde el monolito ya se hizo. Una base que ya tiene datos no se vuelve a cargar.
-- Va antes de sembrar los planes, que si no contarían como datos.
CREATE TABLE carga_inicial_suscripciones (
  hecha_en  TIMESTAMP  NOT NULL DEFAULT now()
);
INSERT INTO carga_inicial_suscripciones (hecha_en)
SELECT now()
WHERE EXISTS (SELECT 1 FROM plans) OR EXISTS (SELECT 1 FROM features) OR EXISTS (SELECT 1 FROM plan_features)
   OR EXISTS (SELECT 1 FROM subscriptions) OR EXISTS (SELECT 1 FROM subscription_events)
   OR EXISTS (SELECT 1 FROM subscription_payments) OR EXISTS (SELECT 1 FROM invoices)
   OR EXISTS (SELECT 1 FROM invoice_sequences);

-- Planes iniciales (los de PlanService del monolito). Un plan que ya existe no se toca, ni sus funcionalidades.
INSERT INTO features (feature_key, name, description) VALUES
  ('recetas_electronicas', 'Recetas Electrónicas QBI2', 'Emisión legal de recetas y psicofármacos con firma digital integrada'),
  ('mp_split', 'Cobro Anticipado y Mercado Pago Split', 'Cobro automático de señas y honorarios con reducción de ausentismo'),
  ('google_meet', 'Google Meet & Calendario', 'Sincronización bidireccional de agenda y links automáticos de telemedicina'),
  ('historia_clinica', 'Historia Clínica Digital', 'Registro clínico, evoluciones, diagnósticos y adjuntos de pacientes'),
  ('agenda_compartida', 'Agenda y Turnero Online', 'Página pública de reserva y autogestión de turnos'),
  ('reportes', 'Reportes y Métricas Financieras', 'Estadísticas de pacientes, ingresos, cobros y ausentismo')
ON CONFLICT (feature_key) DO NOTHING;

-- Las secuencias pueden venir atrasadas si los datos se cargaron con su id.
SELECT setval('plans_id_seq', GREATEST((SELECT MAX(id) FROM plans), nextval('plans_id_seq')));
SELECT setval('plan_features_id_seq', GREATEST((SELECT MAX(id) FROM plan_features), nextval('plan_features_id_seq')));

WITH nuevos AS (
  INSERT INTO plans (id, code, name, description, price_ars, price_usd_ref, price_ars_anual, billing_period,
                     min_seats, requires_prescriber, is_active, effective_from)
  SELECT nextval('plans_id_seq'), v.code, v.name, v.description, v.price_ars, v.price_usd_ref, v.price_ars_anual,
         'monthly', v.min_seats, v.requires_prescriber, v.is_active, now()
  FROM (VALUES
    ('consultorio', 'Tranqui Consultorio',
     'Ideal para psicólogos y profesionales que buscan adquisición de pacientes por zona y software de gestión integral.',
     149500.00, 99.00, 1495000.00, 1, false, true),
    ('clinico', 'Tranqui Clínico',
     'Diseñado para psiquiatras y médicos: incluye recetas electrónicas oficiales QBI2 con firma digital y psicofármacos.',
     225000.00, 149.00, 2250000.00, 1, true, true),
    ('equipo', 'Tranqui Equipo',
     'Para clínicas y grupos de 3 o más profesionales: 15% de descuento por volumen con todas las herramientas.',
     382500.00, 250.00, NULL, 3, false, false)
  ) AS v (code, name, description, price_ars, price_usd_ref, price_ars_anual, min_seats, requires_prescriber, is_active)
  WHERE NOT EXISTS (SELECT 1 FROM plans p WHERE p.code = v.code)
  RETURNING id, code
)
INSERT INTO plan_features (id, plan_id, feature_key)
SELECT nextval('plan_features_id_seq'), n.id, f.feature_key
FROM nuevos n
CROSS JOIN (VALUES ('historia_clinica'), ('agenda_compartida'), ('mp_split'), ('google_meet'), ('reportes'),
                   ('recetas_electronicas')) AS f (feature_key)
WHERE f.feature_key <> 'recetas_electronicas' OR n.code <> 'consultorio';
