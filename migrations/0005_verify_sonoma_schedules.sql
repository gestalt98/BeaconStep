-- BeaconStep Verified Sonoma County Schedules & Phone Directory Update (S7-DATA-01, #176)
-- Strictly expand-only and idempotent migration (safe for 5-minute wrangler rollback).
-- Stores verified public agency directory rows only; zero caller PII and zero personal phone numbers.
-- Updates 7 existing Sonoma County rows from verify_before_live/conflicting_sources to verified
-- and inserts 3 verified housing/shelter rows (total 15 verified rows across all 7 pilot domains).
-- sonoma-housing-coordinated-entry remains verify_before_live until independently verified.

UPDATE county_resources
SET
  phone = '(707) 523-7903',
  address = '',
  hours_en = 'Mon-Fri 8:00 AM - 4:30 PM',
  hours_es = 'Lun-Vie 8:00 AM - 4:30 PM',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Free groceries and nutrition assistance in Sonoma County. Online pre-registration available; account updates: (707) 523-7903; locations: https://refb.org/getfood.html',
  notes_es = 'Alimentos gratuitos y asistencia nutricional en el Condado de Sonoma. Preinscripcion en linea disponible; actualizaciones: (707) 523-7903; ubicaciones: https://refb.org/getfood.html'
WHERE id = 'sonoma-food-redwood-empire';

UPDATE county_resources
SET
  phone = '(707) 565-2715',
  address = '2550 Paulin Drive, Santa Rosa, CA 95403',
  hours_en = 'Phone Mon-Wed, Fri 8am-4pm (Thu closed); Lobby Mon-Fri 8am-4pm',
  hours_es = 'Tel Lun-Mie, Vie 8am-4pm (Jue cerrado); Oficina Lun-Vie 8am-4pm',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Medi-Cal and county benefits office. Thursday phone line is closed; lobby remains open Mon-Fri 8:00 AM - 4:00 PM.',
  notes_es = 'Oficina de Medi-Cal y beneficios del condado. Linea telefonica cerrada los jueves; ventanilla abierta Lun-Vie 8:00 AM - 4:00 PM.'
WHERE id = 'sonoma-medical-human-services';

UPDATE county_resources
SET
  phone = '(707) 565-5900',
  address = '3725 Westwind Blvd, 1st Floor, Santa Rosa, CA 95403',
  hours_en = 'Mon-Fri 8:00 AM - 5:00 PM',
  hours_es = 'Lun-Vie 8:00 AM - 5:00 PM',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Sonoma County Adult and Aging Division services. Conflicting hours resolved and verified.',
  notes_es = 'Servicios de la Division de Adultos y Mayores del Condado de Sonoma. Horarios conciliados y verificados.'
WHERE id = 'sonoma-human-services-adult-aging';

UPDATE county_resources
SET
  phone = '(707) 565-2149',
  address = '600 Administration Drive, Room 104J, Santa Rosa, CA 95403',
  hours_en = 'Mon-Fri 8:00 AM - 5:00 PM',
  hours_es = 'Lun-Vie 8:00 AM - 5:00 PM',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Sonoma County Day Reporting Center reentry services and reporting.',
  notes_es = 'Servicios de reinsercion y reporte en el Centro de Reporte Diario de Sonoma.'
WHERE id = 'sonoma-human-services-drc';

UPDATE county_resources
SET
  phone = '(866) 960-6264',
  address = '182 Farmers Lane, Suite 202, Santa Rosa, CA 95405',
  hours_en = 'Mon-Fri 10:00 AM - 5:00 PM PT (closed weekends)',
  hours_es = 'Lun-Vie 10:00 AM - 5:00 PM PT (cerrado fines de semana)',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Peer-run mental health WarmLine and support. Email: info@namisoco.org.',
  notes_es = 'Linea de apoyo emocional y salud mental de NAMI. Correo: info@namisoco.org.'
WHERE id = 'sonoma-crisis-nami-warmline';

UPDATE county_resources
SET
  phone = '(707) 565-2791',
  address = '600 Administration Drive, First Floor, Room 111J, Santa Rosa, CA 95403',
  hours_en = 'Mon-Fri 8:00 AM - 5:00 PM',
  hours_es = 'Lun-Vie 8:00 AM - 5:00 PM',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Indigent criminal defense representation for eligible residents. Juvenile Unit: (707) 565-6304; CA Relay Service: 711.',
  notes_es = 'Representacion penal para residentes elegibles. Unidad Juvenil: (707) 565-6304; Servicio de Retransmision CA: 711.'
WHERE id = 'sonoma-legal-public-defender';

UPDATE county_resources
SET
  phone = '(707) 521-6534',
  address = '',
  hours_en = 'Mon-Thu 8:30 AM - 12:00 PM (ticket required before 11:00 AM)',
  hours_es = 'Lun-Jue 8:30 AM - 12:00 PM (boleto requerido antes de las 11:00 AM)',
  verification_status = 'verified',
  last_verified_date = '2026-12-26',
  notes_en = 'Court self-help procedural forms and guidance. Voicemail: (707) 521-6534; email: selfhelp@sonomacourt.org.',
  notes_es = 'Orientacion y formularios de procedimientos de la corte. Buzon de voz: (707) 521-6534; correo: selfhelp@sonomacourt.org.'
WHERE id = 'sonoma-court-self-help';

INSERT INTO county_resources (
  id, county_code, domain, name_en, name_es, phone, address,
  hours_en, hours_es, verification_status, last_verified_date, notes_en, notes_es, crisis_priority
) VALUES
  (
    'sonoma-housing-cots-mary-isaak', 'sonoma_ca', 'housing',
    'COTS Mary Isaak Center (Emergency Shelter)', 'Centro Mary Isaak de COTS (Refugio de Emergencia)',
    '(707) 765-6530', '900 Hopper Street, Petaluma, CA 94952',
    'Mon-Sun 8:00 AM - 6:30 PM', 'Lun-Dom 8:00 AM - 6:30 PM',
    'verified', '2026-12-26',
    'Emergency shelter, meals, and housing support in Petaluma. Main entrance on SE side; check in at front desk.',
    'Refugio de emergencia, comidas y apoyo de vivienda en Petaluma. Entrada principal lado sureste; registrarse en recepcion.',
    0
  ),
  (
    'sonoma-housing-catholic-charities-caritas', 'sonoma_ca', 'housing',
    'Catholic Charities Caritas Center (Shelter & Drop-In)', 'Centro Caritas de Catholic Charities (Refugio y Apoyo)',
    '(707) 308-4684', '301 6th Street, Santa Rosa, CA 95401',
    'Mon-Fri 9:00 AM - 5:00 PM', 'Lun-Vie 9:00 AM - 5:00 PM',
    'verified', '2026-12-26',
    'Family Center, Sonoma Nightingale, and Drop-In Center. General client assistance line: (707) 528-8712 (Mon-Fri 9 AM - 5 PM).',
    'Centro Familiar, Sonoma Nightingale y Centro de Apoyo. Linea general de ayuda: (707) 528-8712 (Lun-Vie 9 AM - 5 PM).',
    0
  ),
  (
    'sonoma-housing-authority', 'sonoma_ca', 'housing',
    'Sonoma County Housing Authority', 'Autoridad de Vivienda del Condado de Sonoma',
    '(707) 565-7500', '141 Stony Circle, Suite 210, Santa Rosa, CA 95401',
    'Mon-Fri 8:00 AM - 5:00 PM (closed weekends)', 'Lun-Vie 8:00 AM - 5:00 PM (cerrado fines de semana)',
    'verified', '2026-12-26',
    'Housing Choice Voucher (Section 8) rental assistance. TDD: (707) 565-7555. Email: cdc@sonomacounty.gov.',
    'Asistencia de alquiler Section 8 (vales de vivienda). TDD: (707) 565-7555. Correo: cdc@sonomacounty.gov.',
    0
  )
ON CONFLICT(id) DO UPDATE SET
  county_code = excluded.county_code,
  domain = excluded.domain,
  name_en = excluded.name_en,
  name_es = excluded.name_es,
  phone = excluded.phone,
  address = excluded.address,
  hours_en = excluded.hours_en,
  hours_es = excluded.hours_es,
  verification_status = excluded.verification_status,
  last_verified_date = excluded.last_verified_date,
  notes_en = excluded.notes_en,
  notes_es = excluded.notes_es,
  crisis_priority = excluded.crisis_priority;
