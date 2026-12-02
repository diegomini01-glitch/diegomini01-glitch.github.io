import { h, clear, icon, loading, toast } from './ui.js';
import { sb, configured, api, ApiError, NETWORK_MESSAGE, isNetworkFailure } from './api.js';

const NAV = [
  { href: '#/', label: 'Inicio', icon: 'home', tab: true },
  { href: '#/temario', label: 'Temario', icon: 'book' },
  { href: '#/examenes', label: 'Exámenes', icon: 'cap', tab: true },
  { href: '#/repaso', label: 'Repaso inteligente', icon: 'shuffle', tab: true, short: 'Repaso' },
  { href: '#/practica', label: 'Práctica libre', icon: 'target' },
  { href: '#/resultados', label: 'Mis resultados', icon: 'chart', tab: true, short: 'Resultados' },
  { href: '#/pdf', label: 'Documento PDF', icon: 'file', tab: true, short: 'PDF' },
];

const ROUTES = [
  [/^#\/?$/, () => import('./views/dashboard.js')],
  [/^#\/temario$/, () => import('./views/syllabus.js')],
  [/^#\/examenes$/, () => import('./views/exams.js')],
  [/^#\/examen\/([\w-]+)$/, () => import('./views/runner.js')],
  [/^#\/sesion\/([\w-]+)$/, () => import('./views/runner.js')],
  [/^#\/resultado\/([\w-]+)$/, () => import('./views/result.js')],
  [/^#\/repaso$/, () => import('./views/review.js')],
  [/^#\/errores$/, () => import('./views/review.js')],
  [/^#\/practica$/, () => import('./views/practice.js')],
  [/^#\/resultados$/, () => import('./views/history.js')],
  [/^#\/pdf(?:\/(\d+))?$/, () => import('./views/pdfpage.js')],
  [/^#\/resumen$/, () => import('./views/summary.js')],
  [/^#\/admin$/, () => import('./views/admin.js')],
];

export const state = { session: null, user: null, isAdmin: false, allowed: true, cleanup: null, notice: null, booted: false, routes: 0 };
const EXPIRED = 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
const root = document.getElementById('app');

export function navigate(hash) { if (location.hash === hash) route(); else location.hash = hash; }
export function onCleanup(fn) { const prev = state.cleanup; state.cleanup = () => { prev?.(); fn(); }; }

function shell(content) {
  const current = location.hash || '#/';
  const active = (href) => (href === '#/' ? current === '#/' || current === '' : current.startsWith(href)) ? 'page' : null;
  const navLinks = () => NAV.map((n) => h('a', { href: n.href, 'aria-current': active(n.href) }, icon(n.icon), n.label));
  const logout = async () => { await sb().auth.signOut(); location.hash = '#/'; location.reload(); };
  // mobile menu: modal sheet; Escape / backdrop close it and return focus to the toggle; links close it (OPQA B-14)
  const menuBtn = h('button', { class: 'btn sm ghost', 'aria-label': 'Abrir menú', 'aria-expanded': 'false', 'aria-controls': 'menu-sheet',
    'aria-haspopup': 'dialog', onclick: () => openMenu() }, icon('menu'));
  const openMenu = () => {
    document.getElementById('menu-sheet')?.remove();
    const panel = h('nav', { class: 'panel nav', 'aria-label': 'Menú' },
      brandRow(),
      navLinks(), state.isAdmin ? h('a', { href: '#/admin' }, icon('settings'), 'Administración') : null,
      h('button', { class: 'btn ghost', style: { justifyContent: 'flex-start', marginTop: '12px' }, onclick: logout }, icon('logout'), 'Cerrar sesión'));
    const sheet = h('div', { class: 'menu-sheet', id: 'menu-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menú' }, panel);
    const focusables = () => [...panel.querySelectorAll('a[href], button:not([disabled])')];
    const close = (restore) => {
      if (!sheet.isConnected) return;
      sheet.remove(); document.removeEventListener('keydown', onKey, true);
      menuBtn.setAttribute('aria-expanded', 'false');
      if (restore && menuBtn.isConnected) menuBtn.focus();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key === 'Tab') {                       // keep keyboard focus inside the open menu
        const f = focusables(); if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!sheet.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    };
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) close(true);
      else if (e.target.closest('a')) close(false);   // navigation: the new page moves focus to its main content
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(sheet);
    menuBtn.setAttribute('aria-expanded', 'true');
    (panel.querySelector('a[aria-current="page"]') || focusables()[0])?.focus();
    onCleanup(() => close(false));
  };
  return h('div', { class: 'shell' },
    h('aside', { class: 'side' },
      brandRow(),
      h('nav', { class: 'nav', 'aria-label': 'Principal' }, navLinks(),
        state.isAdmin ? h('a', { href: '#/admin', 'aria-current': active('#/admin') }, icon('settings'), 'Administración') : null),
      h('div', { class: 'foot' }, legalLinks(), h('span', null, state.user?.email || ''),
        h('button', { class: 'btn sm', onclick: logout }, icon('logout'), 'Cerrar sesión'))),
    h('header', { class: 'topbar' }, h('div', { class: 'row', style: { gap: '10px' } }, h('span', { class: 'mark', 'aria-hidden': 'true', style: { width: '32px', height: '32px', fontSize: '1rem' } }, 'C'), h('b', { style: { fontFamily: 'var(--display)', fontSize: '1.08rem' } }, 'Celia sin Límites')),
      menuBtn),
    h('main', { class: 'main', id: 'main', tabindex: '-1' }, content),
    h('nav', { class: 'tabbar', 'aria-label': 'Accesos rápidos' },
      NAV.filter((n) => n.tab).map((n) => h('a', { href: n.href, 'aria-current': active(n.href) }, icon(n.icon), n.short || n.label))));
}

export async function route() {
  state.cleanup?.(); state.cleanup = null;
  state.routes++;   // render counter (diagnostics and the single-render browser check, OPQA B-16)
  document.documentElement.dataset.routes = String(state.routes);
  const full = location.hash || '#/';
  if (/^#(access_token|error|type)=/.test(full)) return;   // auth redirect fragments are handled by the client
  if (!state.session) return renderLogin();
  if (!state.allowed) return renderNoAccess();
  const [hash, qs] = full.split('?');
  const query = new URLSearchParams(qs || '');
  const match = ROUTES.find(([re]) => re.test(hash));
  const holder = h('div', null, loading());
  clear(root).append(shell(holder));
  document.getElementById('main')?.focus({ preventScroll: true });
  if (!match) { clear(holder).append(notFoundBox('Página no encontrada.')); return; }
  const params = hash.match(match[0]).slice(1);
  try {
    const mod = await match[1]();
    await mod.render(holder, { params, hash, query, state });
    announcePage(holder, hash);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'AML_AUTH') return sessionExpired();
    if (e instanceof ApiError && e.code === 'AML_NOT_ALLOWED') { state.allowed = false; return renderNoAccess(); }
    // a missing attempt/result cannot be fixed by retrying: offer a way back instead (OPQA B-19)
    if (e instanceof ApiError && e.code === 'AML_NOT_FOUND') { clear(holder).append(notFoundBox(e.message)); return; }
    console.error(e);
    // never show raw technical (English) errors: failed view downloads (offline) and other unexpected errors (OPQA B-07)
    const msg = e instanceof ApiError ? e.message
      : isNetworkFailure(e) || /dynamically imported module|importing a module script|module script failed/i.test(e?.message || '')
        ? 'Sin conexión con el servidor: no se ha podido cargar esta página. Comprueba tu conexión y pulsa «Reintentar».'
        : 'No se ha podido cargar la página. Inténtalo de nuevo.';
    clear(holder).append(h('div', { class: 'callout bad', role: 'alert' }, h('p', null, msg),
      h('button', { class: 'btn sm', onclick: () => route() }, icon('refresh'), 'Reintentar')));
  }
  window.scrollTo(0, 0);
}

function notFoundBox(text) {
  return h('div', { class: 'callout warn', role: 'alert' }, h('p', null, text),
    h('div', { class: 'row' }, h('a', { class: 'btn sm primary', href: '#/' }, icon('home'), 'Ir a Inicio'),
      h('a', { class: 'btn sm', href: '#/resultados' }, icon('chart'), 'Mis resultados')));
}

// The stored session is no longer valid (expired or revoked token): back to the login page with an explanation (OPQA B-15)
async function sessionExpired() {
  state.notice = EXPIRED;
  state.session = null; state.user = null; state.isAdmin = false; state.allowed = true;
  try { await sb().auth.signOut({ scope: 'local' }); } catch { /* the local session is dropped anyway */ }
  renderLogin();
}

// Announce the new page once it has rendered (replaces an app-wide aria-live region that re-read whole pages; audit L-3)
function announcePage(holder, hash) {
  const title = hash === '#/' ? 'Inicio' : holder.querySelector('h1')?.textContent?.trim();
  if (!title) return;
  document.title = `${title} · Celia sin Límites`;
  let live = document.getElementById('route-status');
  if (!live) { live = h('p', { id: 'route-status', class: 'sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' }); document.body.append(live); }
  live.textContent = '';
  setTimeout(() => { live.textContent = `Página: ${title}`; }, 50);
}

// Production uses Google sign-in only (Supabase e-mail provider disabled). The e-mail/password form is kept for
// localhost, where the automated tests sign in against the local test endpoint.
const PASSWORD_LOGIN = ['localhost', '127.0.0.1'].includes(location.hostname);

function renderLogin(mode = 'login') {
  if (!PASSWORD_LOGIN && mode !== 'login') mode = 'login';
  const msg = h('p', { class: 'small', role: 'alert', style: { minHeight: '1.4em', color: 'var(--bad)' } }, mode === 'login' ? state.notice : null);
  const email = h('input', { type: 'email', autocomplete: 'username', required: true, id: 'email' });
  const pass = h('input', { type: 'password', autocomplete: mode === 'reset' ? 'new-password' : 'current-password', required: true, id: 'pass', minlength: 8 });
  const submit = h('button', { class: 'btn primary block', type: 'submit' }, mode === 'reset' ? 'Guardar nueva contraseña' : mode === 'forgot' ? 'Enviar enlace' : 'Entrar');
  const form = h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); msg.textContent = ''; submit.disabled = true;
      try {
        if (mode === 'login') {
          const { error } = await sb().auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
          if (error) throw error;
        } else if (mode === 'forgot') {
          const { error } = await sb().auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
          if (error) throw error;
          msg.style.color = 'var(--ok)'; msg.textContent = 'Si la dirección existe, recibirás un correo con un enlace para crear una nueva contraseña.';
        } else if (mode === 'reset') {
          const { error } = await sb().auth.updateUser({ password: pass.value });
          if (error) throw error;
          toast('Contraseña actualizada'); await loadRole(); return navigate('#/');
        }
      } catch (err) {
        msg.style.color = 'var(--bad)';
        msg.textContent = /invalid/i.test(err.message || '') ? 'Correo o contraseña incorrectos.' : (err.message || 'No se pudo completar la operación.');
      } finally { submit.disabled = false; }
    } },
    mode !== 'reset' ? h('label', { class: 'field', for: 'email' }, 'Correo electrónico', email) : null,
    mode !== 'forgot' ? h('label', { class: 'field', for: 'pass' }, mode === 'reset' ? 'Nueva contraseña (mínimo 8 caracteres)' : 'Contraseña', pass) : null,
    msg, submit,
    mode === 'login' ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => renderLogin('forgot') }, 'He olvidado mi contraseña')
                     : h('button', { type: 'button', class: 'btn ghost sm', onclick: () => renderLogin('login') }, 'Volver'));
  const google = mode === 'login' ? h('div', { class: 'stack', style: { marginBottom: '14px' } },
    h('button', { type: 'button', class: 'btn primary block', onclick: async () => {
        const { error } = await sb().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
        if (error) { msg.style.color = 'var(--bad)'; msg.textContent = 'No se pudo iniciar sesión con Google.'; }
      } }, googleIcon(), 'Continuar con Google'),
    PASSWORD_LOGIN ? h('div', { class: 'row xs muted', style: { justifyContent: 'center' } }, 'o con correo y contraseña (solo entorno local)') : null) : null;
  clear(root).append(h('main', { class: 'landing', id: 'main' },
    h('section', { class: 'side-art', 'aria-labelledby': 'land-t' },
      h('div', { class: 'row', style: { gap: '12px', position: 'relative', zIndex: 1 } }, h('span', { class: 'mark', 'aria-hidden': 'true' }, 'C'),
        h('span', { style: { fontFamily: 'var(--display)', fontSize: '1.2rem', fontWeight: 600 } }, 'Celia sin Límites')),
      h('div', { style: { position: 'relative', zIndex: 1 } },
        h('h1', { id: 'land-t' }, 'Domina la Ley 10/2010, ', h('em', null, 'sin límites'), '.'),
        h('p', null, 'Plataforma personal de estudio de la Ley 10/2010, de prevención del blanqueo de capitales y de la financiación del terrorismo: exámenes adaptativos por capítulos, repaso inteligente y el texto oficial del BOE siempre a mano.'),
        h('div', { class: 'feat' },
          h('div', null, h('b', null, 'Exámenes adaptativos'), 'Preguntas nuevas en cada intento y refuerzo de lo que fallas.'),
          h('div', null, h('b', null, 'Repaso espaciado'), 'Cada concepto vuelve cuando más te ayuda a recordarlo.'),
          h('div', null, h('b', null, 'Correcciones con la ley'), 'Cada respuesta explicada con su artículo y página del PDF.'),
          h('div', null, h('b', null, 'Tu progreso, en cualquier dispositivo'), 'Guarda el examen y continúa desde el móvil o el ordenador.'))),
      h('div', { class: 'legal-links', style: { position: 'relative', zIndex: 1, color: 'rgba(255,250,242,.7)' } },
        h('a', { href: 'privacidad/', style: { color: 'rgba(255,250,242,.8)' } }, 'Política de privacidad'),
        h('a', { href: 'terminos/', style: { color: 'rgba(255,250,242,.8)' } }, 'Términos del servicio'))),
    h('section', { class: 'form-side' }, h('div', { class: 'card' },
      h('div', { class: 'row', style: { gap: '10px', marginBottom: '14px' } }, h('span', { class: 'mark', 'aria-hidden': 'true' }, 'C'),
        h('span', { style: { fontFamily: 'var(--display)', fontSize: '1.15rem', fontWeight: 600 } }, 'Celia sin Límites')),
      h('h2', { style: { fontSize: '1.6rem' } }, mode === 'reset' ? 'Nueva contraseña' : 'Bienvenida'),
      h('p', { class: 'muted small', style: { margin: '6px 0 20px' } },
        mode === 'forgot' ? 'Te enviaremos un enlace para restablecer la contraseña.' : 'Accede con tu cuenta de Google autorizada.'),
      google, PASSWORD_LOGIN ? form : msg,
      h('p', { class: 'disclaimer', style: { marginTop: '18px' } }, 'Herramienta de estudio personal. No es una titulación, certificación ni acreditación oficial.'),
      h('p', { class: 'xs muted', style: { marginTop: '10px' } }, 'Al continuar aceptas los ', h('a', { href: 'terminos/' }, 'Términos del servicio'),
        ' y la ', h('a', { href: 'privacidad/' }, 'Política de privacidad'), '.')))));
  if (mode !== 'login') (mode === 'reset' ? pass : email).focus();
}

function googleIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('width', '18'); svg.setAttribute('height', '18');
  [['#4285F4', 'M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2.1-1.9 3.2-4.8 3.2-8.2z'],
   ['#34A853', 'M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z'],
   ['#FBBC05', 'M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10l3.7-2.9z'],
   ['#EA4335', 'M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z']].forEach(([f, d]) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('fill', f); p.setAttribute('d', d); svg.append(p);
  });
  return svg;
}

function brandRow() {
  return h('div', { class: 'brand-row' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, 'C'),
    h('div', { class: 'brand' }, h('b', null, 'Celia sin Límites'), h('span', null, 'Ley 10/2010 · Prevención del blanqueo')));
}
function legalLinks() {
  return h('div', { class: 'legal-links' }, h('a', { href: 'privacidad/' }, 'Privacidad'), h('a', { href: 'terminos/' }, 'Términos'));
}
export function firstName() {
  const m = state.user?.user_metadata || {};
  const n = m.given_name || (m.full_name || m.name || '').split(' ')[0] || '';
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
}

function renderNoAccess() {
  clear(root).append(h('main', { class: 'auth', id: 'main' }, h('div', { class: 'card' },
    h('h1', null, 'Sin acceso'),
    h('p', { class: 'muted' }, `La cuenta ${state.user?.email || ''} no está autorizada para usar esta plataforma.`),
    h('p', { class: 'small muted' }, 'Si deberías tener acceso, inicia sesión con la cuenta autorizada o pide al administrador que la añada.'),
    h('button', { class: 'btn primary block', onclick: async () => { await sb().auth.signOut(); state.allowed = true; renderLogin(); } }, 'Cerrar sesión y usar otra cuenta'))));
}

function renderNotConfigured() {
  clear(root).append(h('main', { class: 'auth', id: 'main' }, h('div', { class: 'card' },
    h('h1', null, 'Plataforma pendiente de conexión'),
    h('p', { class: 'muted' }, 'Falta configurar la conexión con la base de datos (archivo js/config.js). Consulta project/aml/DEPLOYMENT.md.'))));
}

async function boot() {
  if (!configured()) return renderNotConfigured();
  let client;
  try { client = sb(); } catch (e) { clear(root).append(h('p', { class: 'noscript' }, e.message)); return; }
  // A stored session at start-up means the user was signed in; if it cannot be restored, the session has expired.
  let hadStored = false;
  try { hadStored = Boolean(localStorage.getItem('aml-auth')); } catch { /* storage unavailable */ }
  // The client restores the stored session (or completes the OAuth redirect) during initialisation and reports it as
  // SIGNED_IN; boot() renders the first page itself, so the listener only renders for changes AFTER boot — otherwise
  // every page load rendered twice (OPQA B-16).
  client.auth.onAuthStateChange((event, session) => {
    const had = Boolean(state.session);
    state.session = session; state.user = session?.user || null;
    if (event === 'PASSWORD_RECOVERY') return renderLogin('reset');
    if (!state.booted) return;
    if (event === 'SIGNED_IN' && !had) { state.notice = null; loadRole().then(route); }
    if (event === 'SIGNED_OUT') { state.allowed = true; state.isAdmin = false; renderLogin(); }
  });
  const { data, error } = await client.auth.getSession();
  state.session = data.session; state.user = data.session?.user || null;
  if (!state.session && (error || hadStored)) state.notice = navigator.onLine === false ? NETWORK_MESSAGE : EXPIRED;
  if (state.session) await loadRole();
  state.booted = true;
  if (state.authFailed) return sessionExpired();
  route();
}
async function loadRole() {
  state.authFailed = false;
  try { const w = await api.whoami(); state.allowed = Boolean(w?.allowed); state.isAdmin = state.allowed && w.role === 'admin'; }
  catch (e) {
    state.allowed = true; state.isAdmin = false;   // network errors surface on the next call
    if (e instanceof ApiError && e.code === 'AML_AUTH') state.authFailed = true;
  }
}

window.addEventListener('hashchange', () => { if (state.session) route(); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
