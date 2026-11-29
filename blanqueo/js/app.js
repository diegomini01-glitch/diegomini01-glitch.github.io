import { h, clear, icon, loading, toast } from './ui.js';
import { sb, configured, api, ApiError } from './api.js';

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

export const state = { session: null, user: null, isAdmin: false, cleanup: null };
const root = document.getElementById('app');

export function navigate(hash) { if (location.hash === hash) route(); else location.hash = hash; }
export function onCleanup(fn) { const prev = state.cleanup; state.cleanup = () => { prev?.(); fn(); }; }

function shell(content) {
  const current = location.hash || '#/';
  const active = (href) => (href === '#/' ? current === '#/' || current === '' : current.startsWith(href)) ? 'page' : null;
  const navLinks = () => NAV.map((n) => h('a', { href: n.href, 'aria-current': active(n.href) }, icon(n.icon), n.label));
  const logout = async () => { await sb().auth.signOut(); location.hash = '#/'; location.reload(); };
  const openMenu = () => {
    const sheet = h('div', { class: 'menu-sheet', onclick: (e) => { if (e.target === sheet) sheet.remove(); } },
      h('nav', { class: 'panel nav', 'aria-label': 'Menú' },
        h('div', { class: 'brand' }, h('b', null, 'Prevención del blanqueo'), h('span', null, 'Ley 10/2010 · Plataforma de estudio')),
        navLinks(), state.isAdmin ? h('a', { href: '#/admin' }, icon('settings'), 'Administración') : null,
        h('button', { class: 'btn ghost', style: { justifyContent: 'flex-start', marginTop: '12px' }, onclick: logout }, icon('logout'), 'Cerrar sesión')));
    sheet.addEventListener('click', (e) => { if (e.target.closest('a')) sheet.remove(); });
    document.body.append(sheet);
  };
  return h('div', { class: 'shell' },
    h('aside', { class: 'side' },
      h('div', { class: 'brand' }, h('b', null, 'Prevención del blanqueo'), h('span', null, 'Ley 10/2010 · Plataforma de estudio')),
      h('nav', { class: 'nav', 'aria-label': 'Principal' }, navLinks(),
        state.isAdmin ? h('a', { href: '#/admin', 'aria-current': active('#/admin') }, icon('settings'), 'Administración') : null),
      h('div', { class: 'foot' }, h('span', null, state.user?.email || ''),
        h('button', { class: 'btn sm', onclick: logout }, icon('logout'), 'Cerrar sesión'))),
    h('header', { class: 'topbar' }, h('b', null, 'Prevención del blanqueo'),
      h('button', { class: 'btn sm ghost', 'aria-label': 'Abrir menú', onclick: openMenu }, icon('menu'))),
    h('main', { class: 'main', id: 'main', tabindex: '-1' }, content),
    h('nav', { class: 'tabbar', 'aria-label': 'Accesos rápidos' },
      NAV.filter((n) => n.tab).map((n) => h('a', { href: n.href, 'aria-current': active(n.href) }, icon(n.icon), n.short || n.label))));
}

export async function route() {
  state.cleanup?.(); state.cleanup = null;
  const full = location.hash || '#/';
  if (/^#(access_token|error|type)=/.test(full)) return;   // auth redirect fragments are handled by the client
  if (!state.session) return renderLogin();
  const [hash, qs] = full.split('?');
  const query = new URLSearchParams(qs || '');
  const match = ROUTES.find(([re]) => re.test(hash));
  const holder = h('div', null, loading());
  clear(root).append(shell(holder));
  document.getElementById('main')?.focus({ preventScroll: true });
  if (!match) { clear(holder).append(h('p', null, 'Página no encontrada.')); return; }
  const params = hash.match(match[0]).slice(1);
  try {
    const mod = await match[1]();
    await mod.render(holder, { params, hash, query, state });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'AML_AUTH') { await sb().auth.signOut(); state.session = null; return renderLogin(); }
    console.error(e);
    clear(holder).append(h('div', { class: 'callout bad', role: 'alert' }, h('p', null, e.message || 'Error al cargar la página.'),
      h('button', { class: 'btn sm', onclick: () => route() }, icon('refresh'), 'Reintentar')));
  }
  window.scrollTo(0, 0);
}

function renderLogin(mode = 'login') {
  const msg = h('p', { class: 'small', role: 'alert', style: { minHeight: '1.4em', color: 'var(--bad)' } });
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
          toast('Contraseña actualizada'); location.hash = '#/'; return boot();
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
  clear(root).append(h('main', { class: 'auth', id: 'main' }, h('div', { class: 'card' },
    h('h1', null, mode === 'reset' ? 'Nueva contraseña' : 'Prevención del blanqueo'),
    h('p', { class: 'muted small', style: { marginBottom: '18px' } },
      mode === 'forgot' ? 'Te enviaremos un enlace para restablecer la contraseña.' : 'Plataforma de estudio de la Ley 10/2010. Accede con tu cuenta.'),
    form,
    h('p', { class: 'disclaimer', style: { marginTop: '18px' } }, 'Herramienta de estudio personal. No es una titulación ni una acreditación oficial.'))));
  (mode === 'reset' ? pass : email).focus();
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
  client.auth.onAuthStateChange((event, session) => {
    const had = Boolean(state.session);
    state.session = session; state.user = session?.user || null;
    if (event === 'PASSWORD_RECOVERY') return renderLogin('reset');
    if (event === 'SIGNED_IN' && !had) { loadRole().then(route); }
    if (event === 'SIGNED_OUT') renderLogin();
  });
  const { data } = await client.auth.getSession();
  state.session = data.session; state.user = data.session?.user || null;
  if (state.session) await loadRole();
  route();
}
async function loadRole() { try { state.isAdmin = Boolean(await api.isAdmin()); } catch { state.isAdmin = false; } }

window.addEventListener('hashchange', () => { if (state.session) route(); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
