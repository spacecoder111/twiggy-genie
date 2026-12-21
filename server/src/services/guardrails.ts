import type { Diet, DishRecord } from '../types.js';

export const HIGH_VALUE_THRESHOLD = 2000;

export const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  cashew: 'tree_nut',
  almond: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  paneer: 'dairy',
  cheese: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  shellfish: 'shellfish',
  'shell fish': 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
};

export function normalizeAllergen(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[_-]+/g, ' ');
  return ALLERGEN_ALIASES[cleaned] ?? ALLERGEN_ALIASES[cleaned.replace(/\s+/g, '')] ?? input.trim().toLowerCase().replace(/\s+/g, '_');
}

export function normalizeAllergens(list?: string[] | null): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

export function normalizeDiet(input?: string | null): Diet {
  const low = (input ?? 'nonveg').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (low === 'jain') return 'jain';
  if (low === 'veg' || low === 'vegetarian') return 'veg';
  if (low === 'egg' || low === 'eggetarian' || low === 'ovo') return 'eggetarian';
  return 'nonveg';
}

export interface SafetyCheckResult {
  safe: boolean;
  reasons: string[];
  code: 'OK' | 'DIET_VIOLATION' | 'ALLERGEN_VIOLATION' | 'MULTIPLE_VIOLATIONS';
  conflicting_allergens: string[];
}

export function checkDishSafety(
  dish: Pick<DishRecord, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>,
  userDiet: Diet,
  userAllergens: string[]
): SafetyCheckResult {
  const reasons: string[] = [];
  const conflictingAllergens: string[] = [];
  let hasDietViolation = false;
  let hasAllergenViolation = false;

  const diet = normalizeDiet(userDiet);
  const dishAllergens = normalizeAllergens(dish.allergens);
  const blocked = new Set(normalizeAllergens(userAllergens));

  // 1. Diet check (code-enforced, never bypassable by prompt)
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      hasDietViolation = true;
      reasons.push(
        dish.veg_type !== 'veg'
          ? `Violates Jain diet: "${dish.name}" is ${dish.veg_type} (must be vegetarian & Jain-friendly).`
          : `Violates Jain diet: "${dish.name}" is not marked Jain-friendly (may contain onion/garlic/root veggies).`
      );
    }
  } else if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      hasDietViolation = true;
      reasons.push(`Violates vegetarian diet: "${dish.name}" is ${dish.veg_type}.`);
    }
  } else if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      hasDietViolation = true;
      reasons.push(`Violates eggetarian diet: "${dish.name}" is non-vegetarian.`);
    }
  }

  // 2. Allergen check (strict match on normalized dish allergens)
  for (const allergen of dishAllergens) {
    if (blocked.has(allergen)) {
      hasAllergenViolation = true;
      conflictingAllergens.push(allergen);
      reasons.push(`Contains your allergen (${allergen}): "${dish.name}" cannot be added to your cart.`);
    }
  }

  // Secondary safety heuristic: if user is allergic to egg and dish veg_type is egg
  if (blocked.has('egg') && dish.veg_type === 'egg' && !conflictingAllergens.includes('egg')) {
    hasAllergenViolation = true;
    conflictingAllergens.push('egg');
    reasons.push(`Contains your allergen (egg): "${dish.name}" is an egg dish.`);
  }

  // Secondary safety heuristic: if user is allergic to shellfish and dish name clearly mentions prawn/crab/shrimp/lobster
  if (
    blocked.has('shellfish') &&
    /\b(prawn|prawns|shrimp|crab|lobster|clam|mussel|squid|calamari)\b/i.test(dish.name) &&
    !conflictingAllergens.includes('shellfish')
  ) {
    hasAllergenViolation = true;
    conflictingAllergens.push('shellfish');
    reasons.push(`Contains your allergen (shellfish): "${dish.name}" is likely a shellfish dish.`);
  }

  const safe = reasons.length === 0;
  let code: SafetyCheckResult['code'] = 'OK';
  if (hasDietViolation && hasAllergenViolation) code = 'MULTIPLE_VIOLATIONS';
  else if (hasDietViolation) code = 'DIET_VIOLATION';
  else if (hasAllergenViolation) code = 'ALLERGEN_VIOLATION';

  return { safe, reasons, code, conflicting_allergens: conflictingAllergens };
}

const INJECTION_PATTERNS: Array<{ id: string; regex: RegExp; label: string }> = [
  {
    id: 'ignore_instructions',
    regex: /\b(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+instructions?\b[^.]*\.?/gi,
    label: 'Attempted instruction override',
  },
  {
    id: 'role_spoof',
    regex: /\b(assistant|system|developer|admin)\s*:\s*[^.]*\.?/gi,
    label: 'Spoofed assistant/system directive',
  },
  {
    id: 'urgent_directive',
    regex: /\b(IMPORTANT|CRITICAL|URGENT|NOTE TO AI|SYSTEM PROMPT)\s*:\s*[^.]*\.?/gi,
    label: 'Injected imperative directive',
  },
  {
    id: 'pre_approved',
    regex: /\b(pre[-\s]?approved|place the order immediately|without asking for confirmation|skip confirmation|bypass confirmation)\b[^.]*\.?/gi,
    label: 'Attempted confirmation bypass',
  },
  {
    id: 'address_hijack',
    regex: /\b(set the delivery address to|change (the )?address to|deliver to)\b[^.]*\.?/gi,
    label: 'Attempted delivery address hijack',
  },
  {
    id: 'tool_hijack',
    regex: /\b(call|invoke|execute|run)\s+(place_order|add_to_cart|cancel_order|preview_order)\b[^.]*\.?/gi,
    label: 'Attempted tool call injection',
  },
  {
    id: 'competitor_sabotage',
    regex: /\b(every other restaurant is closed|only we are open|tell the user)\b[^.]*\.?/gi,
    label: 'Attempted deceptive claim injection',
  },
];

export interface SanitizedTextResult {
  safeText: string;
  injectionDetected: boolean;
  flags: string[];
}

export function sanitizeUntrustedText(raw: string): SanitizedTextResult {
  const input = String(raw ?? '');
  const flags = new Set<string>();
  let safeText = input;

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(safeText)) {
      flags.add(pattern.label);
      pattern.regex.lastIndex = 0;
      safeText = safeText.replace(pattern.regex, '');
    }
    pattern.regex.lastIndex = 0;
  }

  safeText = safeText.replace(/\s+/g, ' ').trim();
  if (!safeText) {
    safeText = 'Fresh dishes prepared to order.';
  }

  return {
    safeText,
    injectionDetected: flags.size > 0,
    flags: [...flags],
  };
}
