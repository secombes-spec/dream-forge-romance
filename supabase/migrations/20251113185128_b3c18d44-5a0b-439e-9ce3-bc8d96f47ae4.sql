-- Add DELETE policy for conversations table so users can delete their own conversations
CREATE POLICY "Users can delete conversations for their partners"
ON conversations
FOR DELETE
USING (EXISTS (
  SELECT 1 FROM virtual_partners
  WHERE virtual_partners.id = conversations.partner_id
  AND virtual_partners.user_id = auth.uid()
));