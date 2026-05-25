/*
  EscrowCommand - Database Schema and Security Definitions
  PostgreSQL target format for Supabase
*/

-- ====================================================================================
-- PART 1: DATABASE SCHEMA
-- ====================================================================================

-- ENUMS
CREATE TYPE public.user_role AS ENUM ('ADMIN', 'OPERATOR', 'READ_ONLY');
CREATE TYPE public.gateway_type_enum AS ENUM ('CARD', 'UPI');

-- TABLE: profiles
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    role user_role DEFAULT 'READ_ONLY'::user_role,
    is_approved BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- TABLE: merchants
CREATE TABLE public.merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id_string TEXT NOT NULL UNIQUE,
    business_name TEXT NOT NULL,
    gateway_type gateway_type_enum NOT NULL,
    daily_limit NUMERIC(15, 2) DEFAULT 0.00,
    upi_hold BOOLEAN DEFAULT FALSE,
    card_hold BOOLEAN DEFAULT FALSE,
    status_tags TEXT[] DEFAULT '{}',
    last_updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- TABLE: audit_logs
CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timestamp TIMESTAMPTZ DEFAULT NOW(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    merchant_id UUID REFERENCES public.merchants(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    mandatory_reason TEXT NOT NULL,
    previous_state JSONB,
    new_state JSONB
);

-- ====================================================================================
-- PART 2: ROW LEVEL SECURITY (RLS)
-- ====================================================================================

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper Functions to prevent infinite recursion and simplify RLS
CREATE OR REPLACE FUNCTION public.is_approved_user()
RETURNS BOOLEAN AS $$
  SELECT is_approved FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS user_role AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER;

-- ------------------------------------------------------------------------------------
-- Policies for: profiles
-- ------------------------------------------------------------------------------------
-- 1. Users can always read their own profile. Approved users can read all profiles.
CREATE POLICY "Users can view own profile or approved users can view all" 
ON public.profiles FOR SELECT 
USING ( id = auth.uid() OR public.is_approved_user() = true );

-- 2. Only ADMINs can update profiles (e.g. to approve new users).
CREATE POLICY "Only admins can update profiles" 
ON public.profiles FOR UPDATE 
USING ( public.get_user_role() = 'ADMIN'::user_role AND public.is_approved_user() = true );


-- ------------------------------------------------------------------------------------
-- Policies for: merchants
-- ------------------------------------------------------------------------------------
-- 1. Any approved user can READ the merchants directory.
CREATE POLICY "Approved users can view merchants" 
ON public.merchants FOR SELECT 
USING ( public.is_approved_user() = true );

-- 2. Only ADMINs and OPERATORs can UPDATE merchants.
CREATE POLICY "Admins and Operators can update merchants" 
ON public.merchants FOR UPDATE 
USING ( public.is_approved_user() = true AND public.get_user_role() IN ('ADMIN'::user_role, 'OPERATOR'::user_role) );

-- 3. Only ADMINs and OPERATORs can INSERT merchants.
CREATE POLICY "Admins and Operators can insert merchants" 
ON public.merchants FOR INSERT 
WITH CHECK ( public.is_approved_user() = true AND public.get_user_role() IN ('ADMIN'::user_role, 'OPERATOR'::user_role) );


-- ------------------------------------------------------------------------------------
-- Policies for: audit_logs
-- ------------------------------------------------------------------------------------
-- 1. Any approved user can READ the audit logs feed.
CREATE POLICY "Approved users can view audit logs" 
ON public.audit_logs FOR SELECT 
USING ( public.is_approved_user() = true );

-- 2. Only ADMINs and OPERATORs can INSERT audit logs.
CREATE POLICY "Admins and Operators can insert audit logs" 
ON public.audit_logs FOR INSERT 
WITH CHECK ( public.is_approved_user() = true AND public.get_user_role() IN ('ADMIN'::user_role, 'OPERATOR'::user_role) );

-- No UPDATE or DELETE policies. Audit logs are strictly immutable.


-- ====================================================================================
-- TRANSACTIONAL RPC (Used by Server Action for Atomic Mutation + Auditing)
-- ====================================================================================
CREATE OR REPLACE FUNCTION public.modify_merchant_and_log(
    p_merchant_id UUID,
    p_user_id UUID,
    p_daily_limit NUMERIC,
    p_upi_hold BOOLEAN,
    p_card_hold BOOLEAN,
    p_status_tags TEXT[],
    p_action_type TEXT,
    p_reason TEXT,
    p_previous_state JSONB,
    p_new_state JSONB
) RETURNS VOID AS $$
BEGIN
    -- 1. Execute the update on the merchant
    UPDATE public.merchants
    SET 
        daily_limit = COALESCE(p_daily_limit, daily_limit),
        upi_hold = COALESCE(p_upi_hold, upi_hold),
        card_hold = COALESCE(p_card_hold, card_hold),
        status_tags = COALESCE(p_status_tags, status_tags),
        last_updated_at = NOW()
    WHERE id = p_merchant_id;

    -- 2. Immediately inject the unalterable audit log
    INSERT INTO public.audit_logs (user_id, merchant_id, action_type, mandatory_reason, previous_state, new_state)
    VALUES (p_user_id, p_merchant_id, p_action_type, p_reason, p_previous_state, p_new_state);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
