# Operational QA report — Celia sin Límites (production)

> **Retest after deployment (2026-12-02, 11:39–12:24 UTC)**: PR #3 (merge 1cbb7bb) deployed migrations 019/020 and the frontend fixes
> for B-01…B-21. All 21 bugs were retested (20 in production, B-21 locally because it needs «Error confirmado», which disables a real
> question) and are **fixed**; a production regression pass of the core student and administrator workflows found **no new defect**.
> Matrix rows carry the first-audit result followed by «→ **retest result**» («R» = re-executed after deployment); rows without an
> arrow were not re-run and keep their first-audit status. Retest details: section 9. Section 10 was the verdict after deployment.

> **Targeted verification (2026-12-02, 16:31–17:10 UTC)**: Chapters VI–VIII, the complementary provisions (COMP) and the FINAL exam were
> exercised end to end in production with a new seeded QA account (section 11). All of them work; two new **Low** issues (F-1 PDF link
> in corrections opens the first listed page, not always the cited article; F-2 the FINAL's 85 % rule is not explained before the
> start). **Retest after PR #4 (17:32–17:46 UTC): F-1…F-5 and F-7 fixed and verified in production; current verdict: section 11.7.6.**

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

After the targeted verification of CH6–COMP and the FINAL (section 11): T59 and T60 move from BLOCKED to **PASS** (now **121 PASS,
0 FAIL, 6 BLOCKED, 1 NOT TESTED** in tables 3.x), plus 33 new cases TV01–TV33: **31 PASS, 2 FAIL (Low: F-1, F-2)**. Verdict: section 11.6.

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
| T59 | Final exam (60 q, 85 %) | S | CD | P | locked until 9 modules; 60 q, every module covered, 85 % rule | first audit: not reachable. **Targeted run (qa-student-07, seeded CH1–CH5): locked before CH6 and after CH8 (UI + `AML_LOCKED`); unlocked after COMP; 60 q (6–8 per module), 1 timeout, 58/60 = 96,7 % → Aprobado (`58*100 >= 85*60`)** | BLOCKED (time; no seeding allowed) → **PASS (section 11, TV01–TV02, TV16, TV18–TV27; 85 % rule not explained before the start: TV19 FAIL Low)** | final/logs/fin.out, final-result |
| T60 | CH3–COMP exams | S | CD | P | quotas, dual 80 % rule, unlock, persistence | **Targeted run: CH6 20/20 (14+6), CH7 25/25 (16+9), CH8 30/30 (18+12), COMP 15/15 (9+6); each unlocked the next; CH6 repeat failed on the chapter rule (17/20, 11/14) and the retry passed 19/20** | BLOCKED (time) → **BLOCKED for CH6–COMP (time); R: CH3, CH4, CH5 PASS** → **PASS (section 11, TV03–TV17, TV28–TV31)** | final/logs/ch6.out … comp.out |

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

## 10. Final verdict (after deployment — superseded by section 11.6)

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

## 11. Targeted verification: Chapters VI–VIII, COMP and FINAL (2026-12-02, 16:31–17:10 UTC)

### 11.1 Setup (seeded) and method

- **Account**: new isolated QA account `qa-student-07` (allowlisted student, `is_test_user`, time factor 1,00), user id `dfd87347-…`.
- **Seeded by the orchestrator before the run (not by the QA agent, not a test result)**: `student_progress` rows CH1–CH5 with
  `passed_at` set (best/last 100 %, 0 attempts) and CH6 unlocked; **no** attempts, results, question history or mastery; nothing for
  FINAL. `aml._unlocked()` returned CH1–CH6. Consequences of seeding, visible in the UI and **not** defects: CH1–CH5 show «Aprobado»
  with «Intentos: 0», the history card «Mejor nota por capítulo» shows them as «sin intentos · Sin evaluar», and the first CH6 exam
  had `first_attempt = true` with 6 previous-chapter questions drawn from the seeded chapters.
- **Environment**: production frontend `https://www.diegomini.com/blanqueo/` + production Supabase; **real browser engine: Chromium
  (Playwright) on Linux, desktop viewport 1440×900**; no emulated or physical device in this section. Sign-in via the site's own
  Supabase client (the public UI is Google-only), as in sections 3–9.
- **Interaction**: every exam was started and answered with real clicks (start buttons, «Empezar», option/selection/ordering controls,
  «Confirmar respuesta»), one question at a time with the standard per-question timers. Answers were chosen by reading the law text
  (`project/aml/source/`) — never from answer keys or the private bank. Score differences therefore reflect genuine answers.
- **Persistence**: read-only SQL on qa-student-07's own rows (attempts, attempt questions, results, progress, mastery, question
  history, `generation_meta`, verification JSON) and anonymous aggregate counts for everybody else.
- Private evidence: `project/aml/private/opqa/final/` (screenshots contain question text; driver logs in `final/logs/`).

### 11.2 Scores and outcomes

| Module | Attempt | Started from | Questions (current + previous) | Correct | Chapter part | Result | Unlocked |
|---|---|---|---|---:|---|---|---|
| CH6 | 05ba028f (#1) | «Empezar examen» on #/examenes | 20 (14 + 6) | 20/20 = 100 % | 14/14 | Aprobado | CH7 |
| CH7 | 2e9348d0 (#1) | «Continuar al siguiente capítulo» on the CH6 result | 25 (16 + 9) | 25/25 = 100 % | 16/16 | Aprobado | CH8 |
| CH8 | a59b4165 (#1) | «Empezar: Capítulo VIII» on the dashboard | 30 (18 + 12) | 30/30 = 100 % | 18/18 | Aprobado | COMP |
| COMP | c78e96b5 (#1) | «Empezar examen» on #/examenes | 15 (9 + 6) | 15/15 = 100 % | 9/9 | Aprobado | FINAL |
| FINAL | 1d33f2f3 (#1) | «Continuar al siguiente capítulo» on the COMP result | 60 (CH1 6, CH2 8, CH3 7, CH4 7, CH5 6, CH6 6, CH7 6, CH8 7, COMP 7) | 58/60 = 96,7 % (1 incorrect, 1 timed out on purpose) | — | **Aprobado** (≥ 85 %) | — |
| CH6 repeat | 0e836467 (#2) | «Repetir examen» on #/examenes | 20 (14 + 6) | 17/20 = 85 % (3 wrong on purpose) | 11/14 = 78,6 % | **No aprobado** (chapter rule) | unlocks kept |
| CH6 retry | afdddd52 (#3) | «Reintentar examen» on the failed result | 20 (14 + 6) | 19/20 = 95 % | 14/14 | Aprobado | — |

No exam was failed unintentionally, so no FINAL retake was needed (the FINAL «Repetir examen» button is present; a FINAL retake was not
started). The retry path was exercised on CH6 instead (TV28–TV30).

### 11.3 Test cases

Environment for all rows: production, Chromium desktop (real engine, Linux). Evidence ids = files in `project/aml/private/opqa/final/`.

| Id | Page / element | Role / state | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|
| TV01 | #/examenes and dashboard, «Simulacro final» card, before CH6 | student, 5/9 passed | locked status, Spanish explanation, no start control | «Bloqueado · Toda la Ley · Examen: 60 preguntas · Se desbloquea al aprobar los ocho capítulos y las disposiciones complementarias.»; no button | PASS | pre-examenes, pre-dashboard, logs/pre.out |
| TV02 | API `aml_start_exam('FINAL')` before CH6 | student | refused, nothing written | HTTP 400 `AML_LOCKED` (hint «Este examen todavía está bloqueado»); 0 attempts in DB | PASS | logs/pre.out, DB |
| TV03 | CH7 / CH8 / COMP cards and API before CH6 | student | locked + explained; API refused | «Bloqueado … Aprueba el examen de Capítulo VI para desbloquear este examen. El contenido del PDF está siempre disponible.» + «Leer en el PDF» (#/pdf/38, 46, 6); API 400 `AML_LOCKED` ×3 | PASS | logs/pre.out |
| TV04 | «Empezar examen» CH6 (#/examenes) | student | attempt created, ready screen | `aml_start_exam` 200 → #/examen/05ba028f…; «Pregunta 1 de 20 · Cuando muestres la pregunta empezará su temporizador · 00:40 · Empezar · Consultar PDF · Guardar y continuar más tarde» | PASS | CaptuloVI-ready |
| TV05 | Exam runner CH6 (20 q) | mid-exam | per-question remaining time shown, submits accepted | each question shows its own countdown (00:25–02:30 by type/difficulty); 20 × `aml_reveal_question` 200 + 20 × `aml_submit_answer` 200, `aml_finish` 200; 0 console errors | PASS | logs/ch6.out, ch6-q*.png |
| TV06 | Result page CH6 | passed | score, dual rule, corrections with explanation, article reference, PDF link; filters | 100 % «Aprobado · Dominio avanzado»; «Preguntas del capítulo (14/14) 100 % mínimo 80 %», «Repaso de capítulos anteriores (6/6)»; «Has superado las dos condiciones…»; 20/20 items with explanation (≥ 328 chars), source excerpt, «Artículo …» reference and «Ver en el PDF»; filters Incorrectas 0 / Correctas 20 / Sin tiempo 0; PDF link opened #/pdf/36 (page input 36) | PASS | ch6-result, logs/ch6-res.out |
| TV07 | Dashboard, #/examenes, #/resultados, #/resumen after CH6 | passed CH6 | next module unlocked and all views updated | dashboard «Llevas 6 de 9 módulos aprobados. Siguiente paso: Capítulo VII», «Preguntas respondidas 20»; CH6 «Aprobado · Intentos: 1 · Mejor 100 %», CH7 «Disponible · Empezar examen»; history row «Capítulo VI 100 % Aprobado 20/20»; summary CH6 «Aprobado (2 dic 2026) 100 % 1» | PASS | ch6-resumen, logs/ch6-res.out |
| TV08 | DB after CH6 | — | attempt passed, 20 attempt questions, 1 result, progress, mastery/history | attempt status passed, 20 rows; result 20/20 cur 14/14 prev 6/6; CH6 passed 16:36:18, CH7 unlocked same instant; mastery 20 rows / history 20 rows (exposures 20); `engine_errors` 0 | PASS | DB |
| TV09 | «Continuar al siguiente capítulo» (CH6 result) | passed CH6 | starts CH7 | `aml_attempt_result` → `aml_start_exam` 200 → #/examen/2e9348d0… | PASS | logs |
| TV10 | Page reload mid-question (CH7 Q1, 40 s) | mid-exam | timer continues, same question, no re-reveal | before 00:36 → 00:33 after 3 s → **00:32 after reload**; same stem; no «Empezar» button; RPCs after reload: `aml_whoami`, `aml_get_attempt` (no second reveal) | PASS | ch7-reload, logs/ch7.out |
| TV11 | CH7 exam incl. matching («Relacionar») and ordering («Ordenar») controls | mid-exam | selectable, confirmable | 3 matching + 1 ordering questions answered through selects / «Subir» buttons; 25/25 submits 200 | PASS | logs/ch7.out |
| TV12 | Result + unlock + DB after CH7 | passed CH7 | as TV06–TV08 | 100 %, 16/16 + 9/9; 25 items complete; CH8 «Disponible»; attempt/result/progress rows; mastery 43 / history 45 | PASS | ch7-result, DB |
| TV13 | Dashboard CTA «Empezar: Capítulo VIII» | passed CH7 | starts CH8 | `aml_start_exam` 200 → #/examen/a59b4165… | PASS | logs |
| TV14 | «Consultar PDF» during a CH8 question | mid-exam | viewer opens, timer keeps running, close returns to the question | timer 01:08 with PDF open (2 canvases), «Cerrar PDF» → question still there; draft saved (`aml_save_draft` 200) | PASS | pdf-during-exam |
| TV15 | CH8 exam (30 q) + result + DB | — | as TV05–TV08 | 30/30, 18/18 + 12/12; 30 items complete; COMP «Disponible»; progress CH8 passed 16:46:56 | PASS | ch8-result, logs/ch8.out |
| TV16 | FINAL after CH8, before COMP | student, 8/9 passed | still locked (UI + API) | card «Bloqueado · Se desbloquea al aprobar los ocho capítulos y las disposiciones complementarias.», no button; API 400 `AML_LOCKED` | PASS | post-ch8-examenes |
| TV17 | COMP exam (15 q) + result + DB | — | as TV05–TV08; FINAL unlocks | 15/15, 9/9 + 6/6 (Preámbulo, DA 1ª–4ª, DT 3ª/7ª, DF 1ª items); progress COMP passed 16:50:05, FINAL unlocked same instant | PASS | comp-result, logs/comp.out |
| TV18 | FINAL unlocked: dashboard, #/examenes | 9/9 passed | shown as available | dashboard «Llevas 9 de 9 módulos aprobados. Siguiente paso: Simulacro final» + «Empezar: Simulacro final»; card «Disponible · Toda la Ley · Examen: 60 preguntas · Empezar examen» | PASS | final-unlocked-dashboard, final-unlocked-examenes |
| TV19 | Explanation of the FINAL pass rule before starting | 9/9 passed | the 85 % requirement is stated before the student starts | #/examenes header states only «al menos un 80 % global y un 80 % en las preguntas del capítulo»; the FINAL card and the ready screen say nothing about 85 %; the threshold appears only after finishing (chart legend «umbral de aprobado (85%)») | **FAIL (Low, F-2)** → **PASS (R, 11.7)** | final-unlocked-examenes, logs |
| TV20 | «Continuar al siguiente capítulo» on the COMP result | passed COMP | starts the FINAL | `aml_start_exam` 200 → #/examen/1d33f2f3… «Simulacro final · Examen · Pregunta 1 de 60» | PASS | logs |
| TV21 | FINAL per-question timer and timeout | mid-exam | countdown; at 00:00 the question is closed as unanswered and the exam moves on | Q1 (25 s) left unanswered: «00:00 · Tiempo agotado»; toast «Tiempo agotado: la pregunta cuenta como no respondida.»; Q2 shown; result «Sin tiempo 1»; DB state `timed_out`, history `last_result = timeout` | PASS | fin-q0, logs/fin.out |
| TV22 | FINAL completion and 85 % rule | — | pass iff correct·100 ≥ 85·60 | 58/60 → 96,7 % «Aprobado · Dominio avanzado»; server verification `"total_rule": "58*100 >= 85*60"`; `grading_config.pass_total_pct = 85` | PASS | final-result, DB |
| TV23 | FINAL result page | passed FINAL | summary, corrections, feedback, next steps | no chapter split (correct for FINAL); «Has superado el simulacro final.»; actions «Ver resumen de preparación · Repasar mis errores · Practicar conceptos débiles»; 60/60 items with explanation, excerpt, article and PDF link; each item badged with its module («Repaso: Capítulo II» …); timed-out item «No respondiste a tiempo.»; recommendations «Artículo 11 · Capítulo II · 1 fallo · Pág. 16», «Artículo 36 · Capítulo V · Pág. 34» | PASS | final-result, logs/fin-res.out |
| TV24 | Per-module coverage of the FINAL (result filter «Por capítulo») | passed FINAL | all 9 modules represented, 4–12 each | filter counts CH1 6, CH2 8, CH3 7, CH4 7, CH5 6, CH6 6, CH7 6, CH8 7, COMP 7 = 60; identical in DB; difficulty 2/3/4/5 = 3/18/31/8; 48 practical / 12 theoretical | PASS | DB, cov logs |
| TV25 | Mastery statistics after the FINAL | — | by chapter, section, article, concept | chapter: dashboard/#/examenes «Dominio: x % (n/N conceptos)», CH2 now «Pendiente de repaso»; section: #/resumen «Dominio por sección» (CH2 Sec. 1.ª 7/63 29 %, 2.ª 1/4 51 %, 3.ª 6/59 28 %); article: result «Dominio por temática» + «Por artículo» filter (52 articles); concept: «Conceptos más débiles» (Art. 11, Art. 36 at 0 %) | PASS | final-resumen, final-result |
| TV26 | History and printable summary after the FINAL | — | FINAL row and summary | #/resultados «Simulacro final 96,7 % Aprobado 58/60 1 5 min 20 s · Ver corrección»; #/resumen «¡Enhorabuena! Has completado la preparación · Simulacro final superado con un 96,7% (58 de 60)»; dashboard «Has superado el simulacro final…» | PASS | final-resumen |
| TV27 | DB persistence of the FINAL | — | attempt, 60 questions, result, progress, mastery, no duplicates | attempt passed (60/60 positions), states 59 answered + 1 timed_out; result 58/1/1, verification checks structure/regrade/pass_rule/mastery_updates (`exposures_added 60`)/unlock ok; progress FINAL passed 16:59:34 best 96,667; mastery 132 / history 150 rows; 0 duplicate positions/results; `engine_errors` 0 | PASS | DB |
| TV28 | «Repetir examen» on a passed module (CH6) | all passed | new attempt with retry composition | attempt #2, `first_attempt=false`, phases failed 0/4 (`shortage_failed`), reinforce 1, new 9, fallback_unseen 4, previous 6 | PASS | DB generation_meta |
| TV29 | Failed exam, dual pass rule (CH6 #2) | repeat | 85 % global but 78,6 % chapter → not passed, explained in Spanish; unlocks and best kept | «85 % · No aprobado · Necesita repasar», «Preguntas del capítulo (11/14) 78,6 % mínimo 80 %», «Tu nota global alcanza el 80%, pero en las preguntas del propio capítulo te has quedado en 78,6%. Ambas condiciones son obligatorias.»; button «Reintentar examen»; CH6 «Pendiente de repaso · Mejor 100 % · Último 85 % · 3 conceptos pendientes de repaso»; CH7–FINAL still passed | PASS | r6-result, logs/r6-res.out |
| TV30 | «Reintentar examen» (CH6 #3) | failed | new attempt prioritising failed concepts; pass; first-pass date kept | attempt #3 phases failed 3/4, reinforce 1, new 9, fallback_unseen 1, previous 6 (incl. a CH5 question of the concept failed in the FINAL); 19/20 «Aprobado»; history chart #1 100 % / #2 85 % / #3 95 % «+10 %»; progress best 100, last 95, `passed_at` unchanged 16:36:18 | PASS | r6b-result, DB |
| TV31 | «Estudiar» PDF links on the CH6, CH7, CH8, COMP cards | — | viewer opens on the module's first page | #/pdf/34 (Capítulo VI / art. 38), #/pdf/38 (Capítulo VII), #/pdf/46 (Capítulo VIII), #/pdf/6 (Preámbulo); page input matches; text layer contains the heading; in-viewer search works | PASS | pdf-34/38/46/6 |
| TV32 | Real student's data | — | unchanged | aggregates identical before (16:32) and after (17:09): see 11.5 | PASS | DB aggregates |
| TV33 | «Ver en el PDF (pág. a, b, c)» in corrections when several pages are listed | any result | link opens the page of the cited article | the link always opens the **first** listed page; for cross-referenced questions this is another article: e.g. CH7 item «Artículo 44, apartado 2.o … (pág. 8, 30, 39)» → p. 8 (art. 1); CH8 «Artículo 56, apartado 1.a … (pág. 23, 46, 49)» → p. 23; COMP «Disposición adicional 3, apartado 5 … (pág. 12, 57)» → p. 12; CH6 «Artículo 8, apartado 1 … (pág. 8, 9, 15)» → p. 8. The other listed pages are not links | **FAIL (Low, F-1)** → **PASS (R, 11.7)** | logs/ch7-res.out, ch8-res.out, comp-res.out |

**Counts (section 11)**: 33 test cases — **31 PASS, 2 FAIL (Low)**, 0 BLOCKED, 0 NOT TESTED. Earlier rows T59 and T60 changed from
BLOCKED to PASS on this evidence (table 3.3).

### 11.4 Issues found

| Id | Sev. | Issue | Reproduction | Root cause (from code reading; not fixed) |
|---|---|---|---|---|
| F-1 | Low | In the detailed correction, «Ver en el PDF (pág. a, b, c)» is a single link to the first page of the list; when a question cites cross-referenced articles, that page is often not the cited article: in the CH7, CH8, COMP and FINAL corrections (130 items), 82 list several pages and, of the 114 items citing an article, about 50 (≈ 40 %) open a page outside the cited article (usually a cross-referenced article; the right page is in the list in all but one borderline case). Pages are listed, so the student can still navigate manually with the page field. | Finish any CH6–COMP or FINAL exam → «Corrección detallada» → find an item whose page list has several pages (e.g. a reference «Artículo 44, apartado 2.o … (pág. 8, 30, 39)») → click the link → viewer opens p. 8, not p. 39. | `blanqueo/js/views/result.js`, `item()`: `h('a', { href: \`#/pdf/${c.pdf_pages[0]}\` }, …)`; the bank's `pdf_pages` order is not "main article first" (e.g. [37, 9, 10] in one item, [8, 30, 39] in another). Fix options: link every page, or order pages with the cited article first. |
| F-2 | Low | The FINAL's pass threshold (85 %) is not explained before or at the start of the simulacro. #/examenes only states the 80 %/80 % chapter rule; the FINAL card and the ready screen say nothing; the student learns the threshold only from the result chart legend. (R-FIN-1 requires 85 %.) | Pass COMP → open #/examenes and the FINAL card → «Empezar examen» → ready screen: no mention of 85 %. | `blanqueo/js/views/exams.js` header text is chapter-only; `chapters.js` card / `runner.js` ready screen have no FINAL-specific rule text. |
| F-3 | Info | `AML_LOCKED` message for the FINAL says «Aprueba antes el capítulo anterior», while the FINAL needs all nine modules. Only reachable through the API (the UI shows no start button and explains the rule correctly). | API `aml_start_exam('FINAL')` while locked. | generic server message. |
| F-4 | Info | #/resultados chart «Notas de examen» mixes the FINAL point with chapter exams under the legend «umbral de aprobado (80%)»; «Mejor nota por capítulo» shows the FINAL as «97%» while every other view shows «96,7%». | After the FINAL, open #/resultados. | history view uses one threshold and integer rounding for that card. |
| F-5 | Info | The COMP result button reads «Continuar al siguiente capítulo» although the next module is the «Simulacro final» (it correctly starts the FINAL). | Pass COMP → result page. | fixed label in `result.js`. |
| F-6 | Info | Some correction references read awkwardly: «Artículo 39, apartado párr. 1», «Artículo 23, apartado único», «Preámbulo, apartado II». | CH6/CH8/COMP corrections. | label built as `apartado ${subsection}` from free-text subsection values. |
| F-7 | Info (code reading only, not executed) | If a student fails the FINAL, the result text would read «Necesitas al menos un 85% de aciertos global y en las preguntas del capítulo…», but the FINAL has no chapter part. Not observed because the FINAL was passed. | — | `passText()` in `result.js` has no FINAL-specific failure wording. |

Observations (no defect): (a) a retry may repeat the exact failed question when its concept has a single servable question — here
Q-CH6-0009 (concept with 1 servable question, 0 unseen) reappeared in the CH6 retry, which is the documented last resort of
EXAM_ENGINE §4; (b) «Conceptos dominados 0 de 754» after 190 answers at ≈ 98 % is consistent with MASTERY_MODEL (mastery needs several
distinct correct questions and time); (c) the seeding artefacts listed in 11.1.

Severity summary for this section: **0 Critical, 0 High, 0 Medium, 2 Low (F-1, F-2), 5 Info**. Nothing was fixed by the QA agent.

### 11.5 Production records and real-student check

Created for `qa-student-07` only (all listed in `project/aml/private/opqa/ledger.md`): 7 exam attempts (CH6 ×3, CH7, CH8, COMP,
FINAL) with 185 attempt questions, 7 `exam_results`, progress changes CH6–FINAL (11 progress rows in total incl. the 6 seeded/unlocked
ones), 157 mastery rows and 189 question-history rows; 1 draft save. Rejected calls wrote nothing (5 × `AML_LOCKED`). `engine_errors`
stayed 0. No other account was used; no global setting, threshold, allowlist entry or question state was changed. As instructed, **no
cleanup was done** (the orchestrator removes the account).

Real student's data — aggregate counts for all non-QA accounts, before (16:32 UTC) and after (17:09 UTC): attempts 1 (latest
2026-12-02 10:26:05, 0 created after 16:30), results 0, progress rows 2 (latest change 2026-11-30 21:07), mastery 0, question history 0,
reports 0, result corrections 0, settings rows 2, inactive questions (bank-wide) 0 — **unchanged**. No real-student row was read.

### 11.6 Updated verdict (superseded by 11.7.6)

**NOT OPERATIONAL (strict criteria) — functionally complete; blocking list = 2 Low items.**

- Core student workflow now verified end to end in production, including what was BLOCKED before: CH6, CH7, CH8 and COMP exams
  (quotas, timers, reload, PDF consultation, grading, dual 80 % rule, unlock chain, failure + retry), and the FINAL (lock before
  COMP, unlock after COMP, 60 questions covering all nine modules, timeout handling, 85 % rule, result, coverage, mastery, history,
  summary, persistence). Administrator workflow: unchanged since section 10 (not re-run here).
- Open Critical/High/Medium: **none**.
- The acceptance criteria require every inventoried element to be PASS or explicitly BLOCKED/NOT TESTED; two elements are **FAIL
  (Low)**: **TV33 / F-1** (correction PDF link opens the first listed page) and **TV19 / F-2** (85 % FINAL rule not explained before
  the start). Under the same strict reading applied to the interim verdict (section 8), the verdict is NOT OPERATIONAL until both are
  fixed and independently retested. Neither prevents a student from studying, taking or passing any exam.
- Scope unchanged from section 10: Chromium only; Safari/WebKit, Firefox, Edge, physical devices and real Google sign-in remain BLOCKED
  pending the owner's checklist (section 6).

### 11.7 Retest after deployment (PR #4) — 2026-12-02, 17:32–17:46 UTC

#### 11.7.1 Deployment actually served and method

- PR #4 (merge d303398, frontend only). Production `blanqueo/js/ui.js` served with `last-modified: Wed, 02 Dec 2026 17:32:17 GMT`
  and contains `pdfPageLinks`; checked again from inside every test page with `fetch('./js/ui.js', {cache: 'no-store'})` → `true`.
  The deployed `api.js` (`LOCKED_FINAL`), `views/chapters.js` (`finalRule`), `views/exams.js`, `views/runner.js`, `views/result.js`,
  `views/history.js`, `charts.js` contain the F-2…F-7 changes. Every run used new browser contexts (empty HTTP cache).
- Account: `qa-student-07` only (same as 11.1). Environment: production frontend + production Supabase.
  **Real browser engine: Chromium (Playwright) on Linux** at two sizes: **desktop viewport 1440×900** and **emulated iPhone 13**
  (Playwright device descriptor: 390×844, touch, mobile UA — still Chromium, not Safari/WebKit; no physical device).
- On the phone size, links and buttons were activated with touch taps (`tap()`) where stated; on desktop with mouse clicks, plus one
  keyboard activation (focus + Enter) per fix where relevant.
- F-3 cannot be reached against the real server with this account (its FINAL is unlocked and passed). It was verified on the
  **deployed frontend with a simulated server refusal**: Playwright intercepted `rpc/aml_start_exam` and answered HTTP 400
  `{"message":"AML_LOCKED"}` (the same shape the server returned in TV02). Those requests never reached Supabase and wrote nothing.
  The F-5 button was checked the same way (intercepted) so that it would not open another FINAL attempt.
- Evidence: `project/aml/private/opqa/final/pr4/` (screenshots `desktop-*`, `iphone-*`; driver logs `logs/ro-desktop.out`,
  `logs/ro-iphone.out`, `logs/prac-*.out`, `logs/f3start.out`, `logs/f3b.out`, `logs/f5.out`, `logs/f7.out`, `logs/fin2.out`;
  FINAL #2 question screenshots `final/pr4fin-q*.png`).

#### 11.7.2 Per-fix results

| Id | Fix retested | Steps | Desktop 1440 (Chromium) | Emulated iPhone 13 (Chromium) | Status |
|---|---|---|---|---|---|
| R4-01 | **F-1** CH7 item reported in TV33 (Pregunta 19, «Artículo 44, apartado 2.o») | #/resultado/2e9348d0… → «Corrección detallada» | text «Ver en el PDF: pág. 8 · 30 · 39»; three links `#/pdf/8`, `#/pdf/30`, `#/pdf/39`, accessible names «Abrir el PDF en la página 8/30/39»; each click opened the viewer on that page (URL and page field 8 / 30 / 39, text layer rendered, ≈ 4,5 k chars); p. 39 is the page that holds art. 44.2.o (checked against `source/pages/p39.txt`); browser Back returned to the correction each time | same three links, same pages opened, Back ok | **PASS** |
| R4-02 | F-1 on all CH7 / CH8 / COMP / FINAL / CH6 correction items | count items, links and text/href consistency | CH7 25 items (12 multi-page), CH8 30 (17), COMP 15 (9), FINAL 60 (44), CH6 #2 20 (2): **every item has one link per listed page**, 0 items without a link, 0 in the old «(pág. a, b, c)» format, 0 href/text mismatches | identical counts | **PASS** |
| R4-03 | F-1 CH8 item | Pregunta 8 «Artículo 18, apartado 1 … pág. 21 · 22» | `#/pdf/21` → page 21 (art. 18 heading on the page), `#/pdf/22` → page 22 | same | **PASS** |
| R4-04 | F-1 COMP item | Pregunta 1 «Disposición final 1, apartado 4 … pág. 61 · 62» | `#/pdf/61` → 61, `#/pdf/62` → 62 | same | **PASS** |
| R4-05 | F-1 FINAL item + keyboard/touch | FINAL #1 Pregunta 3 «pág. 9 · 10»; keyboard focus on the first page link + Enter; touch tap on a second page link (FINAL #2) | 9 → 9, 10 → 10; keyboard: focus lands on the link, Enter → `#/pdf/16` | 9 → 9, 10 → 10; keyboard same; **tap** on `#/pdf/10` → page 10 | **PASS** |
| R4-06 | F-1 practice feedback | #/practica?c=CH7, 3 (desktop) / 2 (iPhone) questions, untimed, «Corrección inmediata» | feedback «Artículo 45 · Ver en el PDF: pág. 39 · 40» (2 links), «Artículo 44 … pág. 39 · 40», «Artículo 47 … pág. 25 · 43»; click on `#/pdf/40` → page 40; Back → same session, next question | feedback «Artículo 46 · pág. 41» (1 link), «Artículo 44 … pág. 39 · 40»; **tap** on `#/pdf/41` → page 41; Back → same session | **PASS** (see N-1) |
| R4-07 | **F-2** #/examenes header | open #/examenes | «… Para desbloquear el siguiente necesitas al menos un 80 % global y un 80 % en las preguntas del capítulo. **El simulacro final se aprueba con al menos un 85 % de aciertos sobre el total de sus preguntas, sin mínimo por capítulo.**» | same text | **PASS** |
| R4-08 | F-2 «Simulacro final» card (#/examenes and dashboard itinerary) | read the card | «Aprobado · Toda la Ley · Examen: 60 preguntas · Intentos: 1 · Mejor: 96,7% · Último: 96,7% · **Para aprobar el simulacro necesitas al menos un 85 % de aciertos sobre las 60 preguntas; no hay mínimo por capítulo.** · Repetir examen» | same | **PASS** |
| R4-09 | F-2 FINAL start screen | real click «Repetir examen» on the FINAL card (17:38:58 UTC) → `aml_start_exam` 200 → #/examen/9abeab3a… | ready screen «Simulacro final · Examen · Pregunta 1 de 60 · Cuando muestres la pregunta empezará su temporizador. · 01:30 · Empezar · Consultar PDF · Guardar y continuar más tarde · **Para aprobar el simulacro necesitas al menos un 85 % de aciertos sobre las 60 preguntas; no hay mínimo por capítulo.** · No verás si aciertas hasta terminar el examen…» (rendered after 3,7 s: `aml_whoami`, `aml_get_attempt`, `aml_dashboard` all 200) | same attempt opened on the phone: identical text after 3,4 s; the card then shows «Continuar examen · Reiniciar» | **PASS** |
| R4-10 | **F-3** locked-FINAL message | simulated `AML_LOCKED` for `aml_start_exam` (see 11.7.1): FINAL card «Repetir examen» (desktop), deployed `api.startExam('FINAL')` (iPhone), COMP-result «Ir al Simulacro final» (both) | toast «El simulacro final todavía está bloqueado. Aprueba antes los nueve módulos: los ocho capítulos y las disposiciones complementarias.»; for CH7 and COMP (fresh pages) the chapter message is unchanged: «Este examen todavía está bloqueado. Aprueba antes el capítulo anterior.» | same messages (taps) | **PASS** (deployed frontend, simulated server response). With the real server: **NOT APPLICABLE** — qa-student-07's FINAL is unlocked, and locking it would need a production data change. The real server refusal for a locked FINAL was already verified in TV02/TV16 (HTTP 400 `AML_LOCKED`). |
| R4-11 | **F-4** #/resultados «Notas de examen» | chart, legend, accessible table | stepped dashed threshold (`path.thr`): 80 % for CH6, CH7, CH8, COMP, 85 % for the FINAL point, back to 80 % for the CH6 repeats, and 85 % again for FINAL #2 after R4-13; legend «Línea discontinua: umbral de aprobado de cada examen (80% en los capítulos; 85% en el simulacro final)»; the screen-reader table has a column «Umbral de aprobado» (80 % / 85 % for each row); dots: CH6 #2 and FINAL #2 red, others green | same | **PASS** |
| R4-12 | F-4 «Mejor nota por capítulo» and dashboard chart | #/resultados; #/ | «Simulacro final · 1 intentos · **96,7%**» (bar tone ok, threshold 85); dashboard «Notas de examen a lo largo del tiempo»: same stepped line and legend; history row «Simulacro final 96,7 % Aprobado 58/60» | same | **PASS** |
| R4-13 | **F-7** failed FINAL wording (production) | FINAL #2 (9abeab3a) answered with the first option of every question on purpose (deliberate fail; 60 × `aml_reveal_question` 200, 60 × `aml_submit_answer` 200, `aml_finish` 200) | «21,7% · No aprobado · Insuficiente · Correctas 13 · Incorrectas 47 · Sin tiempo 0» and «**Para aprobar el simulacro final necesitas al menos un 85% de aciertos sobre el total de las 60 preguntas (no hay mínimo por capítulo); has obtenido un 21,7%.** Repasa los puntos señalados abajo y vuelve a intentarlo…»; no chapter-part block; result chart line at 85 % with legend «umbral de aprobado (85%)»; action «Reintentar examen» | same text and layout | **PASS** |
| R4-14 | **F-5** COMP result button | #/resultado/c78e96b5… | primary button reads «**Ir al Simulacro final**» (other actions unchanged); keyboard Enter on it sends `aml_start_exam {"p_chapter":"FINAL"}` (intercepted) | visible, enabled; **tap** sends the same request | **PASS** |

Persistence of R4-13 (read-only SQL, qa-student-07's own rows): attempt 9abeab3a FINAL #2 status `failed`, 60 attempt questions (60
answered); one `exam_results` row 13/60, `passed = false`, «Insuficiente»; verification `"total_rule": "13*100 >= 85*60"`, regrade and
`mastery_updates` (`exposures_added 60`) ok; progress FINAL `passed_at` unchanged (16:59:34), best 96,667, last 21,667, attempts 2;
the FINAL card keeps «Aprobado · Mejor 96,7 % · Último 21,7 %» and #/resumen keeps «Simulacro final superado con un 96,7%»; 0 duplicate
results; `engine_errors` 0.

#### 11.7.3 Regression of the touched pages (both sizes)

| Page | Desktop 1440 | Emulated iPhone 13 |
|---|---|---|
| Result pages CH7, CH8, COMP, FINAL #1, CH6 #2 (failed), FINAL #2 (failed) | summaries, dual-rule texts and actions as in 11.3; filters unaffected; no horizontal overflow (scrollWidth 1440 = clientWidth) | no overflow (390 = 390) |
| #/resultados, #/ (dashboard), #/examenes, #/resumen | content as in R4-07…R4-12; no overflow | no overflow |
| FINAL ready screen (runner) | R4-09; no overflow | no overflow |
| Practice session + feedback + session result | R4-06; session result «66,7 % · Necesita repasar» | session result «0 % · Insuficiente» |
| Console / network | **0 console errors**, all RPCs HTTP 200 in every real-backend run | same |

The only console errors were the two intended «Failed to load resource: 400» lines produced by the simulated `AML_LOCKED` responses.
Test artefact, not a defect: in the first F-3 run the CH7 check reused the same page and read the FINAL toast that was still on screen;
repeated in fresh pages (R4-10), the CH7/COMP messages are the chapter ones.

#### 11.7.4 New observations (Info, no new Critical/High/Medium/Low issue)

| Id | Sev. | Observation | Reproduction |
|---|---|---|---|
| N-1 | Info | In a practice session with immediate feedback, opening one of the feedback PDF links and going back shows the **next** question («Pregunta 2 de 3 · Mostrar pregunta»); the feedback of the question just answered is not shown again (it is still in the session's final correction). Pre-existing behaviour (the single link before PR #4 did the same); now more likely because there are several page links. | #/practica → start → answer → click a «Ver en el PDF: pág. …» link → Back. |
| N-2 | Info | «Mejor nota por capítulo» says «1 intentos» (plural) for modules with one attempt. Pre-existing. | #/resultados after one attempt of a module. |
| — | Info | F-6 (awkward «apartado párr. 1» labels) was not part of PR #4 and remains open (Info). | as 11.4. |

#### 11.7.5 Production records and real-student check

Created for qa-student-07 only and listed in the private ledger: 2 practice sessions (f7dc9d9d, 3 questions; ea06a109, 2 questions)
with their results, and FINAL attempt #2 (9abeab3a, 60 questions, failed on purpose) with its result; mastery/history updates.
Account totals now: 10 attempts, 10 results, 10 progress rows (CH1–CH8, COMP, FINAL — the «11» in 11.5 was a miscount), mastery 204 /
history 254 rows, 0 reports. Simulated `AML_LOCKED` requests never reached the server. No other account was used; no setting,
threshold, allowlist entry or question state was changed; no cleanup was done.

Real student's data — aggregate counts for all non-QA accounts, before (17:33 UTC) and after (17:45 UTC): attempts 1 (latest
2026-12-02 10:26:05), results 0, progress rows 2 (latest change 2026-11-30 21:07), mastery 0, question history 0, reports 0, result
corrections 0, settings rows 2, inactive questions (bank-wide) 0 — **unchanged** (and identical to 11.5). No real-student row was read.

#### 11.7.6 Verdict for the targeted verification (current)

**OPERATIONAL** — for the production deployment as exercised with a Chromium-engine browser (desktop 1440 and emulated iPhone 13).

- F-1, F-2, F-4, F-5 and F-7 retested in production against the original reproduction steps and **fixed**; F-3 **fixed** on the deployed
  frontend with a simulated server refusal (a real locked-FINAL refusal is not reachable with this account: NOT APPLICABLE in production,
  server behaviour already PASS in TV02/TV16). TV19 and TV33 change from FAIL (Low) to **PASS**.
- Section 11 test cases: 33 — **33 PASS**, 0 FAIL; retest cases R4-01…R4-14: 14 PASS.
- Core student workflow (CH6–COMP, FINAL pass and FINAL fail, retry) passes in production; the administrator workflow is unchanged since
  section 10 (not touched by PR #4, not re-run).
- Open issues: 0 Critical, 0 High, 0 Medium, 0 Low; Info only (F-6, N-1, N-2).
- Scope unchanged: Safari/WebKit, Firefox, Edge, physical devices and real Google sign-in remain BLOCKED pending the owner's checklist
  (section 6); the verdict must be revisited if any of those checks fails.
