-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create virtual_partners table to store the generated partner profiles
CREATE TABLE public.virtual_partners (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  name TEXT NOT NULL DEFAULT 'Ma partenaire virtuelle',
  hair_color TEXT NOT NULL,
  ethnicity TEXT NOT NULL,
  environment TEXT NOT NULL,
  image_url TEXT,
  love_level INTEGER DEFAULT 0 CHECK (love_level >= 0 AND love_level <= 100),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create conversations table to store chat messages
CREATE TABLE public.conversations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  partner_id UUID NOT NULL REFERENCES public.virtual_partners(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  important BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.virtual_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

-- RLS Policies for virtual_partners
CREATE POLICY "Users can view their own virtual partners"
  ON public.virtual_partners FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own virtual partners"
  ON public.virtual_partners FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own virtual partners"
  ON public.virtual_partners FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own virtual partners"
  ON public.virtual_partners FOR DELETE
  USING (auth.uid() = user_id);

-- RLS Policies for conversations
CREATE POLICY "Users can view conversations for their partners"
  ON public.conversations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.virtual_partners
      WHERE virtual_partners.id = conversations.partner_id
      AND virtual_partners.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create conversations for their partners"
  ON public.conversations FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.virtual_partners
      WHERE virtual_partners.id = conversations.partner_id
      AND virtual_partners.user_id = auth.uid()
    )
  );

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_virtual_partners_updated_at
  BEFORE UPDATE ON public.virtual_partners
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for conversations
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;