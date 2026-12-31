-- Cada checkout de suscripción (preapproval de Mercado Pago) con el plan, ciclo y monto que se eligieron.
-- El plan recién pasa a la suscripción cuando se acredita su pago. Misma tabla que en el servicio de pagos.
-- estado: PENDIENTE (sin acreditar), ACREDITADO (el que cobra la suscripción) o REEMPLAZADO (lo dejó atrás otro).
-- cancelar/cancelado_en: hay que cancelarlo en Mercado Pago / ya se canceló.
CREATE TABLE IF NOT EXISTS subscription_checkouts (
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
CREATE INDEX IF NOT EXISTS idx_subscription_checkouts_sub_id ON subscription_checkouts (subscription_id);
