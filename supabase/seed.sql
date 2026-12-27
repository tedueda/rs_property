-- Initial company
INSERT INTO companies (id, name, address, phone)
VALUES ('00000000-0000-0000-0000-000000000001', 'アールエス株式会社', '東京都千代田区丸の内1-1-1', '03-0000-0000')
ON CONFLICT (id) DO UPDATE SET address = EXCLUDED.address, phone = EXCLUDED.phone
WHERE companies.address IS NULL AND companies.phone IS NULL;

-- Note: To create initial admin user:
-- 1. Create the user in Supabase Auth (a 'viewer' row in users is created automatically)
-- 2. Then UPDATE users SET full_name = '管理者', role = 'super_admin',
--    company_id = '00000000-0000-0000-0000-000000000001' WHERE id = '<auth_user_id>';
