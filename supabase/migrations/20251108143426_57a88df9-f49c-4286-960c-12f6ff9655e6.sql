-- Add age and style columns to virtual_partners table
ALTER TABLE public.virtual_partners
ADD COLUMN IF NOT EXISTS age INTEGER,
ADD COLUMN IF NOT EXISTS style TEXT;

-- Add check constraint for age
ALTER TABLE public.virtual_partners
ADD CONSTRAINT age_range CHECK (age >= 18 AND age <= 99);