-- Invited auth users get a public.users row (read-only until an admin changes the role).
CREATE OR REPLACE FUNCTION public.rs_handle_new_auth_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, role, company_id)
  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email, ''), 'viewer',
          (SELECT id FROM public.companies ORDER BY created_at LIMIT 1))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS rs_on_auth_user_created ON auth.users;
CREATE TRIGGER rs_on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.rs_handle_new_auth_user();
