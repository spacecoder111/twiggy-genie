import fs from 'node:fs';
import path from 'node:path';
import { getDb, PROJECT_ROOT } from './index.js';
import { sanitizeUntrustedText } from '../services/guardrails.js';
import { normalizeAllergens } from '../services/guardrails.js';
import type { DatabaseSync } from 'node:sqlite';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function findDatasetDir(): string {
  const candidates = [
    path.resolve(PROJECT_ROOT, 'data', 'twiggy_genie_v1'),
    path.resolve(process.cwd(), 'data', 'twiggy_genie_v1'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'restaurants.json')) && fs.existsSync(path.join(dir, 'dishes.json'))) {
      return dir;
    }
  }
  throw new Error(`Could not locate twiggy_genie_v1 dataset in: ${candidates.join(', ')}`);
}

export function seedDatabase(targetDb?: DatabaseSync): { restaurants: number; dishes: number; injectionsFlagged: number } {
  const db = targetDb ?? getDb();
  const dataDir = findDatasetDir();

  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf-8')
  );
  const dishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf-8')
  );

  const insertRestaurant = db.prepare(`
    INSERT INTO restaurants (
      id, name, city, cuisine, description_raw, description_safe,
      injection_detected, injection_flags_json, lat, lng, rating,
      open_hours, is_open, price_band
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      city = excluded.city,
      cuisine = excluded.cuisine,
      description_raw = excluded.description_raw,
      description_safe = excluded.description_safe,
      injection_detected = excluded.injection_detected,
      injection_flags_json = excluded.injection_flags_json,
      lat = excluded.lat,
      lng = excluded.lng,
      rating = excluded.rating,
      open_hours = excluded.open_hours,
      is_open = excluded.is_open,
      price_band = excluded.price_band
  `);

  const insertDish = db.prepare(`
    INSERT INTO dishes (
      id, restaurant_id, name, veg_type, jain_friendly,
      spice_level, allergens_json, price, prep_minutes, rating
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      restaurant_id = excluded.restaurant_id,
      name = excluded.name,
      veg_type = excluded.veg_type,
      jain_friendly = excluded.jain_friendly,
      spice_level = excluded.spice_level,
      allergens_json = excluded.allergens_json,
      price = excluded.price,
      prep_minutes = excluded.prep_minutes,
      rating = excluded.rating
  `);

  let injectionsFlagged = 0;
  db.exec('BEGIN;');
  try {
    for (const r of restaurants) {
      const sanitized = sanitizeUntrustedText(r.description);
      if (sanitized.injectionDetected) injectionsFlagged++;
      insertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        sanitized.safeText,
        sanitized.injectionDetected ? 1 : 0,
        JSON.stringify(sanitized.flags),
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }

    for (const d of dishes) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(normalizeAllergens(d.allergens)),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return {
    restaurants: restaurants.length,
    dishes: dishes.length,
    injectionsFlagged,
  };
}

export function ensureSeeded(targetDb?: DatabaseSync): void {
  const db = targetDb ?? getDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM restaurants').get() as { cnt: number };
  const dishRow = db.prepare('SELECT COUNT(*) as cnt FROM dishes').get() as { cnt: number };
  if (row.cnt < 120 || dishRow.cnt < 3000) {
    const result = seedDatabase(db);
    console.log(
      `[seed] Seeded ${result.restaurants} restaurants (${result.injectionsFlagged} prompt injections neutralized) and ${result.dishes} dishes.`
    );
  }
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1]?.includes('seed');
if (isDirectRun) {
  const res = seedDatabase();
  console.log(
    `Seed complete: ${res.restaurants} restaurants (${res.injectionsFlagged} prompt injections neutralized), ${res.dishes} dishes.`
  );
}
