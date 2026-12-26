// Cloudflare D1 County Resource Store Adapter (S5-DATA-01, ADR-002, Rulings S5-1 & S5-2)
// Parameterized SQL queries only; zero KV namespaces; zero caller PII.

import type {
  CountyResourceDomain,
  CountyResourceRecord,
  VerificationStatus,
} from "../../core/county-resources.js";
import { validateCountyResourceRecord } from "../../core/county-resources.js";
import type { D1DatabaseLike } from "./d1-milestone-store.js";

export interface CountyResourceStore {
  listVerifiedResources(
    countyCode: string,
    domain?: CountyResourceDomain,
  ): Promise<CountyResourceRecord[]>;
  getVerifiedResourceById(id: string): Promise<CountyResourceRecord | null>;
  listAllResources(countyCode: string): Promise<CountyResourceRecord[]>;
}

interface RawCountyResourceRow {
  id: string;
  county_code: string;
  domain: string;
  name_en: string;
  name_es: string;
  phone: string;
  address: string | null;
  hours_en: string;
  hours_es: string;
  verification_status: string;
  last_verified_date: string | null;
  notes_en: string | null;
  notes_es: string | null;
  crisis_priority: number;
}

function toRecord(row: RawCountyResourceRow): CountyResourceRecord | null {
  const candidate: CountyResourceRecord = {
    id: row.id,
    county_code: row.county_code,
    domain: row.domain as CountyResourceDomain,
    name_en: row.name_en,
    name_es: row.name_es,
    phone: row.phone,
    address: row.address ?? "",
    hours_en: row.hours_en,
    hours_es: row.hours_es,
    verification_status: row.verification_status as VerificationStatus,
    last_verified_date: row.last_verified_date ?? null,
    notes_en: row.notes_en ?? "",
    notes_es: row.notes_es ?? "",
    crisis_priority: row.crisis_priority === 1 ? 1 : 0,
  };
  return validateCountyResourceRecord(candidate).ok ? candidate : null;
}

export class D1CountyResourceStore implements CountyResourceStore {
  private readonly db: D1DatabaseLike;

  constructor(db: D1DatabaseLike) {
    this.db = db;
  }

  async listVerifiedResources(
    countyCode: string,
    domain?: CountyResourceDomain,
  ): Promise<CountyResourceRecord[]> {
    const query = domain
      ? "SELECT id, county_code, domain, name_en, name_es, phone, address, hours_en, hours_es, " +
        "verification_status, last_verified_date, notes_en, notes_es, crisis_priority " +
        "FROM county_resources WHERE county_code = ? AND verification_status = 'verified' AND domain = ? " +
        "ORDER BY crisis_priority DESC, domain ASC, id ASC"
      : "SELECT id, county_code, domain, name_en, name_es, phone, address, hours_en, hours_es, " +
        "verification_status, last_verified_date, notes_en, notes_es, crisis_priority " +
        "FROM county_resources WHERE county_code = ? AND verification_status = 'verified' " +
        "ORDER BY crisis_priority DESC, domain ASC, id ASC";

    const stmt = domain
      ? this.db.prepare(query).bind(countyCode, domain)
      : this.db.prepare(query).bind(countyCode);

    const res = await stmt.all<RawCountyResourceRow>();
    const validated: CountyResourceRecord[] = [];
    for (const row of res.results) {
      const rec = toRecord(row);
      if (rec) {
        validated.push(rec);
      }
    }
    return validated;
  }

  async getVerifiedResourceById(id: string): Promise<CountyResourceRecord | null> {
    const cleanId = id.trim();
    if (!cleanId) {
      return null;
    }
    const row = await this.db
      .prepare(
        "SELECT id, county_code, domain, name_en, name_es, phone, address, hours_en, hours_es, " +
          "verification_status, last_verified_date, notes_en, notes_es, crisis_priority " +
          "FROM county_resources WHERE id = ? AND verification_status = 'verified'",
      )
      .bind(cleanId)
      .first<RawCountyResourceRow>();
    if (!row) {
      return null;
    }
    return toRecord(row);
  }

  async listAllResources(countyCode: string): Promise<CountyResourceRecord[]> {
    const res = await this.db
      .prepare(
        "SELECT id, county_code, domain, name_en, name_es, phone, address, hours_en, hours_es, " +
          "verification_status, last_verified_date, notes_en, notes_es, crisis_priority " +
          "FROM county_resources WHERE county_code = ? ORDER BY crisis_priority DESC, domain ASC, id ASC",
      )
      .bind(countyCode)
      .all<RawCountyResourceRow>();
    const validated: CountyResourceRecord[] = [];
    for (const row of res.results) {
      const rec = toRecord(row);
      if (rec) {
        validated.push(rec);
      }
    }
    return validated;
  }
}
