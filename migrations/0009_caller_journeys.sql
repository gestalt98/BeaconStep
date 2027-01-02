-- BeaconStep Recovery Journeys Navigation State (S9-DB-01, #270, Ruling S9-1)
-- Strictly expand-only and idempotent migration (0008_blinded_proof_graph.sql remains reserved per Ruling S8-2).
-- Zone 2 coarse enum navigation state ONLY: zero PII, zero raw phone numbers, zero free-text stories,
-- and zero health-provider IDs linked to anon_id (User-Held Contact Pattern).

CREATE TABLE IF NOT EXISTS caller_journeys (
  anon_id TEXT NOT NULL,
  journey_key TEXT NOT NULL CHECK (
    journey_key IN (
      'food',
      'county_assistance',
      'id_recovery',
      'free_cell_phone',
      'medi_cal',
      'mental_health',
      'housing',
      'legal_aid',
      'court'
    )
  ),
  current_step INTEGER NOT NULL DEFAULT 1 CHECK (current_step >= 1),
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN (
      'active',
      'referral_sent',
      'awaiting_followup',
      'barrier_plan_b',
      'completed',
      'paused'
    )
  ),
  barrier_count INTEGER NOT NULL DEFAULT 0 CHECK (barrier_count >= 0),
  sms_slot INTEGER CHECK (sms_slot IS NULL OR (sms_slot >= 1 AND sms_slot <= 9)),
  locale TEXT NOT NULL DEFAULT 'en-US' CHECK (locale IN ('en-US', 'es-US')),
  followup_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (followup_opt_in IN (0, 1)),
  next_followup_at TEXT,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (anon_id, journey_key)
);

CREATE INDEX IF NOT EXISTS idx_caller_journeys_anon_status
  ON caller_journeys (anon_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_caller_journeys_followup
  ON caller_journeys (followup_opt_in, next_followup_at)
  WHERE followup_opt_in = 1 AND next_followup_at IS NOT NULL;
