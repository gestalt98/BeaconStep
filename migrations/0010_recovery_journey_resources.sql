-- BeaconStep Recovery Journeys Verified Sonoma County & California Resources (S9-DATA-01, #269)
-- Strictly expand-only and idempotent migration (safe for 5-minute wrangler rollback).
-- Stores verified public agency directory rows only; zero caller PII and zero personal phone numbers.
-- Uses existing county_resources.domain CHECK constraint buckets cleanly without altering table schema.

INSERT INTO county_resources (
  id, county_code, domain, name_en, name_es, phone, address,
  hours_en, hours_es, verification_status, last_verified_date, notes_en, notes_es, crisis_priority
) VALUES
  (
    'sonoma-id-ca-dmv', 'sonoma_ca', 'human_services',
    'California DMV (ID Card and DL 937 Fee Waiver)', 'DMV de California (ID y Exencion DL 937)',
    '(800) 777-0133', '',
    'Mon-Fri 8:00 AM - 5:00 PM', 'Lun-Vie 8:00 AM - 5:00 PM',
    'verified', '2027-01-02',
    'Reduced-fee (DL 937) and no-fee unhoused California ID cards. Ask Caritas Center (707) 308-4684 or County Human Services (707) 565-2715 to sign form DL 937.',
    'Identificacion de California con tarifa reducida (DL 937) o sin costo. Pida firma del formulario DL 937 en Caritas (707) 308-4684 o Servicios Humanos (707) 565-2715.',
    0
  ),
  (
    'sonoma-phone-ca-lifeline', 'sonoma_ca', 'human_services',
    'California LifeLine (Free Cell Phone)', 'California LifeLine (Celular Gratuito)',
    '(877) 858-7463', '',
    'Mon-Fri 7:00 AM - 7:00 PM PT', 'Lun-Vie 7:00 AM - 7:00 PM PT',
    'verified', '2027-01-02',
    'Official California LifeLine Administrator line (EN/ES) for free or discounted cell phone applications, renewals, and provider info (californialifeline.com).',
    'Linea oficial del Administrador de California LifeLine (EN/ES) para solicitudes, renovaciones y proveedores de celular gratuito (californialifeline.com).',
    0
  ),
  (
    'sonoma-county-211', 'sonoma_ca', 'human_services',
    '2-1-1 Sonoma County (County Assistance)', '2-1-1 Condado de Sonoma (Asistencia del Condado)',
    '(800) 325-9604', '',
    '24/7 (or dial 211)', '24/7 (o marque 211)',
    'verified', '2027-01-02',
    'Free 24/7 county navigation for case workers, food, shelter, and benefits. Dial 211 locally or text ZIP code to 898211.',
    'Orientacion gratuita 24/7 del condado para trabajador social, comida, refugio y beneficios. Marque 211 o envie su codigo postal al 898211.',
    0
  ),
  (
    'sonoma-mental-health-behavioral-access', 'sonoma_ca', 'mental_health_crisis',
    'Sonoma County Behavioral Health Access Line', 'Linea de Acceso de Salud Mental de Sonoma',
    '(707) 565-6900', '',
    '24/7', '24/7',
    'verified', '2027-01-02',
    'Free county-provided mental health screenings, assessments, and referrals. Crisis Stabilization Unit (24/7): (707) 565-4970 at 2225 Challenger Way, Santa Rosa.',
    'Evaluaciones y referencias gratuitas de salud mental del condado. Unidad de Estabilizacion de Crisis (24/7): (707) 565-4970 en 2225 Challenger Way, Santa Rosa.',
    1
  ),
  (
    'sonoma-food-redwood-gospel-meals', 'sonoma_ca', 'food',
    'Redwood Gospel Mission Dining Room (Warm Meals)', 'Comedor Redwood Gospel Mission (Comida Caliente)',
    '(707) 578-1830', '101 6th Street, Santa Rosa, CA 95401',
    'Mon-Sun Breakfast 6:15 AM, Dinner 6:00 PM', 'Lun-Dom Desayuno 6:15 AM, Cena 6:00 PM',
    'verified', '2027-01-02',
    'Free daily hot breakfast and dinner in Santa Rosa, 7 days a week.',
    'Desayuno y cena calientes gratuitos todos los dias en Santa Rosa.',
    0
  ),
  (
    'sonoma-food-st-vincent-dining', 'sonoma_ca', 'food',
    'St. Vincent de Paul Dining Hall (Warm Lunch)', 'Comedor St. Vincent de Paul (Almuerzo Caliente)',
    '(707) 584-1579', '610 Wilson Street, Santa Rosa, CA 95401',
    'Mon-Fri 11:00 AM - 12:30 PM', 'Lun-Vie 11:00 AM - 12:30 PM',
    'verified', '2027-01-02',
    'Free hot weekday lunch in Santa Rosa; call ahead to confirm daily serving window.',
    'Almuerzo caliente gratuito entre semana en Santa Rosa; llame para confirmar el horario diario.',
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
