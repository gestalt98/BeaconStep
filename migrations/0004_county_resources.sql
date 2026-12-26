-- BeaconStep County Resource Catalog (S5-DATA-01, ADR-002, Rulings S5-1 & S5-2)
-- Strictly expand-only migration (safe for 5-minute wrangler rollback).
-- Stores public agency directory rows only; zero caller PII and zero personal phone numbers.

CREATE TABLE IF NOT EXISTS county_resources (
  id TEXT PRIMARY KEY,
  county_code TEXT NOT NULL,
  domain TEXT NOT NULL CHECK (
    domain IN (
      'housing',
      'food',
      'medical',
      'human_services',
      'mental_health_crisis',
      'legal_aid',
      'court'
    )
  ),
  name_en TEXT NOT NULL,
  name_es TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  hours_en TEXT NOT NULL,
  hours_es TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (
    verification_status IN ('verified', 'verify_before_live', 'conflicting_sources')
  ),
  last_verified_date TEXT,
  notes_en TEXT NOT NULL DEFAULT '',
  notes_es TEXT NOT NULL DEFAULT '',
  crisis_priority INTEGER NOT NULL DEFAULT 0 CHECK (crisis_priority IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_county_resources_county_status
  ON county_resources (county_code, verification_status, crisis_priority DESC);

CREATE INDEX IF NOT EXISTS idx_county_resources_county_domain
  ON county_resources (county_code, domain);

-- Canonical Sonoma County 7-domain pilot seed (sonoma_ca).
-- Only 988, 911, and verified Legal Aid of Sonoma County lines carry status='verified'.
-- All 5 S5-HUMAN-01 schedules and unverified offices stay gated as verify_before_live / conflicting_sources.

INSERT OR IGNORE INTO county_resources (
  id, county_code, domain, name_en, name_es, phone, address,
  hours_en, hours_es, verification_status, last_verified_date, notes_en, notes_es, crisis_priority
) VALUES
  (
    'sonoma-crisis-988', 'sonoma_ca', 'mental_health_crisis',
    '988 Suicide and Crisis Lifeline', 'Linea 988 de Prevencion del Suicidio y Crisis',
    '988', '', '24/7', '24/7', 'verified', '2026-12-22',
    'Call or text 988 for free, confidential mental health crisis support.',
    'Llame o envie mensaje al 988 para apoyo gratuito y confidencial en crisis.', 1
  ),
  (
    'sonoma-crisis-911', 'sonoma_ca', 'mental_health_crisis',
    '911 Emergency Services', 'Servicios de Emergencia 911',
    '911', '', '24/7', '24/7', 'verified', '2026-12-22',
    'Immediate life-safety, medical, or fire emergencies.',
    'Emergencias inmediatas de vida, salud o incendio.', 1
  ),
  (
    'sonoma-legal-aid-main', 'sonoma_ca', 'legal_aid',
    'Legal Aid of Sonoma County (Main)', 'Legal Aid del Condado de Sonoma (Principal)',
    '(707) 542-1290', '', 'Mon-Fri business hours', 'Lun-Vie horario laboral',
    'verified', '2026-12-22',
    'Free civil legal aid intake for Sonoma County residents.',
    'Ayuda legal civil gratuita para residentes del Condado de Sonoma.', 0
  ),
  (
    'sonoma-legal-aid-housing', 'sonoma_ca', 'legal_aid',
    'Legal Aid of Sonoma County (Housing)', 'Legal Aid del Condado de Sonoma (Vivienda)',
    '(707) 843-4432', '', 'Mon-Fri business hours', 'Lun-Vie horario laboral',
    'verified', '2026-12-22',
    'Eviction defense and housing rights intake.',
    'Defensa contra desalojos y derechos de vivienda.', 0
  ),
  (
    'sonoma-legal-aid-elder', 'sonoma_ca', 'legal_aid',
    'Legal Aid of Sonoma County (Elder 60+)', 'Legal Aid del Condado de Sonoma (Mayores 60+)',
    '(707) 340-5610', '', 'Mon-Fri business hours', 'Lun-Vie horario laboral',
    'verified', '2026-12-22',
    'Civil legal help for adults age 60 and older.',
    'Ayuda legal civil para adultos de 60 anos o mas.', 0
  ),
  (
    'sonoma-housing-coordinated-entry', 'sonoma_ca', 'housing',
    'Sonoma County Coordinated Entry', 'Entrada Coordinada del Condado de Sonoma',
    'TBD_VERIFY', '', 'Pending S5-HUMAN-01 check', 'Pendiente verificacion S5-HUMAN-01',
    'verify_before_live', NULL,
    'Confirm intake window, walk-in vs. phone schedule before live display.',
    'Confirmar horario de admision presencial y telefonica antes de publicar.', 0
  ),
  (
    'sonoma-food-redwood-empire', 'sonoma_ca', 'food',
    'Redwood Empire Food Bank', 'Banco de Alimentos Redwood Empire',
    'TBD_VERIFY', '', 'Pending verification', 'Pendiente verificacion',
    'verify_before_live', NULL,
    'Free groceries and nutrition assistance in Sonoma County.',
    'Alimentos gratuitos y asistencia nutricional en el Condado de Sonoma.', 0
  ),
  (
    'sonoma-medical-human-services', 'sonoma_ca', 'medical',
    'Sonoma County Medi-Cal and Benefits', 'Medi-Cal y Beneficios del Condado de Sonoma',
    'TBD_VERIFY', '', 'Pending S5-HUMAN-01 Thu check', 'Pendiente verificacion jueves S5-HUMAN-01',
    'verify_before_live', NULL,
    'Confirm Thursday phone hours before live display.',
    'Confirmar horario telefonico de los jueves antes de publicar.', 0
  ),
  (
    'sonoma-human-services-adult-aging', 'sonoma_ca', 'human_services',
    'Sonoma County Adult and Aging Division', 'Division de Adultos y Mayores de Sonoma',
    'TBD_VERIFY', '', 'Conflicting public hours', 'Horarios publicos en conflicto',
    'conflicting_sources', NULL,
    'Reconcile conflicting county page hours before live display.',
    'Conciliar horarios en conflicto antes de publicar.', 0
  ),
  (
    'sonoma-human-services-drc', 'sonoma_ca', 'human_services',
    'Sonoma County Day Reporting Center', 'Centro de Reporte Diario de Sonoma',
    'TBD_VERIFY', '', 'Pending S5-HUMAN-01 check', 'Pendiente verificacion S5-HUMAN-01',
    'verify_before_live', NULL,
    'Confirm operating days, drop-in times, and holidays before live display.',
    'Confirmar dias habiles, visitas sin cita y feriados antes de publicar.', 0
  ),
  (
    'sonoma-crisis-nami-warmline', 'sonoma_ca', 'mental_health_crisis',
    'NAMI Sonoma County WarmLine', 'Linea de Apoyo NAMI Condado de Sonoma',
    'TBD_VERIFY', '', 'Pending S5-HUMAN-01 check', 'Pendiente verificacion S5-HUMAN-01',
    'verify_before_live', NULL,
    'Confirm live-answer hours vs. voicemail callback windows before live display.',
    'Confirmar horario con personal en vivo vs. buzon antes de publicar.', 0
  ),
  (
    'sonoma-legal-public-defender', 'sonoma_ca', 'legal_aid',
    'Sonoma County Public Defender Office', 'Oficina del Defensor Publico de Sonoma',
    'TBD_VERIFY', '', 'Pending verification', 'Pendiente verificacion',
    'verify_before_live', NULL,
    'Indigent criminal defense representation for eligible residents.',
    'Representacion penal para residentes elegibles.', 0
  ),
  (
    'sonoma-court-self-help', 'sonoma_ca', 'court',
    'Sonoma County Superior Court Self-Help', 'Centro de Autoayuda del Tribunal Superior de Sonoma',
    'TBD_VERIFY', '', 'Pending verification', 'Pendiente verificacion',
    'verify_before_live', NULL,
    'Court clerk and self-help procedural forms information.',
    'Informacion de formularios y procedimientos de la corte.', 0
  );
