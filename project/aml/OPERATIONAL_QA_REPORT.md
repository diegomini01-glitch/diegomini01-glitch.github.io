# Operational QA report — Celia sin Límites (production)

> **Retest after deployment (2026-12-02, 11:39–12:24 UTC)**: PR #3 (merge 1cbb7bb) deployed migrations 019/020 and the frontend fixes
> for B-01…B-21. All 21 bugs were retested (20 in production, B-21 locally because it needs «Error confirmado», which disables a real
> question) and are **fixed**; a production regression pass of the core student and administrator workflows found **no new defect**.
> Matrix rows carry the first-audit result followed by «→ **retest result**» («R» = re-executed after deployment); rows without an
> arrow were not re-run and keep their first-audit status. Retest details: section 9. **Final verdict: section 10.**

- Audit date: 2026-12-02, 10:00–10:56 UTC. Auditor: independent Operational QA agent (no application code, migrations, bank or
  production configuration changed).
- Production under test: frontend `https://www.diegomini.com/blanqueo/` (GitHub Pages) + Supabase project `ijbhellgemmlrseyacgx`,
  with migration 018 deployed. Deployed JS compared with the repository: `app.js`, `ui.js`, `admin.js`, `runner.js`, `result.js`,
  `dashboard.js`, `chapters.js` identical; `api.js`, `views/review.js`, `views/practice.js` differ because the repository already contains
  the undeployed fix for B-01 (commit 23ca775, migration 019). **All production results below are for the deployed version.**
- Accounts: `qa-student-01…06@example.com` (student), `qa-admin-01@example.com` (admin), `qa-stranger-01@example.com` (signed in,
  not allowlisted), plus signed-out visitor. QA sessions were created with the site's own Supabase client (the public UI is Google-only).
- Browser engine: **Chromium only** (Playwright). Labels used: «Chromium desktop» (real engine, Linux, desktop viewport) and
  «Chromium, emulated <device>» (device descriptor + touch + viewport; still the Chromium engine, not Safari/WebKit).
- Persistence checks: read-only SQL on the QA accounts' own rows and anonymous aggregate counts (no real-student rows read).
- Local environment (dev API + local Postgres `aml_opqa`, synthetic bank, includes undeployed migration 019) used only for global
  administrator actions that would affect the real student in production.
- Private evidence (screenshots with questions, raw driver logs, ledger): `project/aml/private/opqa/` (evidence ids below = file names there).

## 1. Summary

| | Count |
|---|---:|
| Inventory entries (interactive elements / user-facing functions, discovered in the running app) | 76 |
| Test cases executed or classified | 128 |
| PASS | 99 |
| FAIL | 19 |
| BLOCKED | 8 |
| NOT TESTED | 2 |

After deployment (current status, section 9): **119 PASS** (89 re-executed in production after deployment, 30 first-audit PASS not
re-run), **0 FAIL**, **8 BLOCKED**, **1 NOT TESTED** (T127, screen readers). T47 (other open exam dialog) was executed for the first time.

In addition, six production sub-cases of administrator actions (allowlist change, real question disable/enable, «Error confirmado»,
result correction, thresholds, import) are BLOCKED in production (would affect the real student) and were executed locally; they are
reported inside T100, T102, T104, T106, T110 and T112.

No Critical or High issue found. Two Medium and twelve Low/Info issues (section 4). Core student workflow (sign-in → dashboard →
exam → grading → unlock → retry → results → review/practice → PDF) and administrator workflow pass in production with Chromium.
**Interim verdict: NOT OPERATIONAL** under the agent's acceptance criteria, because 19 test cases are FAIL (B-01 and B-02
Medium; the rest Low/Info) and the fixes have not been retested yet. See section 8.

## 2. Inventory (discovered from the running application)

Roles: S = student, A = admin, X = signed-in non-allowlisted, V = signed-out visitor. «All» = S and A.

| Id | Location | Element / function | Role | Prerequisite | Intended behaviour |
|---|---|---|---|---|---|
| E01 | every page | «Saltar al contenido» skip link | All, V | keyboard | moves focus to `#main` |
| E02–E08 | sidebar (≥ 1100 px) | Inicio, Temario, Exámenes, Repaso inteligente, Práctica libre, Mis resultados, Documento PDF | All | signed in | route change, `aria-current` |
| E09 | sidebar / menu | «Administración» | A | admin | opens `#/admin`; hidden for students |
| E10–E11 | sidebar footer | «Privacidad», «Términos» | All | — | legal pages |
| E12 | sidebar footer | «Cerrar sesión» | All | — | sign out, login page |
| E13 | top bar (mobile/tablet) | «Abrir menú» | All | < 1100 px | opens menu sheet |
| E14 | menu sheet | 7 links + Administración + «Cerrar sesión» + backdrop | All | menu open | navigate/close |
| E15 | bottom tab bar | Inicio, Exámenes, Repaso, Resultados, PDF | All | mobile/tablet | navigate |
| E16 | global | toast (`role=status`) | All | — | transient Spanish messages |
| E17 | any route | error callout + «Reintentar» | All | load failure | retry the route |
| E18 | unknown hash | «Página no encontrada.» | All | — | message |
| E19 | any route | loading spinner «Cargando…» | All | — | replaced when data arrives |
| E20 | login | «Continuar con Google» | V | — | Google OAuth (PKCE) redirect |
| E21–E22 | login | «Política de privacidad», «Términos del servicio» (×2 each) | V | — | legal pages |
| E23 | /privacidad/ | «← Volver», «Términos del servicio», mailto, external links | V, All | — | navigation |
| E24 | /terminos/ | «← Volver», «Política de privacidad», mailto | V, All | — | navigation |
| E25 | «Sin acceso» | «Cerrar sesión y usar otra cuenta» | X | not allowlisted | sign out → login |
| E26 | dashboard hero | CTA «Empezar: Capítulo N» / «Continuar examen» / «Repaso inteligente» | S | state-dependent | start or resume |
| E27 | dashboard hero | «Temario» | S | — | `#/temario` |
| E28 | dashboard hero | progress ring (modules) | S | — | n/9 modules |
| E29 | dashboard hero | 4 stats (nota media, respondidas/acierto, conceptos dominados/por repasar, banco visto) | S | — | figures from data |
| E30 | dashboard | «Ver exámenes» | S | — | `#/examenes` |
| E31 | dashboard journey | chapter cards: Empezar/Reintentar/Repetir/Continuar examen, «Leer en el PDF» (locked) | S | — | start/resume/read |
| E32 | dashboard | «Continuar donde lo dejaste» card + «Continuar examen» | S | open exam | resume |
| E33 | dashboard | Repaso recomendado list, «Repaso inteligente», «Mis errores» | S | — | navigate |
| E34 | dashboard | Actividad reciente items (links to results) | S | results exist | open result |
| E35 | dashboard | charts: notas, dominio por capítulo, Capítulo II por secciones, temáticas débiles, dificultad, teoría/práctica, tipo, gestión del tiempo | S | — | data + empty states |
| E36 | dashboard | greeting by local time + first name | S | — | días/tardes/noches |
| E37 | Temario | «Abrir el documento completo» | S | — | `#/pdf/1` |
| E38 | Temario | 9 chapter `<details>` summaries | S | — | expand |
| E39 | Temario | article links (≈ 75) | S | expanded | `#/pdf/<page>` |
| E40 | Temario | «Leer el capítulo» | S | — | `#/pdf/<start>` |
| E41 | Temario | «Practicar este capítulo» | S | unlocked | `#/practica?c=` |
| E42 | Exámenes | per-chapter Empezar/Reintentar/Repetir/Continuar examen, «Reiniciar», «Estudiar», «Practicar», «Leer en el PDF» | S | state | as labelled |
| E43 | Exámenes | «¿Reiniciar el examen?» dialog (Cancelar / Reiniciar examen) | S | open exam | abandon + new attempt |
| E44 | start flow | «Tienes otro examen en curso» dialog | S | open exam of another chapter | continue / abandon |
| E45 | runner | «Empezar» / «Mostrar pregunta» (reveal) | S | between questions | starts per-question timer |
| E46 | runner | «Consultar PDF» (side panel ≥ 1100 px, overlay below) + «Cerrar» | S | — | PDF without losing the question |
| E47 | runner | «Guardar y continuar más tarde» (exam) / «Salir (se guarda la sesión)» (practice) | S | between questions | pause |
| E48 | runner | answer inputs: single, multi, true/false, matching selects, ordering up/down | S | revealed | draft saved |
| E49 | runner | «Confirmar respuesta» (→ «Enviando…», «Tiempo agotado») | S | complete answer | idempotent submit |
| E50 | runner | timer mm:ss, time bar, 25 % / 5 s warnings, live region | S | timed | server-authoritative |
| E51 | runner (practice) | feedback: «Siguiente pregunta», «Informar de un problema», «Ver en el PDF» | S | feedback on | — |
| E52 | runner | finish screen + «Reintentar» on finish failure | S | last answer | grade, go to result |
| E53 | runner | abandoned / needs_review notices | S | state | message |
| E54 | result | «Imprimir» | S | — | `window.print()` |
| E55 | result | Continuar al siguiente capítulo / Reintentar examen / Ver resumen (final) / Repasar mis errores / Practicar conceptos débiles / Volver a estudiar el capítulo | S | pass/fail | actions |
| E56 | result | filters: Todas/Incorrectas/Correctas/Sin tiempo + capítulo/artículo/temática/dificultad | S | — | filter list |
| E57 | result | per-question «Ver en el PDF (pág. N)» | S | — | `#/pdf/N` |
| E58 | result | per-question «Informar de un problema» (dialog; then «Informe enviado», disabled) | S | — | report |
| E59 | result | recommendations page links «Pág. N» | S | — | `#/pdf/N` |
| E60 | result | summary figures, comparison chart, dominio por temática, «Resultado corregido» note | S | — | data |
| E61 | Repaso / Errores | size select, «Con temporizador», «Empezar repaso»/«Empezar repaso de errores», «Continuarla», due list «Pág. N» | S | — | session |
| E62 | Práctica | chapter chips (+ locked), article chips, «Temáticas» details+chips, difficulty, type, number, timer, «Corrección inmediata», «Empezar práctica» | S | — | session |
| E63 | Mis resultados | «Resumen imprimible», charts, history table «Ver corrección» | S | — | — |
| E64 | Resumen | «Imprimir o guardar en PDF», module/section tables | S | — | — |
| E65 | PDF viewer | prev/next, page input, zoom −/+, fullscreen, chapter select, article select, search + prev/next result, status, «Descargar PDF», deep links `#/pdf/N` | S, A | — | — |
| E66 | Admin | «Exportar informe QA» | A | — | JSON download |
| E67 | Admin | allowlist: email, role, «Autorizar», «Retirar» (+ dialog) | A | — | manage access |
| E68 | Admin | coverage table | A | — | data |
| E69 | Admin | reports: «En revisión», «Error confirmado» (+ dialog), «Descartar» | A | report | status |
| E70 | Admin | corrections: «Ver intentos afectados», search (question id, e-mail) «Buscar intentos», «Corregir» (+ reason + confirm), history | A | confirmed error | audited correction |
| E71 | Admin | disable / reactivate question (+ reason dialog) | A | — | — |
| E72 | Admin | import file + «Importar» | A | — | idempotent import |
| E73 | Admin | student time factor «Cambiar» (+ dialog) | A | — | accommodation |
| E74 | Admin | thresholds «Editar» (+ dialog) | A | — | per chapter |
| E75 | Admin | «Preguntas con peor rendimiento» | A | — | stats (excl. test users) |
| E76 | Admin | «Errores técnicos del motor de exámenes» | A | — | engine_errors list |

Theme: the app has **no theme toggle**; dark mode follows the OS `prefers-color-scheme` (tested via emulation). No requirement in
REQUIREMENTS.md asks for a toggle, so this is not reported as a defect.

## 3. Test matrix

Env: P = production, L = local. Device labels: CD = «Chromium desktop» (1440×900 unless stated), plus «Chromium, emulated …».
Evidence ids are files in `project/aml/private/opqa/` (`.png` screenshots, `logs/*.out` driver logs) or a DB check (SQL on QA rows).

### 3.1 Authentication and access

| # | Page / element | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T01 | Login E20 | V | CD | P | Google-only, PKCE redirect to Supabase authorize | only «Continuar con Google» (no password form); click → `…/auth/v1/authorize?provider=google&redirect_to=https://www.diegomini.com/blanqueo/&code_challenge_method=s256` (request intercepted, not completed) | PASS (redirect only; real Google login BLOCKED, see T08) → **PASS (R: PKCE redirect re-checked, no password form)** | anon-login |
| T02 | Login E21–E24 legal links | V | CD | P | pages load in Spanish, back links work | /privacidad/ and /terminos/ load, h1 correct, cross-links OK; CSP blocks one inline style (B-13) | FAIL (Low) → **PASS (R: 0 console/CSP messages on both pages; B-13 fixed)** | console log |
| T03 | Deep links while signed out | V | CD | P | login page, no data | `#/examenes`, `#/admin`, `#/resultado/<id>` all show login; RPCs 401 for anon | PASS → **PASS (R)** | anon run |
| T04 | QA sign-in, first initialisation, greeting | S | CD | P | dashboard with «Buenos días/tardes/noches, QA» for new account | qa-student-04 new: 0/9, empty states, greeting by local time (Madrid 11:51 días, Tokyo 19:51 tardes, Honolulu 00:51 noches) | PASS → **PASS (R: «Buenas tardes, QA», 13:43 Madrid)** | s04-dashboard-new |
| T05 | Session persistence: reload / new tab / reopen context | S | CD | P | stays signed in | reload, second tab (`#/resultados`) and new browser context with stored session all signed in | PASS → **PASS (R: reload, new contexts)** | greet run |
| T06 | Sign-out (sidebar E12, menu E14) | S | CD; Chromium, emulated Pixel 7 | P | login page; storage cleared; persists after reload | both → login; `aml-auth` removed; reload stays signed out | PASS → **PASS (R: sidebar sign-out, storage cleared, reload stays signed out)** | life06, menu run |
| T07 | Invalid / expired token | S | CD | P | back to login with explanation | corrupt token → RPC 401 → login page; expired+invalid refresh → login page; **no «Tu sesión ha caducado» message** (B-15) | FAIL (Low) → **PASS (R: «Tu sesión ha caducado. Vuelve a iniciar sesión.» for corrupt and expired tokens; B-15 fixed)** | net-token-corrupt, net-token-expired |
| T08 | Real Google account login | S | — | P | — | not possible without the owner's Google account | BLOCKED (needs owner; checklist §6) | — |
| T09 | Non-allowlisted E25 | X | CD | P | «Sin acceso», no data, sign-out button works | «Sin acceso · La cuenta qa-stranger-01@example.com no está autorizada…»; `#/admin`, `#/examenes` keep showing it; button → login | PASS → **PASS (R: «Sin acceso» shown; button not re-clicked)** | stranger-sin-acceso |
| T10 | Server authorisation, non-allowlisted | X | CD | P | every data/admin RPC refused | 18/18 RPCs → 400 `AML_NOT_ALLOWED`; `aml_whoami` → allowed:false | PASS → **PASS (R: 21/21 data/admin RPCs → `AML_NOT_ALLOWED` incl. new `aml_practice_availability`; `aml_whoami` → allowed:false)** | authz run |
| T11 | Server authorisation, anonymous | V | CD | P | refused | 21/21 RPCs → 401 permission denied | PASS → **PASS (R: 23/23 → 401)** | authz run |
| T12 | Student → admin RPCs | S | CD | P | `AML_FORBIDDEN` | 15/15 admin RPCs → 400 `AML_FORBIDDEN` (no-op arguments) | PASS → **PASS (R: 15/15 `AML_FORBIDDEN`)** | authz run |
| T13 | Student → `#/admin` | S | CD | P | restricted, no admin link | «Acceso restringido.»; no «Administración» in sidebar | PASS | route tour |
| T14 | Cross-account isolation | S | CD | P | another user's attempt not readable/answerable | `aml_get_attempt`/`aml_attempt_result`/`aml_submit_answer` on qa-04/qa-06 attempts from qa-05 → `AML_NOT_FOUND`; UI shows «No se ha encontrado el elemento solicitado.» | PASS (UI offers a pointless «Reintentar», B-19) → **PASS (R: «No se ha encontrado…» + «Ir a Inicio» / «Mis resultados», no «Reintentar»; B-19 fixed)** | authz run |

### 3.2 Dashboard, navigation, responsive

| # | Element | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T15 | E26 CTA states | S | CD | P | Empezar → Continuar (open) → Empezar next chapter | new: «Empezar: Capítulo I»; paused exam: «Continuar examen» + hero «2 de 15 completadas»; after pass: «Empezar: Capítulo III» | PASS → **PASS (R: «Continuar examen» → «Empezar: Capítulo IV/V»)** | s06-dashboard-paused |
| T16 | E28/E29 figures vs DB (qa-04) | S | CD | P | match stored data | 2/9 (22 %), nota media 88,9 %, 80 respondidas, acierto 85 %, 0 dominados, 69 por repasar, banco visto 77 — all equal to SQL | PASS | dash.sql |
| T17 | «por repasar» wording | S | CD | P | one consistent definition | hero «69 por repasar» vs «6 pendientes» vs chapter card «N conceptos por repasar»; «1 conceptos» | FAIL (Low, B-11) → **PASS (R: «por reforzar» vs «pendientes de repaso», defined in footnote, singular «1 concepto pendiente»; B-11 fixed)** | dashboard text |
| T18 | E31 journey statuses | S | CD | P | Bloqueado/Disponible/En progreso/Pendiente de repaso/Aprobado with reasons | all five seen; locked cards explain prerequisite; PDF always available | PASS | s04-examenes |
| T19 | E32 continue card | S | CD | P | progress and «En pausa» | «Capítulo I · 2 de 15 preguntas completadas · quedan 13 · En pausa» | PASS → **PASS (R)** | s06-dashboard-paused |
| T20 | E33/E34 lists and links | S | CD | P | due concepts with pages; activity links to results | lists match DB (6 due); activity items open the right result | PASS | dashboard run |
| T21 | E35 charts and empty states | S | CD | P | data or Spanish empty text | new account: «Todavía no hay datos.», «Aún no has completado…»; qa-04 charts populated; sr-only data tables present | PASS → **PASS (R)** | dev-desktop-* |
| T22 | E02–E08 sidebar | S | CD 1920/1440/1280 | P | each route loads, no console errors | all 10 routes load with h1, 0 RPC errors, no horizontal overflow | PASS → **PASS (R: 10 routes × 3 desktop sizes, 0 RPC errors)** | dev-desktop-* |
| T23 | E13/E14 mobile menu | S | Chromium, emulated iPad (gen 7), iPhone 13, iPhone 15, Pixel 7 | P | opens, links navigate and close it, accessible | opens; «Mis resultados» navigates and closes; backdrop strip closes; **Escape does not close, focus not moved into menu, no aria-expanded** | FAIL (Low, B-14) → **PASS (R: Escape closes and returns focus, focus moves into menu and is trapped, `aria-expanded`, backdrop closes; B-14 fixed)** | menu-iphone13 |
| T24 | E15 tab bar | S | same 4 emulated devices | P | 5 working tabs; content not hidden under it | tabs navigate; last controls of long pages end above the tab bar | PASS → **PASS (R)** | dev-iPhone-* |
| T25 | Layout: overflow / covered controls | S | CD 1920/1440/1280; emulated iPad, iPhone 13/15, Pixel 7 | P | no horizontal scroll, no permanently covered buttons | overflowX = 0 on all 10 routes × 7 profiles; «covered» hits were only controls scrolled under the fixed tab bar (reachable by scrolling) or inside closed `<details>` | PASS → **PASS (R: same accepted «covered» cases only)** | dev-* |
| T26 | Dark scheme | S | CD 1440 dark; emulated iPhone 13 dark | P | readable dark theme | dark background `rgb(20,17,24)`; pages render | PASS (visual contrast not measured) → **PASS (R)** | dev-desktop-1440-*, dev-iPhone-13-* |
| T27 | Keyboard: dashboard → exam | S | CD | P | full flow without mouse | Tab order main-first; reveal focused; ArrowDown selects; Tab → Confirmar; Enter submits; Tab Tab Enter pauses; DB: answered + paused | PASS | keyboard run |
| T28 | Page title / route announcement | S | CD | P | `<title>` updated | «Inicio · Celia sin Límites» etc. | PASS | greet run |
| T29 | Double route render on load | S | CD | P | one render | every load calls `aml_whoami` ×2 and the view RPC ×2 (B-16) | FAIL (Info/Low) → **PASS (R: 1 render and 1 call per RPC on 10 routes after hard reload, `data-routes=1`; B-16 fixed)** | rpc logs |

### 3.3 Exam lifecycle (production)

| # | Function | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T30 | Start from dashboard CTA E26 | S new | CD | P | attempt created, ready screen | 200, `#/examen/<id>`, «Pregunta 1 de 15», timer shown before reveal | PASS → **PASS (R: CTA «Empezar: Capítulo V», 2 RPCs → 1 attempt)** | s04-exam-ready |
| T31 | Start from Exámenes E42 | S | CD | P | idem | CH2 created (200, ≈1.5 s) | PASS → **PASS (R: CH5 via Exámenes)** | DB |
| T32 | Start from result «Reintentar examen» / «Continuar al siguiente capítulo» | S | CD | P | new attempt | CH2 retry and CH3 started from result page | PASS → **PASS (R: «Continuar al siguiente capítulo» CH3 → CH4)** | resact run |
| T33 | Double click «Empezar examen» | S | CD | P | one attempt | 2 RPCs, both 200, one attempt (unique open-exam index) | PASS → **PASS (R: 2 × 200 → 1 attempt, DB)** | DB |
| T34 | Five question types rendered and answerable | S | CD | P | single, multi, true/false, matching, ordering | all five answered via UI; matching «sobra una opción»; ordering up/down buttons | PASS → **PASS (R: all five types in CH3/CH4)** | x04*-q*.png |
| T35 | Select / change / confirm answer | S | CD | P | change allowed until confirm; then locked | changed selections before confirming; confirmed answer final | PASS | logs |
| T36 | Draft persistence | S | CD | P | unconfirmed selection survives reload | selection restored after reload; confirm enabled | PASS | draft run |
| T37 | Per-question timer, warnings, timeout with page open | S | CD | P | «Tiempo agotado», inputs disabled, toast, counts as unanswered | expired after 27.6 s (remaining shown 00:28); confirm disabled «Tiempo agotado»; toast «Tiempo agotado: la pregunta cuenta como no respondida.»; DB `timed_out` | PASS → **PASS (R: «Tiempo agotado», confirm disabled, toast ≈3 s later)** | s06-after-timeout |
| T38 | Timeout while away (driver crashed) | S | CD | P | server marks timed_out at deadline, draft not scored | position 12: `timed_out`, draft kept but not scored | PASS → **PASS (R: CH3 pos. 1 and qa-06 pos. 3 timed out while away)** | DB |
| T39 | Refresh mid-question: no timer reset | S | CD | P | same question, remaining = deadline − now | 39 s → 32 s after 7 s + reload; precise: shown 00:18, server 18.3 s, wall 7.1 s of 25 s | PASS → **PASS (R: 00:40 → 00:32 after 6 s + reload, same stem)** | timer run |
| T40 | Second device/context: same question, same time | S | CD ×2 contexts | P | identical | same stem, both 00:30 | PASS → **PASS (R: same stem, 00:29 / 00:29)** | s06-deviceB-same-question |
| T41 | Two tabs submit same question | S | CD ×2 | P | second refused, view refreshed | B → 400 `AML_ALREADY_ANSWERED`, toast «Esta pregunta ya se respondió (quizá desde otra pestaña o dispositivo). Actualizamos el examen.» | PASS → **PASS (R: 400 `AML_ALREADY_ANSWERED` + Spanish toast)** | life06 |
| T42 | Double click «Confirmar respuesta» | S | CD | P | one submission | exactly 1 `aml_submit_answer` (200) | PASS → **PASS (R: 1 submit, 0 drafts after)** | life06 |
| T43 | «Guardar y continuar más tarde» E47 | S | CD | P | only between questions; toast; status paused | toast «Examen guardado…», `paused`, dashboard shows it | PASS → **PASS (R)** | s06-dashboard-paused |
| T44 | Pause while question active | S | CD | P | not offered | button not rendered while a question is revealed; note shown | PASS | runner |
| T45 | Sign-out mid-question, sign back in | S | CD | P | same question, timer kept running | same Q3, timer 39 → 28 after 11 s | PASS → **PASS (R: same stem, 01:00 → 00:54 after 6.5 s)** | life06 |
| T46 | «Reiniciar» E43 cancel / confirm / Escape | S | CD | P | cancel → no call; confirm → old abandoned, new attempt | cancel: 0 calls; confirm: 200, old `abandoned` with 3 exposures recorded, new attempt | PASS → **PASS (R: cancel/Escape 0 RPC; confirm → old abandoned)** | DB |
| T47 | «Tienes otro examen en curso» E44 | S | — | P | — | needs two unlocked chapters with one open exam; not reached with the time available | NOT TESTED (time) → **PASS (R: dialog text, «Continuar el otro» and «Abandonarlo y empezar este» verified in DB)** | — |
| T48 | PDF during exam (desktop side panel) | S | CD | P | timer continues, question kept | timer 02:00 → 01:53 with panel open; question intact; **toggle still labelled «Consultar PDF»** (B-04) | FAIL (Low) → **PASS (R: «Cerrar PDF», `aria-expanded=true`, timer 01:20 → 01:17; B-04 fixed)** | pdf-during-exam |
| T49 | PDF during exam (phone overlay) | S | Chromium, emulated iPhone 13 | P | timer continues | timer 01:59 → 01:54 → 01:53; «Cerrar» returns to question; **timer hidden while overlay open** (B-05) | FAIL (Low) → **PASS (R: overlay header «Tiempo restante 02:57» → 02:52 after 5 s; focus back to toggle; B-05 fixed)** | exam-pdf-overlay-iphone13 |
| T50 | Finish + grading (CH1 pass) | S | CD | P | 13/15 = 86,7 % ≥ 80 % both → pass, CH2 unlocked | `passed`, 86.667 %, CH2 unlocked; UI matches DB (13/0/2, 2 min 25 s) | PASS → **PASS (R: CH3 88 %, CH4 100 %, CH5 93,3 % passed; CH1 20 % failed; UI = DB)** | s04-ch1-result |
| T51 | ≥ 80 % overall AND ≥ 80 % chapter rule | S | CD | P | 24/30 = 80 % overall but 21/27 = 77,8 % chapter → fail | `failed`, «Tu nota global alcanza el 80%, pero en las preguntas del propio capítulo te has quedado en 77,8%. Ambas condiciones son obligatorias.»; CH3 stays locked | PASS | s04-ch2-fail-result |
| T52 | Failing (both conditions) | S | CD | P | fail, retry offered | qa-05 2/15 «Insuficiente», «Reintentar examen» | PASS → **PASS (R)** | DB |
| T53 | Adaptive retry composition | S | CD | P | 30 % failed / 10 % reinforce / 60 % new with documented fallback | CH2 retry: failed 5 (wanted 8, `shortage_failed` recorded), reinforce 3, new 19, previous 3; failed questions re-served with reshuffled options | PASS | DB generation_meta |
| T54 | Previous-chapter questions | S | CD | P | CH2: 27+3; CH3: 21+4 from passed chapters only | CH2 3 previous (CH1); CH3 2 CH1 + 2 CH2; result shows «Repaso de capítulos anteriores (3/3)» | PASS → **PASS (R: CH3 «Repaso de capítulos anteriores (3/4)»)** | DB |
| T55 | Unlock next chapter + permanence | S | CD | P | pass → next unlocked, best kept | CH2 30/30 → CH3 unlocked; best 100 %, attempts 2 | PASS → **PASS (R: CH4, CH5, CH6 unlocked)** | DB progress |
| T56 | Server rules: locked/bogus chapter | S | CD | P | refused | CH2 locked → `AML_LOCKED`; FINAL → `AML_LOCKED`; CH99 → `AML_BAD_REQUEST` | PASS | rules run |
| T57 | Server rules: invalid answers | S | CD | P | refused, nothing stored | non-token option id → `AML_BAD_ANSWER`; unrevealed position → `AML_NOT_REVEALED`; finish incomplete → `AML_NOT_COMPLETE`; result before finish → `AML_NOT_FINISHED` | PASS | rules run |
| T58 | Accommodation applied to new exams | A→S | CD | P | factor × limits on new attempts only | factor 2.00 → new attempt limits doubled (e.g. 40 → 80 s, 120 → 240 s), open attempt unchanged; reset to 1.00 | PASS | DB |
| T59 | Final exam (60 q, 85 %) | S | — | P | — | requires passing 9 modules; 2 passed by qa-04; seeding progress is forbidden | BLOCKED (time; no seeding allowed) | — |
| T60 | CH3–COMP exams | S | — | P | — | not attempted (same engine; time) | BLOCKED (time) → **BLOCKED for CH6–COMP (time); R: CH3, CH4, CH5 PASS** | — |

### 3.4 Results and analytics

| # | Function | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T61 | Result summary E60 vs DB | S | CD | P | figures equal stored result | CH1, CH2 ×2, practice: correct/incorrect/sin tiempo/time/averages/current/previous equal SQL | PASS → **PASS (R: CH3/CH5 vs DB)** | DB |
| T62 | Pass/classification badges | S | CD | P | one clear status | «Aprobado» badge + classification «Aprobado» duplicated | FAIL (Low, B-12) → **PASS (R: «Aprobado» once; «Necesita repasar» kept when it adds information; B-12 fixed)** | s04-ch1-result |
| T63 | Filters E56 | S | CD | P | correct counts | Incorrectas 6/30, Sin tiempo 0/30, Capítulo I 3/30 (CH2 attempt) | PASS → **PASS (R: Incorrectas 1, Sin tiempo 2 = DB)** | result run |
| T64 | Corrections content | S | CD | P | answer, key, explanation, article, page link, time | present per question (content not reproduced here) | PASS | private screenshots |
| T65 | «Ver en el PDF» from correction E57 + browser back | S | CD; emulated iPhone 13 | P | opens the page; back returns | `#/pdf/20` → page 20; back → result | PASS → **PASS (R)** | pdf run |
| T66 | Report from result E58 | S | CD | L | dialog, toast, button disabled after reload | «Gracias. La pregunta queda en revisión.», «Informe enviado» disabled after reload | PASS | local run |
| T67 | Report from practice feedback E51 | S | CD | P | report stored with question id | toast OK; DB report Q-CH1-0005 linked to the session | PASS → **PASS (R: report id 2 from «Repasar mis errores» feedback)** | DB |
| T68 | Comparison chart / best / improvement | S | CD | P | attempts listed | CH2: #1 80 %, #2 100 %, best 100 % | PASS | result run |
| T69 | Recommendations E59 | S | CD | P | articles/weak concepts with page links | present, links `#/pdf/N` | PASS | result text |
| T70 | Result actions E55 | S | CD | P | each navigates correctly | Repasar mis errores → `#/errores`, Practicar conceptos débiles → `#/repaso`, Volver a estudiar → `#/temario`, Continuar al siguiente capítulo → new CH3 attempt | PASS → **PASS (R: next chapter)** | resact run |
| T71 | Print E54 / E64 | S | CD | P | `print()` called; print CSS hides chrome | print() called once each; print media hides sidebar and `.no-print` | PASS (real print dialog not testable headless) | resact run |
| T72 | Mis resultados E63 | S | CD | P | history = results, links | 4 rows = 4 results; «Ver corrección» opens practice result; «Resumen imprimible» → `#/resumen` | PASS | history run |
| T73 | Resumen (new and active student) | S | CD | P | tables, sections, disclaimer | new: all «Pendiente», sections «Sin evaluar»; qa-04 populated | PASS | route tour |
| T74 | Corrected result shown to student | S | CD | L | «Corregido» note, original kept | «Resultado corregido… Resultado original: 20% (3 de 15, no aprobado). La corrección nunca baja la nota.»; 26,7 % | PASS | local-corrected-result |

### 3.5 Repaso inteligente, Repasar mis errores, Práctica libre

| # | Function | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T75 | Repasar mis errores, **no errors** (qa-01, qa-03) | S | CD | P | friendly empty state | toast «No ha sido posible generar un examen válido ahora mismo. El problema ha quedado registrado…»; `engine_errors` row each click; button stays active | FAIL (Medium, B-01) → **PASS (R: empty state «Todavía no tienes errores que repasar», no start button, `AML_NO_MISTAKES`, 0 engine_errors; B-01 fixed)** | s01-mistakes-empty |
| T76 | Repasar mis errores, with errors (qa-05) | S | CD | P | session of failed concepts | 12-question session, untimed, feedback per answer | PASS → **PASS (R: qa-01 12-question session after failing)** | s05-mistakes-session |
| T77 | Open session notice «Continuarla» | S | CD | P | shown with link | «Tienes una sesión a medias (1 de 12). Continuarla…» | PASS | errores text |
| T78 | Repaso inteligente, timed, size 10 | S | CD | P | 10 q, timer, feedback, mastery updated | completed; DB `review`, timed, 10 q; mastery exposures 16 → 26 | PASS → **PASS (R: 10 q timed, mastery exposures +10)** | DB |
| T79 | Repaso inteligente, new student | S | CD | P | session or clear message | session of 12 created | PASS | DB |
| T80 | Práctica: no chapter selected | S | CD | P | Spanish validation | «Selecciona al menos un capítulo.», no RPC | PASS | practice run |
| T81 | Práctica: impossible filters | S | CD | P | clear message, nothing created | «No hay suficientes preguntas con esos filtros. Prueba a ampliarlos.»; also logged as engine error (B-03) | FAIL (Low, B-03) → **PASS (R: Spanish toast, `AML_NO_QUESTIONS`, 0 engine_errors; B-03 fixed)** | s04-practice-nofit |
| T82 | Práctica: CH2 + art. 4 + single + 5 q, feedback off | S | CD | P | only matching questions, no feedback screens | 5 × single, article 4; no feedback; result «Práctica libre» | PASS → **PASS (R: CH4, 5 q, no feedback)** | DB |
| T83 | Práctica `?c=` preselection, locked chips | S | CD | P | only that chapter checked; locked shown | CH2 only checked; locked chapters disabled «· bloqueado» | PASS → **PASS (R: `?c=CH4`)** | practice run |
| T84 | Práctica: more questions than available | S | CD | P | told the session is shorter | API n=500 → 31 questions silently; UI max 40 same path (B-17) | FAIL (Low) → **PASS (R: toast «Con esos filtros solo hay 29 preguntas disponibles: la sesión tendrá 29 en lugar de 40.»; B-17 fixed)** | rules run |
| T85 | Practice never unlocks | S | CD | P | progress unchanged | qa-05 still CH1 only after review/practice | PASS | DB |

### 3.6 PDF viewer

| # | Control | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T86 | Open full PDF, page count | S | CD; emulated iPhone 13 | P | renders, «/ 64» | renders; 64 pages | PASS → **PASS (R)** | dev-*-pdf_7 |
| T87 | Prev/next, page input (30, 999, 0) | S | CD; iPhone 13 | P | navigate, clamp | 2/1, 30, 999→64, 0→1 | PASS → **PASS (R)** | pdf run |
| T88 | Zoom −/+ | S | CD; iPhone 13 | P | width changes | 1052→1141→962 px (desktop); 332→421→297 (phone) | PASS → **PASS (R)** | pdf run |
| T89 | Fullscreen | S | CD; iPhone 13 | P | element fullscreen | `document.fullscreenElement = .pdf` | PASS → **PASS (R)** | pdf run |
| T90 | Chapter / article selects | S | CD; iPhone 13 | P | jump, select resets | chapter → p. 7; article → p. 21; placeholder restored | PASS → **PASS (R)** | pdf run |
| T91 | Search + next/prev + no results | S | CD; iPhone 13 | P | results, navigation, «Sin resultados» | «titular real»: 10 pages; next → p. 11; prev → p. 1; nonsense → «Sin resultados» | PASS → **PASS (R)** | pdf run |
| T92 | «Descargar PDF» | S | CD; iPhone 13 | P | file download | `Blanqueado.pdf` | PASS → **PASS (R)** | pdf run |
| T93 | Deep links `#/pdf/47`, `/0`, `/500`; from Temario/Exámenes | S | CD | P | page shown / clamped | 47, 1, 64; Temario article links point to index pages | PASS → **PASS (R)** | pdf run |
| T94 | Mobile toolbar | S | emulated iPhone 13 | P | usable, wraps | wraps, no overflow | PASS → **PASS (R)** | pdf-iphone13 |

### 3.7 Administrator

| # | Function | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T95 | Admin page loads, sidebar link | A | CD | P | all sections | 8 sections render; **«Preguntas con peor rendimiento» and «Errores técnicos del motor de exámenes» missing** although `aml_admin_overview` returns `errors` (3) and `question_stats` (B-02) | FAIL (Medium) → **PASS (R: 10 sections incl. «Preguntas con peor rendimiento» and «Errores técnicos…» listing the 4 QA errors; B-02 fixed)** | adm2 run; AST check |
| T96 | E75/E76 sections | A | CD | P/L | visible | absent in production and locally | FAIL (Medium, B-02) → **PASS (R, production)** | local run |
| T97 | Export QA E66 | A | CD | P | JSON download | `qa-export-2026-12-02.json`, 200 | PASS → **PASS (R)** | admin run |
| T98 | Allowlist invalid / empty e-mail | A | CD | P | validation, no RPC | «Introduce un correo válido», no call | PASS → **PASS (R)** | admin run |
| T99 | «Retirar» cancel / Escape | A | CD | P | no change | dialog text correct; cancel and Escape → no RPC | PASS → **PASS (R)** | admin run |
| T100 | Allowlist add / re-add / remove | A | CD | L | idempotent add; removed user sees «Sin acceso» | add, add again (1 row), remove → removed account «Sin acceso» | PASS (L); production BLOCKED (would change real access list) | local run |
| T101 | Disable/reactivate unknown id | A | CD | P | Spanish error, nothing changed | «No se ha encontrado el elemento solicitado.» (400 `AML_NOT_FOUND`); 0 inactive questions | PASS → **PASS (R)** | admin run |
| T102 | Disable/reactivate real question, repeat | A | CD | L | toggles, idempotent | «Desactivada» ×2, «Reactivada» ×2; DB active restored | PASS (L); production BLOCKED (global bank) | local run |
| T103 | Import: no file / invalid JSON | A | CD | P | Spanish validation | no file: «Selecciona el archivo JSON…»; invalid JSON: raw English «Expected property name or '}' in JSON at position 2…» (B-10) | FAIL (Low) → **PASS (R: «El archivo no es un JSON válido…», wrong format explained; B-10 fixed)** | admin run |
| T104 | Import full bank again | A | CD | L | idempotent | «0 escritas, 1003 sin cambios, 0 conflictos» | PASS (L); production BLOCKED | local run |
| T105 | Thresholds dialog cancel / invalid text | A | CD | P | no change, message for invalid | cancel OK; «ochenta» silently ignored (B-08) | FAIL (Low) → **PASS (R: «Valor no válido…» for «ochenta», 200/80, 0/0, 80.5/80, no RPC; B-08 fixed)** | admin run |
| T106 | Thresholds valid / out of range | A | CD | L | saved; invalid rejected with message | 85/90 saved and restored to 80/80; 200/80 and 0/0 rejected by server but **unhandled rejection, no message** (B-08) | FAIL (Low, L); production BLOCKED (global) → **PASS (R, P: client validation + server `AML_BAD_THRESHOLD` for 200/80, 0/0; valid save still BLOCKED in production)** | local run |
| T107 | Time factor on QA account: 5, 0,5, abc | A | CD | P | rejected with explanation | rejected by DB constraints; message generic «Ha ocurrido un error. Inténtalo de nuevo.» (B-09) | FAIL (Low) → **PASS (R: Spanish range message for 5, 0,5, abc, 1,234, no RPC; server `AML_BAD_TIME_FACTOR`; B-09 fixed)** | admin run |
| T108 | Time factor 1,5 → 1.5 again → 1 | A | CD | P | saved, idempotent, list updated | ×1.5 shown; repeat 200; back to ×1 | PASS → **PASS (R)** | DB |
| T109 | Reports «En revisión» ×2, «Descartar» | A | CD | P | status changes, idempotent | 200 ×3; report leaves the list; DB `dismissed` | PASS → **PASS (R: report id 2)** | DB |
| T110 | «Error confirmado» | A | CD | L | dialog, question disabled, candidate listed | dialog text; candidate «1 pendiente · 0 corregidos» | PASS (L); production BLOCKED (disables a real question) → **PASS (R, L: confirmed error disables question)** | local run |
| T111 | Corrections search: empty / unknown / QA question + QA e-mail | A | CD | P | validation, Spanish error, list | «Indica el identificador…»; «No se ha encontrado…»; Q-CH1-0005 → «0 intentos finalizados… 1 intento sin finalizar» | PASS → **PASS (R)** | admin run |
| T112 | «Corregir»: short reason, apply, idempotency, history | A | CD | L | ≥ 10 chars; 20 % → 26,7 %; no second button; history row | all as expected; history «20% (no aprobado) → 26,7% (no aprobado)», mastery recalculated | PASS (L); production BLOCKED (requires a confirmed error = disabling a real question) | local run |
| T113 | Coverage table E68 | A | CD | P | readable data | values correct but raw JSON strings (B-20) | PASS (cosmetic note) → **PASS (R: formatted lists; B-20 fixed)** | admin text |
| T114 | Students cannot see/act as admin | S | CD | P | — | see T12/T13 | PASS → **PASS (R)** | — |

### 3.8 Network, errors, robustness

| # | Scenario | Role | Device | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| T115 | Offline «Confirmar respuesta» then retry online | S | CD | P | Spanish offline message, retry not duplicated | after 3.9 s: «Ha ocurrido un error. Inténtalo de nuevo. Pulsa de nuevo para reintentar: no se duplicará.» (offline text never used, B-06); retry → one 200 | FAIL (Low) → **PASS (R: «Sin conexión con el servidor. Comprueba tu conexión…», retry → 1 answer; B-06 fixed)** | net run |
| T116 | Slow network (2.5 s per call) | S | CD | P | spinner, buttons disabled, no double actions | spinner shown; dashboard 3.3 s; reveal button disabled while pending; «Enviando…»; full time after reveal (01:10 of 70 s) | PASS → **PASS (R: reveal disabled while pending, full 01:30 after reveal)** | net run |
| T117 | Injected HTTP 503 on dashboard | S | CD | P | retries, then error + «Reintentar» | after retries: «Ha ocurrido un error. Inténtalo de nuevo.» + «Reintentar» → dashboard loads | PASS → **PASS (R)** | net-503-error |
| T118 | Offline navigation to an unloaded view | S | CD | P | Spanish message + retry | raw English «Failed to fetch dynamically imported module: …/views/history.js» (B-07); «Reintentar» after reconnect works | FAIL (Low) → **PASS (R: «Sin conexión con el servidor: no se ha podido cargar esta página…» for a failed module import; B-07 fixed)** | net run |
| T119 | No permanent spinners / stuck states | All | all profiles | P | — | none observed in 70 route loads + flows | PASS → **PASS (R)** | dev-* |
| T120 | Messages in Spanish | All | CD | P | — | all business messages Spanish; exceptions B-07, B-10 | PASS with exceptions noted → **PASS (R)** | — |
| T121 | No false success | All | CD | P | — | no success toast without a 200 response observed | PASS → **PASS (R)** | rpc logs |
| T122 | No duplicate records | All | CD | P | — | one attempt per double start; one answer per double submit/two tabs; report once | PASS → **PASS (R)** | DB |

### 3.9 Browsers and devices not available here

| # | Target | Status | Reason |
|---|---|---|---|
| T123 | Safari / WebKit (macOS, iOS) | BLOCKED | WebKit not installed and must not be installed; emulated iPhone runs Chromium |
| T124 | Firefox (Gecko) | BLOCKED | not installed |
| T125 | Microsoft Edge | BLOCKED | not installed (Chromium-based; partial confidence from Chromium results) |
| T126 | Physical iPhone / Android / iPad, real touch, on-screen keyboard, real print dialog | BLOCKED | no physical devices |
| T127 | Screen readers (VoiceOver, TalkBack, NVDA) | NOT TESTED | no assistive technology available; only DOM roles/labels checked |
| T128 | Sign-out scope across devices (does signing out on one device end the other sessions?) | BLOCKED | needs observation beyond JWT lifetime; included in manual checklist |

## 4. Bugs

Severity scale: Critical (data loss/security/core flow impossible), High (core flow wrong or blocked for the student), Medium
(feature broken or misleading, workaround exists), Low (cosmetic, wording, robustness, accessibility polish), Info.

| Id | Sev. | Function | Reproduction (production unless stated) | Observed | Expected | Suspected root cause / fix ref. | Status |
|---|---|---|---|---|---|---|---|
| B-01 | Medium | Repasar mis errores (E61), new or error-free student | 1) sign in as a student who never failed a question (qa-student-01); 2) Repaso → «Mis errores» (`#/errores`); 3) «Empezar repaso de errores» | toast «No ha sido posible generar un examen válido ahora mismo. El problema ha quedado registrado; inténtalo de nuevo más tarde.»; an `engine_errors` row (`generation_failed`, phase mistakes 0/12) per click | explanatory empty state («Todavía no tienes errores…») and no technical-error log | `aml_start_practice('mistakes')` returns `no_valid_exam` for an empty pool; the UI maps it to the generic generation error. Fix exists in repo commit 23ca775 (migration 019 + `review.js`), **not deployed** | OPEN in production → **FIXED, retested in production 2026-12-02 (T75, §9)** |
| B-02 | Medium | Admin «Preguntas con peor rendimiento» (E75) and «Errores técnicos del motor de exámenes» (E76) | sign in as qa-admin-01 → `#/admin`; scroll to the end | both sections absent; the admin cannot see engine errors (3 exist for QA accounts) nor weak-question stats (R-ADM-1) | both cards rendered after «Umbrales de aprobado» | `blanqueo/js/views/admin.js`: the `append(clear(el), …)` call closes after the second `grid g2` block (`…'Editar'))))))))),` ends the call), so the final `h('div', { class: 'grid g2' …})` is the second operand of a comma expression and is discarded (verified by parsing the deployed file: the node's parent is a `SequenceExpression`). Move it inside `append(...)` | OPEN → **FIXED, retested in production 2026-12-02 (T95/T96, §9)** |
| B-03 | Low | Práctica libre / mistakes generation failures | Práctica: CH1 + Nivel 5 + Ordenar + 40 → «Empezar práctica»; or API practice on a locked chapter | correct Spanish message, but each attempt writes an `engine_errors` row («generation_failed») | user-caused empty selections are not technical errors | same path as B-01 (`no_valid_exam` logged); 019 adds `AML_NO_QUESTIONS` | OPEN → **FIXED, retested in production 2026-12-02 (T81, §9)** |
| B-04 | Low | Exam «Consultar PDF» toggle (E46), desktop ≥ 1100 px | reveal a question → «Consultar PDF» | side panel opens but the button still reads «Consultar PDF» (code expects «Cerrar PDF») | label switches to «Cerrar PDF» | `runner.js` `togglePdf()` does not redraw `toolButtons()`; label computed at draw time | OPEN → **FIXED, retested in production 2026-12-02 (T48, §9)** |
| B-05 | Low | PDF overlay during exam on phones (E46) | emulated iPhone 13: reveal → «Consultar PDF» | overlay covers the whole screen incl. timer; time keeps running unseen (01:59 → 01:53) | remaining time visible (e.g. timer in overlay header) | `.pdf-overlay` is full-screen with no timer | OPEN → **FIXED, retested in production 2026-12-02 (T49, §9)** |
| B-06 | Low | Offline submit message (E49) | reveal → select → go offline → «Confirmar respuesta» | «Ha ocurrido un error. Inténtalo de nuevo. Pulsa de nuevo…» | «Sin conexión con el servidor. Comprueba tu conexión…» | `api.js rpc()`: supabase-js returns fetch failures in `res.error` (not thrown); after the transient retries the code falls through to the generic message instead of the NETWORK one | OPEN → **FIXED, retested in production 2026-12-02 (T115, §9)** |
| B-07 | Low | Route error callout (E17) offline | open app, go offline, navigate to a view not yet loaded (e.g. «Mis resultados») | raw English «Failed to fetch dynamically imported module: https://…/views/history.js» | Spanish «Sin conexión…» + «Reintentar» | `app.js route()` shows `e.message` for non-API errors | OPEN → **FIXED, retested in production 2026-12-02 (T118, §9)** |
| B-08 | Low | Admin thresholds «Editar» (E74) | enter «ochenta» (P) or «200/80», «0/0» (L) | text: silently ignored; out-of-range: server rejects, unhandled promise rejection, no toast | validation message; server error shown | `admin.js` threshold handler has no `else` branch and no `try/catch` | OPEN → **FIXED, retested in production 2026-12-02 (T105/T106, §9)** |
| B-09 | Low | Admin time factor «Cambiar» (E73) | enter 5, 0,5 or abc for a QA student | «Ha ocurrido un error. Inténtalo de nuevo.» | «El factor debe estar entre 1,00 y 3,00» (client and server) | DB check constraint (23514/23502) surfaces as generic error; no client validation | OPEN → **FIXED, retested in production 2026-12-02 (T107, §9)** |
| B-10 | Low | Admin import (E72) | choose a malformed JSON file → «Importar» | raw English JSON.parse error | Spanish «El archivo no es un JSON válido» | `admin.js` shows `e.message` | OPEN → **FIXED, retested in production 2026-12-02 (T103, §9)** |
| B-11 | Low | Dashboard «por repasar» figures (E29, E31, E33) | qa-04 dashboard | hero «69 por repasar», card «6 pendientes», chapter «N conceptos por repasar»; also «1 conceptos» | one consistent definition/wording; singular | hero uses `mastery < 60 OR due`; others use due only (007_dashboard.sql) | OPEN → **FIXED, retested in production 2026-12-02 (T17, §9)** |
| B-12 | Low | Result badges (E60) | CH1 result 86,7 % | «Aprobado» + «Aprobado» | single status or distinct classification | classification label equals pass label | OPEN → **FIXED, retested in production 2026-12-02 (T62, §9)** |
| B-13 | Low | Legal pages (E23/E24) | open /blanqueo/privacidad/ | console: inline style violates CSP `style-src 'self'`; margin not applied | no CSP violations | `style="margin-top:32px"` in `privacidad/index.html` and `terminos/index.html` | OPEN → **FIXED, retested in production 2026-12-02 (T02, §9)** |
| B-14 | Low (a11y) | Mobile menu (E13/E14) | emulated iPhone 13: «Abrir menú» → Escape | stays open; focus remains on the button; no `aria-expanded` | Escape closes, focus moves into menu and returns, `aria-expanded` | `app.js openMenu()` uses a plain div | OPEN → **FIXED, retested in production 2026-12-02 (T23, §9)** |
| B-15 | Low | Session expiry (E16) | corrupt the stored access token, reload | login page without explanation | «Tu sesión ha caducado. Vuelve a iniciar sesión.» | `route()` AML_AUTH branch calls `renderLogin()` without a message | OPEN → **FIXED, retested in production 2026-12-02 (T07, §9)** |
| B-16 | Info/Low | Every page load | open any route with a stored session | `aml_whoami` ×2 and the view's RPC ×2; first click right after load can hit a node that is being replaced | single render | `onAuthStateChange` (`SIGNED_IN`, `had=false`) and `boot()` both call `route()` | OPEN → **FIXED, retested in production 2026-12-02 (T29, §9)** |
| B-17 | Low | Práctica size (E62) | API `p_n=500` (UI max 40 behaves the same) with CH1 | 31-question session, no notice | notice «solo hay N preguntas» | fixed in undeployed 019 (`short` flag) | OPEN in production → **FIXED, retested in production 2026-12-02 (T84, §9)** |
| B-18 | Info | Draft debounce after confirm | any confirmed answer | an extra `aml_save_draft` after every submit and after `aml_finish` (server no-op) | cancel pending draft on confirm | `runner.js` does not clear `draftTimer` on submit | OPEN → **FIXED, retested in production 2026-12-02 (T42, §9)** |
| B-19 | Info | Not-found attempt/result | open `#/resultado/<foreign id>` | «No se ha encontrado…» + «Reintentar» | link back to Exámenes/Mis resultados | generic route error box | OPEN → **FIXED, retested in production 2026-12-02 (T14, §9)** |
| B-20 | Info | Admin coverage table (E68) | `#/admin` | raw JSON like `{"APPROVED":73,…}` | formatted values | `JSON.stringify` in table cells | OPEN → **FIXED, retested in production 2026-12-02 (T113, §9)** |
| B-21 | Info (L) | Reactivate a question with a confirmed error | local: confirm error → «Reactivar» | allowed immediately | either blocked until a new version, or the dialog text («se desactivará hasta importar una versión corregida») adjusted | policy/UI mismatch | OPEN → **FIXED, retested locally 2026-12-02 (R-B21 (local), §9)** |

No Critical or High issues. The production incident fixed by 018 is confirmed resolved: 11 exam/practice/review starts in this audit
all returned 200.

## 5. Limitations

- Chromium only; Safari/WebKit, Firefox, Edge and physical devices are BLOCKED (T123–T126). «Emulated» results do not prove Safari behaviour.
- Final exam and chapters III–COMP were not completed (T59, T60); passing requires answering from the law text and would take several
  more hours; seeding progress in production is forbidden.
- «Other open exam» dialog (T47) not reached.
- Global admin actions were validated locally only (local DB includes undeployed migration 019; Supabase-specific behaviours such as
  `safeupdate` are not reproduced locally).
- Real Google OAuth sign-in and the real print dialog cannot be automated here.
- Visual contrast and screen-reader output were not measured.
- Two CH1 answers timed out because of the audit driver (not the app); they were correctly counted as «Sin tiempo».

- Retest after deployment (section 9): still Chromium only; 30 first-audit PASS cases in modules the fixes did not touch were not re-run
  (listed in 9.3). The «Corregir» / «Error confirmado» / thresholds-save / allowlist-change sub-cases remain BLOCKED in production.

## 6. Manual checklist for the owner (physical devices, Safari/Firefox/Edge, real Google login)

Use the real student account only for steps 1–3 (it is hers); use a qa-* account or a spare allowlisted Google account for the rest if possible.

1. Real Google login (Safari iPhone, Chrome Android, desktop Safari/Firefox/Edge): «Continuar con Google» → Google consent → back on
   `/blanqueo/` signed in with greeting and first name; reload keeps the session; «Cerrar sesión» returns to login; a non-authorised
   Google account sees «Sin acceso» and can sign out.
2. Sign out on the phone and check whether the desktop session is also ended (T128); decide whether that is desired.
3. iPhone Safari (portrait and landscape): dashboard, «Abrir menú», tab bar, every route; no horizontal scroll; tab bar does not hide
   buttons at the end of pages; safe-area at the bottom.
4. iPhone/Android: start an exam, reveal, answer each type (radio, checkbox, matching `<select>` with the native picker, ordering
   buttons), confirm; check the on-screen keyboard does not cover «Confirmar respuesta» in matching questions.
5. Lock the phone / switch app for 20 s during a question: on return the timer shows the real remaining time and the question times out
   on schedule; no reset.
6. «Consultar PDF» during an exam on the phone: overlay opens, pinch-zoom/scroll work, «Cerrar» returns to the same question (note B-05).
7. Save and continue on the phone, resume on the desktop at the same question; repeat in reverse.
8. PDF viewer in Safari/Firefox: page navigation, zoom, search, fullscreen (iPhone Safari has limited fullscreen support), «Descargar PDF».
9. «Imprimir» on a result and «Imprimir o guardar en PDF» on the summary: print preview hides navigation and buttons.
10. Firefox and Edge desktop: one full exam, a result page, admin page (as admin).
11. VoiceOver (iOS/macOS) and TalkBack: timer announcements at 25 % and 5 s, question/option labels, dialogs.
12. Dark mode on the phone (system setting): readability of charts, badges and the timer.

13. (after deployment) On the phone, «Consultar PDF» during an exam: the overlay header shows «Tiempo restante mm:ss» counting down (B-05);
    «Cerrar» returns to the question.
14. (after deployment) Phone menu: «Abrir menú» → the screen reader announces a dialog «Menú»; swipe/Tab stays inside it; tapping the
    dimmed strip on the left closes it (B-14).
15. (after deployment) Normal use never shows «Tu sesión ha caducado»: open the site, reload, sign out and sign in again with Google
    (Safari iPhone, Chrome Android, desktop Firefox/Edge/Safari). It should only appear after a long inactivity when the session can no
    longer be renewed.
16. (after deployment) Firefox and Safari offline message: switch on airplane mode during a question and press «Confirmar respuesta»:
    «Sin conexión con el servidor…» (the detection relies on the browser's network error text, verified here only in Chromium).

Status of every item above: **BLOCKED here** (requires the owner, physical devices, a real Google account or non-Chromium browsers).

## 7. Real student's data — confirmation (aggregate counts only)

Counts for all non-QA accounts, before (10:00 UTC) and after (10:55 UTC) the audit:

| Item | Before | After |
|---|---:|---:|
| exam attempts | 0 | 1 (status not_started, created 10:26:05 UTC) |
| exam results | 0 | 0 |
| progress rows | 2 | 2 (latest change 2026-11-30, unchanged) |
| concept mastery / question history rows | 0 / 0 | 0 / 0 |
| question reports / result corrections | 0 / 0 | 0 / 0 |
| student settings rows | 2 | 2 |
| inactive questions (bank-wide) | 0 | 0 |

After the retest (12:24 UTC) the same aggregate counts for non-QA accounts are **unchanged**: attempts 1 (the same 10:26:05 attempt;
0 created after 11:30 UTC), results 0, progress rows 2 (latest change 2026-11-30), mastery/history 0/0, reports 0, corrections 0,
settings rows 2, inactive questions 0; chapter thresholds unchanged (80/80, FINAL 85/85).

The one new non-QA attempt was **not created by this audit**: no non-QA credentials were used and every production call was
authenticated as a qa-* user (attempt/answer RPCs act only on `auth.uid()`). It indicates real use of the platform during the audit
window; the owner may confirm. No real-student row was read; no global setting, threshold, allowlist entry or question state was
changed in production. All records created are listed in the private ledger (`project/aml/private/opqa/ledger.md`).

## 8. Interim verdict (first audit, 10:56 UTC — superseded by section 10)

**NOT OPERATIONAL (interim)** under the acceptance criteria («every inventoried element PASS or BLOCKED/NOT TESTED with a reason; no open
Critical/High; all fixes retested»):

- Core student and administrator workflows: **pass in production** (Chromium).
- Open Critical/High: **none**.
- Blocking list (FAIL cases): T75 (B-01, Medium), T95/T96 (B-02, Medium); Low/Info: T02 (B-13), T07 (B-15), T17 (B-11), T23 (B-14),
  T29 (B-16), T48 (B-04), T49 (B-05), T62 (B-12), T81 (B-03), T84 (B-17), T103 (B-10), T105/T106 (B-08), T107 (B-09), T115 (B-06), T118 (B-07).
- Fixes to retest when deployed: B-01/B-03/B-17 (repo commit 23ca775, migration 019 not yet in production) and any fixes for B-02 onwards.

Once B-01 and B-02 are fixed and deployed and the Low items are either fixed or explicitly accepted by the owner, a retest of the affected
cases plus a regression pass of T30–T58 is expected to support an «OPERATIONAL» verdict, with Safari/physical-device results to be
supplied by the owner's manual checklist.

## 9. Retest after deployment (2026-12-02, 11:39–12:24 UTC)

### 9.1 Deployment actually served

- Frontend: all 27 `.js/.html/.css/.json` files under `blanqueo/` fetched from `https://www.diegomini.com/blanqueo/` with cache-busting
  query strings are byte-identical (SHA-1) to the repository; `js/app.js` contains `sessionExpired` (3 matches); `last-modified`
  11:38:44 GMT, `cache-control: max-age=600`. Every browser run used a fresh Playwright context (no HTTP cache carried over); the
  B-16 check additionally disabled the cache (hard reload).
- Database (read-only catalog queries): `aml_practice_availability` present, `provolatile = s` (STABLE), SECURITY DEFINER, not
  executable by `anon`; `aml_start_practice` raises `AML_NO_MISTAKES`; 020 bodies present (`AML_BAD_THRESHOLD`, `AML_BAD_TIME_FACTOR`,
  `AML_CONFIRMED_ERROR`); 33/33 public `aml_*` functions SECURITY DEFINER, 0 executable by `anon`; RLS enabled on 22/22 `aml` tables.
- Environment: Chromium (Playwright) on Linux, desktop viewports and emulated iPad (gen 7), iPhone 13, iPhone 15, Pixel 7 —
  **emulated viewports, Chromium engine**, not Safari/WebKit and not physical devices.

### 9.2 Bug retest (original reproduction steps)

| Bug | Sev. | Retest (env) | Evidence (observed now) | Result |
|---|---|---|---|---|
| B-01 | Medium | P, qa-student-01 (never failed) → `#/errores` | page shows «Todavía no tienes errores que repasar … Por ahora no has fallado ninguna pregunta…» with «Ir al Repaso inteligente» / «Ver exámenes»; no start button; direct `aml_start_practice('mistakes')` → 400 `AML_NO_MISTAKES` (hint «Todavía no hay preguntas falladas que repasar.»), no attempt created; `aml_practice_availability` → **200** for mistakes/review/practice; QA `engine_errors` count unchanged (qa-01 still 1, total 4, 0 rows after 11:30). Positive path: after failing CH1, qa-01 sees «Tienes 29 preguntas disponibles sobre 12 conceptos…» and a 12-question session starts (200). | **Fixed** |
| B-02 | Medium | P, qa-admin-01 → `#/admin` | 10 sections; «Preguntas con peor rendimiento» shows «Aún no hay datos suficientes (se excluyen las cuentas de prueba).»; «Errores técnicos del motor de exámenes» lists the 4 QA rows (dates match DB, expandable detail) | **Fixed** |
| B-03 | Low | P, qa-04: CH1 + Nivel 5 + Ordenar + 40 | toast «No hay preguntas disponibles con esos criterios. Prueba a ampliar los filtros o elige otros capítulos.»; 400 `AML_NO_QUESTIONS`; locked-chapter API call (qa-05, CH2) → `AML_NO_QUESTIONS`; **no `engine_errors` rows** written | **Fixed** |
| B-04 | Low | P, qa-06 CH1, desktop 1440 | toggle «Consultar PDF» → «Cerrar PDF», `aria-expanded` false → true → false; panel with 2 canvases; timer 01:20 → 01:17 while open | **Fixed** |
| B-05 | Low | P, qa-06 CH1, emulated iPhone 13 | overlay header «Documento PDF · Tiempo restante 02:57», 02:52 five seconds later; «Cerrar» → timer 02:51 in the question, focus on «Consultar PDF», question intact | **Fixed** |
| B-06 | Low | P, qa-06: select → offline → «Confirmar respuesta» | after 3.9 s: «Sin conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo. Pulsa de nuevo para reintentar: no se duplicará.»; online retry → one `aml_submit_answer` 200; DB position 5 answered once | **Fixed** |
| B-07 | Low | P, qa-04, cache disabled, offline, navigate to never-loaded `#/resultados` | console shows the failed dynamic import; UI shows «Sin conexión con el servidor: no se ha podido cargar esta página. Comprueba tu conexión y pulsa «Reintentar».»; «Reintentar» online → «Mis resultados» | **Fixed** |
| B-08 | Low | P, admin «Editar umbral de Capítulo I» | «ochenta», «200/80», «0/0», «80.5/80» → «Valor no válido. Escribe dos números enteros entre 1 y 100…», 0 RPCs; server (API) 200/80 and 0/0 → 400 `AML_BAD_THRESHOLD`; thresholds unchanged in DB | **Fixed** |
| B-09 | Low | P, admin «Cambiar» factor for qa-student-06 | 5, 0,5, abc, 1,234 → «El factor de tiempo debe ser un número entre 1,00 y 3,00 (por ejemplo 1,25 o 1.5).», 0 RPCs; API 5 / 0.5 → 400 `AML_BAD_TIME_FACTOR`; valid 1,5 → «Factor de tiempo: ×1,50», back to ×1,00 | **Fixed** |
| B-10 | Low | P, admin import | no file → «Selecciona el archivo JSON…»; malformed → «El archivo no es un JSON válido. Usa el archivo generado con build_import.py.»; `{"foo":1}` → «…falta la lista «questions»…»; no RPC | **Fixed** |
| B-11 | Low | P, qa-04 dashboard | hero «0 de 754 · 69 por reforzar»; badge «6 pendientes de repaso»; chapter cards «1 concepto pendiente de repaso» / «5 conceptos pendientes de repaso»; footnote defines both terms; no «1 conceptos» | **Fixed** |
| B-12 | Low | P, qa-04 results | CH1 pass: single «Aprobado»; CH2 fail: «No aprobado» + «Necesita repasar»; practice: «Insuficiente» only | **Fixed** |
| B-13 | Low | P, `/privacidad/`, `/terminos/` signed out | 0 console messages (no CSP violation); back links work | **Fixed** |
| B-14 | Low | P, emulated iPhone 13 | `aria-expanded` false/true, `aria-controls=menu-sheet`, sheet `role=dialog`; focus moves to «Inicio» inside the menu; 12 × Tab stays inside; Escape closes and returns focus to «Abrir menú»; tap on the backdrop strip (x 0–70 px) closes; link closes and navigates | **Fixed** |
| B-15 | Low | P, qa-05 session copy: corrupted access token; expired token + invalid refresh token | login page with alert «Tu sesión ha caducado. Vuelve a iniciar sesión.», stored session removed; a further reload shows no notice. Normal sign-in, reload, sign-out, reload, sign-in again: **no «caducado» text** at any step | **Fixed** |
| B-16 | Info/Low | P, qa-04, cache disabled, reload of 10 routes | each load: `aml_whoami` ×1 and each view RPC ×1, `data-routes=1`; hard reload of `#/` → `aml_whoami`, `aml_dashboard` once; sign-in again → `data-routes=1` | **Fixed** |
| B-17 | Low | P, qa-05: CH1 + Respuesta única + 40 | toast «Con esos filtros solo hay 29 preguntas disponibles: la sesión tendrá 29 en lugar de 40.»; session «Pregunta 1 de 29» | **Fixed** |
| B-18 | Info | P, every confirm in 3 exams + qa-06 | 0 `aml_save_draft` after `aml_submit_answer` / `aml_finish` (3.5 s observation window and full CH3–CH5 logs) | **Fixed** |
| B-19 | Info | P, qa-04 opens qa-06's attempt and a nil UUID | «No se ha encontrado el elemento solicitado.» + «Ir a Inicio» / «Mis resultados» (works), no «Reintentar» | **Fixed** |
| B-20 | Info | P, admin coverage | formatted lists («aprobadas: 73», «Nivel 2: 30», «Teórica: 40»…); no raw JSON | **Fixed** |
| B-21 | Info | **L** (fresh local DB with 001–020, synthetic bank): student reports, admin «Error confirmado», then «Reactivar» | API 400 `AML_CONFIRMED_ERROR`; UI toast «Esta pregunta tiene un error confirmado en su versión actual. Importa una versión corregida y revalidada antes de reactivarla.»; question stays inactive. Production BLOCKED (would disable a real question) | **Fixed (local)** |

### 9.3 Regression pass in production (Chromium)

- Authentication/access: T01–T07, T09–T12, T14 re-run — PASS (table 3.1). Real Google login T08 BLOCKED.
- Dashboard/navigation/responsive: T15, T17, T19, T21–T26, T29 — PASS on desktop 1920/1440 (dark)/1280 and emulated iPad gen 7,
  iPhone 13 (dark), iPhone 15, Pixel 7: all 10 routes load, overflowX 0, 0 RPC errors.
- Exam lifecycle: both start buttons (dashboard CTA, Exámenes, result page), restart dialog, refresh mid-question, second context, two-tab
  submit, double click, pause/resume from the continue card, sign-out mid-question, timeout with page open and while away, finish,
  grading, unlock — PASS (T30–T34, T37–T43, T45–T50, T52, T54, T55). New: T47 «Tienes otro examen en curso» — PASS.
- **Chapter progression (qa-student-04)**: CH3 attempt 2fa15df2 completed → 22/25 = 88 % (chapter 19/21 = 90,5 %; 2 questions timed
  out during the first audit) → passed; CH4 58b7adfb started from «Continuar al siguiente capítulo» → 25/25; CH5 c51636a8 → 14/15 =
  93,3 % (chapter 10/11). Progress: CH1–CH5 passed, **CH6 unlocked (5/9 modules)**. Answers were chosen from reading the law, never
  from the bank's answer keys. FINAL (60 q, 85 %) not reachable (needs CH6–CH8 and COMP): **BLOCKED**.
- Results/analytics: T61–T63, T65, T67, T70 — PASS (UI equals DB for CH3/CH5; filters match).
- Practice modes: «Repasar mis errores» (12 q, feedback, report sent), «Repaso inteligente» (10 q, timed), «Práctica libre» (CH4, 5 q,
  no feedback) — PASS; mastery exposures of qa-04 130 → 145 (+15).
- PDF viewer: T86–T94 — PASS on desktop and emulated iPhone 13.
- Administrator: T95–T99, T101, T103, T105–T111, T113, T114 — PASS (report id 2 «En revisión» ×2 → «Descartar»; factor 1,5 → 1,5 → 1).
- Offline/slow network: T115–T118 — PASS (503 ×3 → error + «Reintentar» → dashboard; 2.5 s per RPC → reveal disabled while pending,
  full 01:30 after reveal).
- Not re-run after deployment (first-audit PASS stands; modules not touched by the fixes or covered indirectly): T13, T16, T18, T20,
  T27, T28, T35, T36, T44, T51, T53, T56, T57, T58, T64, T66, T68, T69, T71–T74, T77, T79, T80, T85, and the local-only T100, T102,
  T104, T112.

### 9.4 New observations (no new bug)

| Id | Sev. | Observation | Assessment |
|---|---|---|---|
| O-1 | Info | Escape on «Tienes otro examen en curso» behaves like «Continuar el otro» and opens the other exam (no data change) | safe default; acceptable |
| O-2 | Info | The dashboard CTA is not disabled while `aml_start_exam` is pending: a double click sends 2 requests (both 200) | server returns the same attempt (1 row in DB); not a defect (as T33 in the first audit) |
| O-3 | Info | Practice on a locked chapter via the API answers `AML_NO_QUESTIONS` («No hay preguntas…») rather than a «bloqueado» message | the UI never offers locked chapters (chips disabled «· bloqueado»); API-only |
| O-4 | Info | qa-student-02 has 3 not-started records from 09:57 UTC (before the first audit, not in the ledger) | QA account; include in cleanup |

Severity summary after retest: **0 Critical, 0 High, 0 Medium, 0 Low open**; 4 Info observations.

### 9.5 Production records created by the retest

All on QA accounts and listed in the private ledger (`project/aml/private/opqa/ledger.md`, section «Retest»): 11 attempts
(exams/sessions), 7 results (5 for qa-student-04, 2 for qa-student-01), progress CH4–CH6 for qa-student-04, 1 question report (dismissed), answers in the existing qa-06 CH1
attempt, time-factor changes on qa-student-06 (final ×1,00). No global setting, threshold, allowlist entry or question state was changed
in production; no `engine_errors` row was created.

## 10. Final verdict (after deployment)

**OPERATIONAL** — for the production deployment as exercised with a Chromium-engine browser (desktop and emulated phone/tablet viewports).

Acceptance criteria:

- Core student workflow (sign-in → dashboard → exam start from every entry point → timed questions, pause/resume, refresh, second device,
  double submit → finish → grading → unlock → results → review/mistakes/practice → PDF) and administrator workflow: **pass in production**.
- Every inventoried element: PASS (119) or explicitly BLOCKED (8) / NOT TESTED (1) with a reason; **0 FAIL**.
- Open Critical/High: **none** (also no open Medium/Low).
- All fixes (B-01…B-21) independently retested: 20 in production, B-21 locally (production would disable a real question).

How the BLOCKED items affect the verdict: real Google sign-in (T08), Safari/WebKit (T123), Firefox (T124), Edge (T125), physical devices
(T126) and the cross-device sign-out question (T128) cannot be executed here and are **BLOCKED pending the owner's manual checklist
(section 6)**. They do not block the verdict under the acceptance criteria, but the verdict is **scoped to Chromium**: until the owner
completes checklist items 1–16, behaviour on iPhone Safari (the likely main device) and with a real Google account is unverified. The
FINAL exam (T59) and CH6–COMP (T60) are BLOCKED because they are not reachable without several more hours of genuine study answers; the
same exam engine passed CH1–CH5 in production. If any checklist item fails on Safari or with real Google login, this verdict must be
revisited.
