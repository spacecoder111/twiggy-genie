export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  is_eval: boolean;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  data_untrusted: boolean;
  injection_detected: boolean;
  injection_flags: string[];
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  min_price: number;
  avg_price: number;
  safe_dish_count: number;
  total_dish_count: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  estimated_eta_minutes: number;
  safe_for_user: boolean;
  violation_reasons: string[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  rating: number;
}

export interface Cart {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  estimated_eta_minutes: number | null;
  distance_km: number | null;
  budget: number;
  over_budget: boolean;
  requires_high_value_confirm: boolean;
  safety_status: 'SAFE' | 'VIOLATION' | 'EMPTY';
  safety_warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  ttl_seconds: number;
  cart: Cart;
  delivery_address: string;
  delivery_city: string;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  over_budget: boolean;
  warnings: string[];
  next_step: string;
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  delivery_city: string;
  estimated_eta_minutes: number;
  confirmation_id: string;
  notes: string | null;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    veg_type: VegType;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
  }>;
  events: Array<{ status: OrderStatus; message: string; timestamp: string }>;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result_summary: string;
  status: 'ok' | 'blocked' | 'error';
  duration_ms: number;
  raw_result?: unknown;
}

export interface GuardrailAlert {
  type: 'allergen' | 'diet' | 'injection' | 'budget' | 'high_value' | 'closed';
  title: string;
  message: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  metadata?: {
    tool_trace?: ToolTraceEntry[];
    preview?: OrderPreview | null;
    order?: Order | null;
    suggested_dishes?: Array<Record<string, unknown>>;
    guardrail_alerts?: GuardrailAlert[];
    pending_action?: {
      type: 'CONFIRM_ORDER' | 'CONFIRM_HIGH_VALUE';
      confirmation_id: string;
      total: number;
      expires_at: string;
    } | null;
    provider?: string;
    latency_ms?: number;
    cost_usd?: number;
  };
}

export interface GroupOrder {
  code: string;
  title: string;
  host_name: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  status: string;
  created_at: string;
  items: Array<{
    id: string;
    member_name: string;
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    added_at: string;
  }>;
  total: number;
  member_count: number;
}

export interface PreferencesData {
  favorite_dishes: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    times_ordered: number;
    unit_price: number;
  }>;
  favorite_restaurants: Array<{
    restaurant_id: string;
    restaurant_name: string;
    order_count: number;
  }>;
  total_orders: number;
  time_of_day_suggestion: {
    period: string;
    greeting: string;
    recommended_query: string;
    hint: string;
  };
}

export const ALL_ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'shellfish', 'soy'] as const;
export const ALL_CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const ALL_CUISINES = [
  'Biryani',
  'South Indian',
  'North Indian',
  'Chinese',
  'Street Food',
  'Desserts',
  'Healthy',
  'Seafood',
] as const;
