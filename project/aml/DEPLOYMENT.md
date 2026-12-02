# Deployment and maintenance

The platform is a static single-page app served by the existing GitHub Pages site at **`/blanqueo/`**
(`https://www.diegomini.com/blanqueo/`) plus one free Supabase project (Postgres + Auth). Nothing else.

| Piece | Where | Cost |
|---|---|---|
| Frontend (HTML/CSS/JS, PDF, vendored supabase-js 2.119.0 and PDF.js 6.4.299) | this repo, `blanqueo/` | GitHub Pages, free |
| Database, login, all exam/grading logic (SQL functions) | Supabase project | Free tier |
| Question bank with answer keys + QA records | **private** repo `aml-question-bank` → imported into the DB | free |

No paid AI API is used at runtime. No recurring costs. Free Supabase projects pause after ~7 days without any
request; open the dashboard and press *Restore* (data is kept). Regular studying keeps it active.

## 1. Create the Supabase project (≈10 min, one-time)
1. supabase.com → New project. Region: an EU region (e.g. Frankfurt). Save the database password somewhere safe.
2. **Authentication → Sign In / Providers → Email**: enabled. **Disable "Allow new users to sign up"** (accounts are created by you).
3. **Authentication → URL Configuration**: Site URL `https://www.diegomini.com/blanqueo/`; add the same URL to Redirect URLs
   (needed for the password-reset e-mail).
4. **SQL Editor**: run, in order, the files in `project/aml/supabase/migrations/` (`001_schema.sql` … `017_result_corrections.sql`).
   Existing projects: run only the new ones (015 opaque option ids, 016 section mastery, 017 result corrections); each is
   additive and ends by re-applying the function privileges. Partial rollback: `supabase/rollback/015_017_down.sql`.
   Later additive migrations, each with its own rollback in `supabase/rollback/`: 018 (safeupdate hotfix), 019 (practice
   availability), 020 (administration input validation and the confirmed-error reactivation rule, `020_down.sql`).
   Each is idempotent-safe on a fresh project. Do **not** run anything in `supabase/test/`.
5. **Authentication → Users → Add user**: create the student account and your own admin account (tick *Auto confirm*).
6. SQL Editor — make your account an administrator:
   ```sql
   insert into aml.admins select id from auth.users where email = 'YOUR-ADMIN-EMAIL';
   ```
7. **Project Settings → API**: copy the Project URL and the `anon` public key into `blanqueo/js/config.js`
   (`SUPABASE_URL`, `SUPABASE_ANON_KEY`). The anon key is public by design; never put the `service_role` key anywhere in this repo.
8. Merge the branch into the branch GitHub Pages publishes from. The rest of the site is untouched.

## 1b. Google sign-in and access allowlist (deployed 2026-11-29)
Project `aml-learning-platform` (ref `ijbhellgemmlrseyacgx`, eu-west-1). Migrations 001–011 are applied and
`blanqueo/js/config.js` contains the project URL and the **publishable** key (public by design; the secret and
service-role keys are never used by the site or stored in either repository).

Access is controlled in the database, not by who can sign in: every `aml_*` function requires a **verified** e-mail present
in `aml.allowed_users` (role `student` or `admin`). Anyone else who signs in with Google sees «Sin acceso» and can reach no data.
Manage the list in Administración → Cuentas autorizadas, or in SQL:
```sql
insert into aml.allowed_users (email, role) values ('student@gmail.com', 'student'), ('admin@gmail.com', 'admin');
```
Google OAuth (free, no billing account needed):
1. console.cloud.google.com → new project → *Google Auth Platform*: app name, support e-mail, audience **External**;
   keep publishing status **Testing** and add the student's and the admin's Gmail as *test users* (only they can complete Google sign-in).
2. *Clients → Create client → Web application*. Authorized JavaScript origin `https://www.diegomini.com`;
   authorized redirect URI `https://ijbhellgemmlrseyacgx.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Sign In / Providers → **Google**: enable, paste Client ID and Client secret (type them there;
   never in chat or a repository).
4. Supabase → Authentication → URL Configuration: Site URL `https://www.diegomini.com/blanqueo/`;
   Redirect URLs `https://www.diegomini.com/blanqueo/` and `https://diegomini.com/blanqueo/`.

### Google OAuth brand verification (free; optional, subject to Google's approval)
Prepared in the site: public homepage with the app name and purpose (`/blanqueo/`, also readable without JavaScript),
privacy policy `/blanqueo/privacidad/`, terms `/blanqueo/terminos/`, both linked from the login screen and the app footer,
and a 120×120 logo at `blanqueo/assets/logo-120.png`. Owner steps, **after** the PR is merged so the pages are live:
1. Google Search Console → add property `diegomini.com` → verify ownership (DNS TXT record at your domain registrar, or the
   HTML-file method: send me the `google….html` file name/content and it will be added to the site root).
2. Google Auth Platform → *Branding*: app name **Celia sin Límites**, support e-mail `celiasinlimites@gmail.com`, logo
   `logo-120.png`, home page `https://www.diegomini.com/blanqueo/`, privacy policy `https://www.diegomini.com/blanqueo/privacidad/`,
   terms `https://www.diegomini.com/blanqueo/terminos/`, authorized domain `diegomini.com`, developer contact e-mail.
3. Submit for brand verification (*Verification Center*). Only the basic scopes `openid email profile` are used, so no
   security assessment is required. Keeping publishing status *Testing* (only listed test users can sign in) is compatible.
Note: the consent screen can show the app name after verification, but the Supabase callback domain remains
`…supabase.co`; replacing it needs Supabase's paid custom-domain add-on, which is deliberately **not** used.

## 2. Load the question bank
In this repository, with the private bank repository cloned into `project/aml/private/` (that folder is git-ignored here):
```bash
python3 -I project/aml/tools/merge_bank.py
python3 -I project/aml/tools/build_import.py --bank project/aml/private/bank --out bank-import.json
```
Then either log in with the admin account → **Administración → Importar preguntas validadas** → choose `bank-import.json`,
or, with a Supabase access token saved as a network secret for `api.supabase.com`:
`python3 -I project/aml/tools/import_supabase.py ijbhellgemmlrseyacgx project/aml/private/bank-import.json`.
Import is idempotent and chunked; existing question versions are never overwritten (a changed version is reported as a conflict).
Only `APPROVED` versions are ever served.

## 3. Verify after deployment
* Log in as the student → dashboard shows 9 modules + final, Chapter I *Disponible*.
* Administración → Cobertura del banco shows the expected counts per module.
* Optional: a test account (Administración → Estudiantes, `is_test_user`) can take a Chapter I exam end to end.

## 4. Updating questions
Questions are immutable per version. To correct one: edit it in the private bank **as a new version** (same id, `version+1`),
run the `legal-qa-agent` on it, merge, rebuild the import, import. New attempts use the new version; past attempts keep
the version they were graded with. To withdraw immediately: Administración → Desactivar.

A confirmed student report (Administración → Informes → *Error confirmado*) disables the question automatically.
From migration 020 it **cannot be reactivated** («Reactivar» answers «Esta pregunta tiene un error confirmado…») while its
current version is the version the error was confirmed on: import the corrected, re-validated version first, then press
«Reactivar» (importing does not reactivate a question by itself). Questions disabled manually without a confirmed error
can be reactivated at any time.
If an error affected past results, use the audited correction (`aml_admin_credit_question`), which records before/after
in `aml.result_corrections` and can only improve a result (unlocks are never revoked).

## 5. Replacing the PDF with a newer consolidated version
1. Put the new file at `blanqueo/assets/Blanqueado.pdf`, regenerate `project/aml/source/pages/` (`pdftotext -layout -f N -l N`),
   `SHA256`, and `blanqueo/assets/pdf-index.json` (`tools/build_pdf_index.py`).
2. Run `legal-research-agent` on the changed pages and diff `LEGAL_KNOWLEDGE_MAP.json`.
3. Register the new source in SQL and deactivate the old one:
   ```sql
   insert into aml.source_documents (id,title,version_label,sha256,pages,file_path,active)
   values ('BOE-A-2010-6737@YYYY-MM-DD','Ley 10/2010 …','Texto consolidado actualizado a …','<sha256>',<pages>,'blanqueo/assets/Blanqueado.pdf',true);
   update aml.source_documents set active = false where id = 'BOE-A-2010-6737@2026-11-25';
   ```
   From that moment **no** question is servable (they all reference the old version) — deliberately safe.
4. Re-validate: every question needs a new version with the new `source_version` reviewed by `legal-qa-agent`
   (unchanged articles: quick re-certification; changed articles: full review/rewrite). Import them.
5. Update the version text shown in the UI (it is read from `aml.source_documents`).

## 6. Re-running the QA agents
Agents live in `.claude/agents/`. From a Claude Code session in the repo (with the private bank checked out at `project/aml/private/`):
* full bank review: ask for `legal-qa-agent` on every file in `project/aml/private/bank/drafts/` (blind procedure via `tools/blind.py`);
* chapter consolidation: `legal-qa-agent` with `tools/merge_bank.py --chapter CHx --print`;
* student simulation: `exam-testing-agent` against a test account;
* release audit: `final-qa-agent` (writes `FINAL_QA_REPORT.md`).
Mechanical checks: `tools/validate_questions.py`, `tools/verify_map.py`.

## 7. Tests
```bash
pg_ctlcluster 16 main start          # local Postgres; any Postgres 15+ works
python3 -m pytest project/aml/supabase/tests -q
python3 project/aml/supabase/tests/stress_generation.py --per-chapter 1000
python3 project/aml/devserver/setup_e2e_db.py aml_e2e   # then start devserver/dev_supabase.py and a static server
node project/aml/e2e/journey.cjs
```

## 8. Backups
Supabase free tier keeps daily backups for a short window only. Periodically download Administración → *Exportar informe QA*
and, for full data, `pg_dump --schema=aml` with the database connection string (Project Settings → Database).

## 9. Rollback
`project/aml/supabase/rollback/001_down.sql` drops only the `aml` schema and `public.aml_*` functions.
Removing `blanqueo/` from the site removes the frontend. Nothing else on the website depends on either.
