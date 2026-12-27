-- Only admins may change roles; users may edit their own profile but not their role.
CREATE OR REPLACE FUNCTION public.rs_current_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.rs_current_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rs_current_role() TO authenticated;

DROP POLICY IF EXISTS users_update ON public.users;
DROP POLICY IF EXISTS rs_users_update_admin ON public.users;
DROP POLICY IF EXISTS rs_users_update_self ON public.users;
CREATE POLICY rs_users_update_admin ON public.users FOR UPDATE TO authenticated
  USING (public.rs_current_role() IN ('super_admin', 'accounting_manager', 'admin'))
  WITH CHECK (public.rs_current_role() IN ('super_admin', 'accounting_manager', 'admin'));
CREATE POLICY rs_users_update_self ON public.users FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = public.rs_current_role());
