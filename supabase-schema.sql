-- ==============================================================================
-- HOT WHEELS DIECAST VAULT - SUPABASE DATABASE SCHEMA & ROW LEVEL SECURITY (RLS)
-- ==============================================================================
-- Run this SQL in your Supabase Project: Dashboard -> SQL Editor -> New Query

-- 1. Create User Profiles Table (Synced with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT,
  display_name TEXT,
  collector_tier TEXT DEFAULT 'Rookie Collector',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Create User Isolated Cars Table
CREATE TABLE IF NOT EXISTS public.user_cars (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  year INTEGER NOT NULL,
  series TEXT DEFAULT 'HW Collector Series',
  category TEXT NOT NULL,
  color TEXT DEFAULT 'Collector Edition',
  card_type TEXT DEFAULT 'Mainline',
  condition TEXT DEFAULT 'Mint On Card (MOC 10/10)',
  purchase_price NUMERIC(10, 2) NOT NULL DEFAULT 1.50,
  min_resale NUMERIC(10, 2) NOT NULL DEFAULT 5.00,
  max_resale NUMERIC(10, 2) NOT NULL DEFAULT 12.00,
  proj_3yr NUMERIC(10, 2) NOT NULL DEFAULT 18.00,
  proj_5yr NUMERIC(10, 2) NOT NULL DEFAULT 26.00,
  rarity TEXT DEFAULT 'Custom Vault Addition',
  car_icon TEXT DEFAULT 'supra',
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Index for fast user query lookups
CREATE INDEX IF NOT EXISTS idx_user_cars_user_id ON public.user_cars(user_id);
CREATE INDEX IF NOT EXISTS idx_user_cars_category ON public.user_cars(category);

-- 3. Enable Row Level Security (RLS) on both tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_cars ENABLE ROW LEVEL SECURITY;

-- 4. Row Level Security Policies for Profiles
-- Users can view their own profile
CREATE POLICY "Users can view own profile" 
  ON public.profiles 
  FOR SELECT 
  USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" 
  ON public.profiles 
  FOR UPDATE 
  USING (auth.uid() = id);

-- 5. Row Level Security Policies for User Cars (STRICT USER SEPARATION)
-- A user can only view their own cars
CREATE POLICY "Users can view only their own vault cars" 
  ON public.user_cars 
  FOR SELECT 
  USING (auth.uid() = user_id);

-- A user can only insert cars with their own user_id
CREATE POLICY "Users can insert their own vault cars" 
  ON public.user_cars 
  FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

-- A user can only update their own vault cars
CREATE POLICY "Users can update only their own vault cars" 
  ON public.user_cars 
  FOR UPDATE 
  USING (auth.uid() = user_id);

-- A user can only delete their own vault cars
CREATE POLICY "Users can delete only their own vault cars" 
  ON public.user_cars 
  FOR DELETE 
  USING (auth.uid() = user_id);

-- 6. Trigger to automatically create profile record when a new user registers
CREATE OR REPLACE FUNCTION public.handle_new_user() 
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    new.id, 
    new.email, 
    COALESCE(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop trigger if already exists and re-create
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
