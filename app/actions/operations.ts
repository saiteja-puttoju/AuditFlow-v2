'use server';

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

// ============================================================================
// PART 3: Server Actions strictly decoupled from the UI
// ============================================================================

// --- TypeScript Interfaces ---

export type UserRole = 'ADMIN' | 'OPERATOR' | 'READ_ONLY';
export type GatewayType = 'CARD' | 'UPI';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_approved: boolean;
  created_at: string;
}

export interface Merchant {
  id: string;
  merchant_id_string: string;
  business_name: string;
  gateway_type: GatewayType;
  daily_limit: number; // Stored as Numeric/Decimal in SQL, typed as number in JS
  upi_hold: boolean;
  card_hold: boolean;
  status_tags: string[];
  last_updated_at: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  user_id: string;
  merchant_id: string;
  action_type: string;
  mandatory_reason: string;
  previous_state: Record<string, unknown>;
  new_state: Record<string, unknown>;
}

export interface DashboardMetrics {
  totalActiveUpiHolds: number;
  totalActiveCardHolds: number;
  sumOfDailyLimitsOnHold: number;
}

export interface MerchantFilters {
  gateway_type?: GatewayType;
  has_hold?: boolean;
}

// --- Setup ---

/**
 * Instantiates the Supabase Server Client hooked into Next.js cookies.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch (error) {
            // Expected gracefully handle edge case in Server Components
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: '', ...options });
          } catch (error) {
            // Expected gracefully handle edge case in Server Components
          }
        },
      },
    }
  );
}

// --- Next.js Server Actions ---

/**
 * 1. getDashboardMetrics: Aggregates counts and limits for hold monitoring.
 */
export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  const supabase = await createClient();

  // Metrics: Total active UPI holds
  const { count: upiHolds, error: upiHoldsError } = await supabase
    .from('merchants')
    .select('id', { count: 'exact', head: true })
    .eq('upi_hold', true);
  if (upiHoldsError) throw new Error(`Fetch failed: ${upiHoldsError.message}`);

  // Metrics: Total active Card holds
  const { count: cardHolds, error: cardHoldsError } = await supabase
    .from('merchants')
    .select('id', { count: 'exact', head: true })
    .eq('card_hold', true);
  if (cardHoldsError) throw new Error(`Fetch failed: ${cardHoldsError.message}`);

  // Metrics: Sum of daily limits for merchants on hold
  const { data: heldMerchants, error: sumError } = await supabase
    .from('merchants')
    .select('daily_limit')
    .or('upi_hold.eq.true,card_hold.eq.true');

  if (sumError) {
    throw new Error(`Failed to fetch baseline metrics: ${sumError.message}`);
  }

  const sumOfDailyLimitsOnHold = heldMerchants?.reduce(
    (acc, merchant) => acc + Number(merchant.daily_limit),
    0
  ) || 0;

  return {
    totalActiveUpiHolds: upiHolds || 0,
    totalActiveCardHolds: cardHolds || 0,
    sumOfDailyLimitsOnHold,
  };
}

/**
 * 2. getMerchants: Fetches the merchant directory, with optional filters.
 */
export async function getMerchants(filters?: MerchantFilters): Promise<Merchant[]> {
  const supabase = await createClient();

  let query = supabase.from('merchants').select('*').order('last_updated_at', { ascending: false });

  if (filters?.gateway_type) {
    query = query.eq('gateway_type', filters.gateway_type);
  }
  
  if (filters?.has_hold !== undefined) {
    if (filters.has_hold) {
      query = query.or('upi_hold.eq.true,card_hold.eq.true');
    } else {
      query = query.eq('upi_hold', false).eq('card_hold', false);
    }
  }

  const { data, error } = await query;
  
  if (error) {
    throw new Error(`Failed to GET merchants: ${error.message}`);
  }

  return data as Merchant[];
}

/**
 * 3. modifyMerchantState: Safely updates merchant constraints within a Postgres transaction.
 */
export async function modifyMerchantState(
  merchantId: string,
  updates: Partial<Pick<Merchant, 'daily_limit' | 'upi_hold' | 'card_hold' | 'status_tags'>>,
  reason: string,
  actionType: string = 'MODIFIED_LIMIT'
): Promise<void> {
  const supabase = await createClient();

  // 1. Resolve current user identity via Auth API.
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Unauthorized');

  // 2. Fetch the previous state logical delta for auditing.
  const { data: previousState, error: prevError } = await supabase
    .from('merchants')
    .select('*')
    .eq('id', merchantId)
    .single();

  if (prevError || !previousState) {
    throw new Error(`Failed to fetch targeted merchant: ${prevError?.message}`);
  }

  // 3. Project the new logical state based on delta parameters.
  const newState = { ...previousState, ...updates };

  // 4. Fire the Postgres RPC trigger guaranteeing a synchronous atomic outcome.
  const { error: rpcError } = await supabase.rpc('modify_merchant_and_log', {
    p_merchant_id: merchantId,
    p_user_id: user.id,
    p_daily_limit: newState.daily_limit,
    p_upi_hold: newState.upi_hold,
    p_card_hold: newState.card_hold,
    p_status_tags: newState.status_tags,
    p_action_type: actionType,
    p_reason: reason,
    p_previous_state: previousState,
    p_new_state: newState
  });

  if (rpcError) {
    throw new Error(`Transaction failed: ${rpcError.message}`);
  }
}

/**
 * 4. getTodayActivityStream: Extract audit interactions contained rigidly inside the current calendar day.
 */
export async function getTodayActivityStream(): Promise<AuditLog[]> {
  const supabase = await createClient();

  // Establish hard constraints for Today
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const endOfDay = new Date();
  endOfDay.setUTCHours(23, 59, 59, 999);

  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .gte('timestamp', startOfDay.toISOString())
    .lte('timestamp', endOfDay.toISOString())
    .order('timestamp', { ascending: false });

  if (error) {
    throw new Error(`Failed to gather logs: ${error.message}`);
  }

  return data as AuditLog[];
}

/**
 * 5. adminApproveUser: Privilege escalation action explicitly reserved for admins.
 */
export async function adminApproveUser(
  userId: string,
  role: UserRole
): Promise<void> {
  const supabase = await createClient();

  const { error } = await supabase
    .from('profiles')
    .update({ 
      is_approved: true,
      role: role 
    })
    .eq('id', userId);

  if (error) {
    throw new Error(`Failed to approve user: ${error.message}`);
  }
}
