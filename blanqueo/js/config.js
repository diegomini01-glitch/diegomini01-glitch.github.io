// Public connection settings for the Supabase project. The anon key is designed to be public:
// all data access is enforced server-side (RLS + SECURITY DEFINER functions that check auth.uid()).
// Fill these two values after creating the Supabase project (see project/aml/DEPLOYMENT.md).
export const SUPABASE_URL = 'https://ijbhellgemmlrseyacgx.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_dgNManE-gXvAzTZRB5mFYQ_94pKgALF';   // publishable key (public by design)

// Local development / automated tests only: http://localhost may override the values above.
export function resolveConfig() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local) {
    try {
      const o = JSON.parse(localStorage.getItem('aml-dev-config') || 'null');
      if (o && o.url && o.key) return { url: o.url, key: o.key };
    } catch { /* ignore */ }
  }
  return { url: SUPABASE_URL, key: SUPABASE_ANON_KEY };
}
