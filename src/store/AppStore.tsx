import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import type { ReactNode } from 'react';
import { SEED_CUSTOMERS } from '../data/customers';
import { SEED_DEALS } from '../data/deals';
import { SEED_EVENTS } from '../data/events';
import { HISTORY } from '../data/history';
import { DEFAULT_PAYMENT_PLAN, paymentSchedule, PHASES, projectFromDeal, SEED_PROJECTS } from '../data/projects';
import { STAGES, STAGE_BY_ID } from '../data/stages';
import { daysSince, setCurrentCurrency, uid } from '../lib/format';
import { isValidPaymentPlan, RATE_CARD, ROLES } from '../lib/quote';
import type { Activity, CalendarEvent, ClosedDeal, Customer, CustomerMeta, Deal, Milestone, MilestoneStatus, Project, Settings, StageId } from '../types';

/**
 * Store global de la demo (Context + useReducer, sin dependencias).
 * Una sola fuente de verdad: lo que pasa en Pipeline se refleja en
 * Projects, Finance, Customers y Overview. En producción, este archivo
 * sería el borde con la API (React Query / tRPC / Supabase).
 */

export interface State {
  deals: Deal[];
  /** Directorio de clientes y prospectos (editable) */
  customers: Customer[];
  projects: Project[];
  events: CalendarEvent[];
  /** Deals marcados como perdidos durante la demo (se suman al historial en Growth/Overview/Customers) */
  lost: ClosedDeal[];
  /** Si el historial de ejemplo (12 meses de deals cerrados) se suma al historial; "Empezar desde cero" lo apaga */
  sampleHistory: boolean;
  /** Ajustes de la agencia (perfil, empresa, moneda, tarifario, plan de pagos, equipo) */
  settings: Settings;
}

export const STORAGE_KEY = 'rapport-state-v3';
/** Clave anterior (sin `settings`): se migra al cargar */
export const LEGACY_STORAGE_KEY = 'rapport-state-v2';

/** Ajustes por defecto: los valores que antes estaban fijos en el código */
export const defaultSettings = (): Settings => ({
  profile: { name: 'Andrea Paz', role: 'Head of Sales' },
  company: { name: 'DigiHME', ruc: '', address: '', email: '', phone: '', web: '', logo: '' },
  currency: 'PEN',
  rateCard: { ...RATE_CARD },
  paymentPlan: [...DEFAULT_PAYMENT_PLAN],
  defaultIncludeTax: false,
  team: [
    { id: 'tm-1', name: 'Andrea Paz', role: 'Head of Sales' },
    { id: 'tm-2', name: 'Diego Salas', role: 'Account Manager' },
    { id: 'tm-3', name: 'Lucía Ferré', role: 'Account Manager' },
    { id: 'tm-4', name: 'Camila Ruiz', role: 'Tech Lead' },
    { id: 'tm-5', name: 'Joaquín Mora', role: 'Frontend Developer' },
    { id: 'tm-6', name: 'Elena Paredes', role: 'DevOps Engineer' },
    { id: 'tm-7', name: 'Bruno Céspedes', role: 'Backend Developer' },
    { id: 'tm-8', name: 'Valentina Soto', role: 'UI/UX Designer' },
    { id: 'tm-9', name: 'Renzo Abad', role: 'QA Engineer' },
  ],
  lastBackupAt: null,
});

export const seedState = (): State => ({
  deals: SEED_DEALS,
  customers: SEED_CUSTOMERS,
  projects: SEED_PROJECTS,
  events: SEED_EVENTS,
  lost: [],
  sampleHistory: true,
  settings: defaultSettings(),
});

/** Estado vacío ("Empezar desde cero"): sin datos de ejemplo, conservando los ajustes dados */
export const emptyState = (settings: Settings): State => ({
  deals: [],
  customers: [],
  projects: [],
  events: [],
  lost: [],
  sampleHistory: false,
  settings,
});

export type CustomerError = 'company' | 'duplicate' | 'since';

/** Reglas de un cliente: nombre obligatorio y único (sin importar mayúsculas), año válido */
export function validateCustomer(c: CustomerMeta, customers: Customer[], selfId?: string): CustomerError[] {
  const errors: CustomerError[] = [];
  const name = c.company.trim().toLowerCase();
  if (!name) errors.push('company');
  else if (customers.some((x) => x.id !== selfId && x.company.trim().toLowerCase() === name)) errors.push('duplicate');
  if (!Number.isInteger(c.since) || c.since < 1900 || c.since > 2100) errors.push('since');
  return errors;
}

export type SettingsError = 'profile' | 'company' | 'rateCard' | 'paymentPlan' | 'team';

/** Reglas de los ajustes; el reducer rechaza cualquier cambio que deje alguna sin cumplir */
export function validateSettings(s: Settings): SettingsError[] {
  const errors: SettingsError[] = [];
  if (!s.profile.name.trim()) errors.push('profile');
  if (!s.company.name.trim()) errors.push('company');
  if (!ROLES.every((r) => Number.isFinite(s.rateCard[r]) && s.rateCard[r] >= 0)) errors.push('rateCard');
  if (!isValidPaymentPlan(s.paymentPlan)) errors.push('paymentPlan');
  if (s.team.some((m) => !m.name.trim())) errors.push('team');
  return errors;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

/** Ajustes guardados → ajustes completos: cada campo faltante o inválido vuelve a su valor por defecto */
export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!isRecord(raw)) return d;
  const profile = isRecord(raw.profile) ? raw.profile : {};
  const company = isRecord(raw.company) ? raw.company : {};
  const rates = isRecord(raw.rateCard) ? raw.rateCard : {};
  const plan = Array.isArray(raw.paymentPlan) && raw.paymentPlan.every((p): p is number => typeof p === 'number') ? raw.paymentPlan : null;
  const team = Array.isArray(raw.team)
    ? raw.team.filter(isRecord).map((m, i) => ({ id: str(m.id, `tm-${i + 1}`), name: str(m.name, ''), role: str(m.role, '') }))
    : d.team;
  return {
    profile: { name: str(profile.name, d.profile.name), role: str(profile.role, d.profile.role) },
    company: {
      name: str(company.name, d.company.name),
      ruc: str(company.ruc, ''),
      address: str(company.address, ''),
      email: str(company.email, ''),
      phone: str(company.phone, ''),
      web: str(company.web, ''),
      logo: str(company.logo, ''),
    },
    currency: raw.currency === 'USD' || raw.currency === 'PEN' ? raw.currency : d.currency,
    rateCard: Object.fromEntries(
      ROLES.map((r) => {
        const v = rates[r];
        return [r, typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d.rateCard[r]];
      }),
    ) as Settings['rateCard'],
    paymentPlan: plan && isValidPaymentPlan(plan) ? [...plan] : d.paymentPlan,
    defaultIncludeTax: typeof raw.defaultIncludeTax === 'boolean' ? raw.defaultIncludeTax : d.defaultIncludeTax,
    team: team.filter((m) => m.name.trim()),
    lastBackupAt: typeof raw.lastBackupAt === 'string' ? raw.lastBackupAt : null,
  };
}

/**
 * Estado guardado (v3, o v2 sin ajustes) → estado de la app. Devuelve null si no sirve.
 * La migración v2 → v3 conserva deals, proyectos, eventos y perdidos y añade los ajustes por defecto.
 */
export function migrateState(parsed: unknown): State | null {
  if (!isRecord(parsed)) return null;
  const { deals, customers, projects, events, lost, sampleHistory } = parsed;
  if (!Array.isArray(deals) || !Array.isArray(projects) || !Array.isArray(events)) return null;
  return {
    deals: deals as Deal[],
    // Guardado antes de que los clientes fueran editables: se parte de los de ejemplo
    customers: Array.isArray(customers) ? (customers as Customer[]) : SEED_CUSTOMERS,
    projects: projects as Project[],
    events: events as CalendarEvent[],
    lost: Array.isArray(lost) ? (lost as ClosedDeal[]) : [],
    sampleHistory: typeof sampleHistory === 'boolean' ? sampleHistory : true,
    settings: normalizeSettings(parsed.settings),
  };
}

/** Estado guardado en el navegador (v3; si no hay, migra el v2); si no hay o está corrupto, datos de ejemplo */
export function loadState(storage: Pick<Storage, 'getItem'> = localStorage): State {
  for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      return migrateState(JSON.parse(raw)) ?? seedState();
    } catch {
      return seedState();
    }
  }
  return seedState();
}

/** Días sin respaldo a partir de los cuales Ajustes muestra el aviso */
export const BACKUP_STALE_DAYS = 7;

/** Nombre del archivo de respaldo con la fecha local: `rapport-backup-2025-01-15.json` */
export function backupFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `rapport-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/** Estado → JSON del respaldo (todo el estado: datos, historial y ajustes) */
export function serializeBackup(state: State): string {
  const { deals, customers, projects, events, lost, sampleHistory, settings } = state;
  return JSON.stringify({ deals, customers, projects, events, lost, sampleHistory, settings }, null, 2);
}

/** True si nunca se exportó un respaldo o el último tiene más de 7 días */
export function isBackupStale(lastBackupAt: string | null, now: Date = new Date()): boolean {
  if (!lastBackupAt) return true;
  const at = new Date(lastBackupAt).getTime();
  if (Number.isNaN(at)) return true;
  return now.getTime() - at > BACKUP_STALE_DAYS * 86_400_000;
}

/** Motivo por el que un respaldo no se puede importar; `field` nombra la propiedad que falla */
export type BackupError = { kind: 'json' } | { kind: 'structure'; field: string };
export type BackupResult = { ok: true; state: State } | { ok: false; error: BackupError };

const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Lista de registros con `id` de texto (deals, clientes, proyectos, eventos, perdidos) */
const isRecordList = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every((x) => isRecord(x) && isString(x.id));

/** Primer campo de los ajustes que no tiene el tipo esperado (o null si todos lo tienen) */
function invalidSettingsField(s: Record<string, unknown>): string | null {
  const { profile, company, rateCard, paymentPlan, team } = s;
  if (!isRecord(profile) || !isString(profile.name) || !isString(profile.role)) return 'settings.profile';
  if (!isRecord(company) || !(['name', 'ruc', 'address', 'email', 'phone', 'web', 'logo'] as const).every((k) => isString(company[k]))) return 'settings.company';
  if (s.currency !== 'PEN' && s.currency !== 'USD') return 'settings.currency';
  if (!isRecord(rateCard) || !ROLES.every((r) => isNumber(rateCard[r]))) return 'settings.rateCard';
  if (!Array.isArray(paymentPlan) || !paymentPlan.every(isNumber)) return 'settings.paymentPlan';
  if (typeof s.defaultIncludeTax !== 'boolean') return 'settings.defaultIncludeTax';
  if (!Array.isArray(team) || !team.every((m) => isRecord(m) && isString(m.id) && isString(m.name) && isString(m.role))) return 'settings.team';
  if (s.lastBackupAt !== null && !isString(s.lastBackupAt)) return 'settings.lastBackupAt';
  return null;
}

/**
 * Texto de un archivo de respaldo → estado listo para reemplazar el actual.
 * Exige todas las propiedades con su tipo; si alguna falla, devuelve el error y no se toca nada.
 */
export function parseBackup(text: string): BackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: { kind: 'json' } };
  }
  const fail = (field: string): BackupResult => ({ ok: false, error: { kind: 'structure', field } });
  if (!isRecord(parsed)) return fail('root');
  for (const key of ['deals', 'customers', 'projects', 'events', 'lost'] as const) {
    if (!isRecordList(parsed[key])) return fail(key);
  }
  if (typeof parsed.sampleHistory !== 'boolean') return fail('sampleHistory');
  if (!isRecord(parsed.settings)) return fail('settings');
  const badSetting = invalidSettingsField(parsed.settings);
  if (badSetting) return fail(badSetting);
  const settings = parsed.settings as unknown as Settings;
  const [rule] = validateSettings(settings);
  if (rule) return fail(`settings.${rule}`);
  return {
    ok: true,
    state: {
      deals: parsed.deals as unknown as Deal[],
      customers: parsed.customers as unknown as Customer[],
      projects: parsed.projects as unknown as Project[],
      events: parsed.events as unknown as CalendarEvent[],
      lost: parsed.lost as unknown as ClosedDeal[],
      sampleHistory: parsed.sampleHistory,
      settings: {
        profile: settings.profile,
        company: settings.company,
        currency: settings.currency,
        rateCard: Object.fromEntries(ROLES.map((r) => [r, settings.rateCard[r]])) as Settings['rateCard'],
        paymentPlan: settings.paymentPlan,
        defaultIncludeTax: settings.defaultIncludeTax,
        team: settings.team,
        lastBackupAt: settings.lastBackupAt,
      },
    },
  };
}

/** Historial completo: deals perdidos en esta demo + historial de ejemplo (si no se empezó desde cero) */
export const historyOf = (state: Pick<State, 'lost' | 'sampleHistory'>): ClosedDeal[] => [...state.lost, ...(state.sampleHistory ? HISTORY : [])];

/** Datos editables de un proyecto (formulario de crear / editar) */
export type ProjectInput = Pick<Project, 'name' | 'company' | 'value' | 'phase' | 'health' | 'lead' | 'team' | 'startAt' | 'dueAt'>;

/**
 * Proyecto creado a mano (sin deal): hitos según el plan de pagos, el anticipo a 7 días
 * del inicio, el cierre en la entrega y los intermedios repartidos hasta el 60 % del plazo.
 */
export function createProject(input: ProjectInput, plan: readonly number[], id: string): Project {
  const start = new Date(input.startAt).getTime();
  const span = Math.max(0, new Date(input.dueAt).getTime() - start);
  const schedule = paymentSchedule(plan);
  const dueOf = (i: number, n: number) =>
    i === n - 1 ? input.dueAt : new Date(start + (i === 0 ? Math.min(7 * 86_400_000, span) : (span * 0.6 * i) / Math.max(1, n - 2))).toISOString();
  return {
    id,
    ...input,
    services: [],
    progress: 0,
    hoursUsed: 0,
    hoursBudget: Math.round(input.value / 75),
    sprint: 0,
    milestones: schedule.map((p, i, all) => ({
      id: `${id}-m${i + 1}`,
      label: p.label,
      pct: p.pct,
      amount: Math.round((input.value * p.pct) / 100),
      dueAt: dueOf(i, all.length),
      status: 'pending',
    })),
    isNew: true,
  };
}

/** Nuevo valor del proyecto → montos de los hitos aún no facturados (enviados y pagados no cambian) */
export const rescaleMilestones = (milestones: Milestone[], value: number): Milestone[] =>
  milestones.map((m) => (m.status === 'pending' || m.status === 'draft' ? { ...m, amount: Math.round((value * m.pct) / 100) } : m));

/** Siguiente número de factura correlativo a partir de las ya emitidas */
export function nextInvoiceNumber(projects: Project[]) {
  const max = projects
    .flatMap((p) => p.milestones)
    .map((m) => Number(m.invoiceNumber?.split('-')[1] ?? 0))
    .reduce((a, b) => Math.max(a, b), 1180);
  return `F001-${max + 1}`;
}

export type Action =
  | { type: 'deal/move'; id: string; stage: StageId; at: string; activityId: string }
  | { type: 'deal/reorder'; id: string; stage: StageId; beforeId: string | null; at: string; activityId: string }
  | { type: 'deal/add'; deal: Deal }
  | { type: 'deal/update'; id: string; patch: Partial<Deal> }
  | { type: 'deal/delete'; id: string }
  | { type: 'deal/log'; id: string; activity: Activity }
  | { type: 'deal/handoff'; dealId: string; project: Project; activity: Activity }
  | { type: 'project/add'; project: Project }
  | { type: 'project/update'; id: string; patch: Partial<Project> }
  | { type: 'project/delete'; id: string }
  | { type: 'deal/lose'; id: string; closed: ClosedDeal }
  | { type: 'milestone/status'; projectId: string; milestoneId: string; status: MilestoneStatus; at: string }
  | { type: 'event/add'; event: CalendarEvent }
  | { type: 'event/update'; id: string; patch: Partial<CalendarEvent> }
  | { type: 'event/delete'; id: string }
  | { type: 'settings/update'; patch: Partial<Settings> }
  | { type: 'customer/add'; customer: Customer }
  | { type: 'customer/update'; id: string; patch: Partial<CustomerMeta> }
  | { type: 'customer/delete'; id: string; cascade?: boolean }
  | { type: 'reset' }
  | { type: 'clear' }
  | { type: 'backup/exported'; at: string }
  | { type: 'backup/restore'; state: State };

/** Reducer puro: toda la lógica de negocio del store, testeable sin React */
export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'deal/move':
      return {
        ...state,
        deals: state.deals.map((d) => {
          if (d.id !== action.id || d.stage === action.stage) return d;
          const stage = STAGE_BY_ID[action.stage];
          return {
            ...d,
            stage: action.stage,
            probability: stage.probability,
            activities: [{ id: action.activityId, type: 'note', text: `Movido a ${stage.name}`, at: action.at }, ...d.activities],
          };
        }),
      };
    case 'deal/reorder': {
      const deal = state.deals.find((d) => d.id === action.id);
      if (!deal || action.beforeId === action.id) return state;
      const changesStage = deal.stage !== action.stage;
      const stage = STAGE_BY_ID[action.stage];
      const placed: Deal = changesStage
        ? {
            ...deal,
            stage: action.stage,
            probability: stage.probability,
            activities: [{ id: action.activityId, type: 'note', text: `Movido a ${stage.name}`, at: action.at }, ...deal.activities],
          }
        : deal;
      const rest = state.deals.filter((d) => d.id !== action.id);
      // Posición: antes de beforeId; si no existe, tras el último deal de la etapa (o al final)
      let index = action.beforeId === null ? -1 : rest.findIndex((d) => d.id === action.beforeId);
      if (index === -1) {
        let last = -1;
        rest.forEach((d, i) => {
          if (d.stage === action.stage) last = i;
        });
        index = last === -1 ? rest.length : last + 1;
      }
      const deals = [...rest.slice(0, index), placed, ...rest.slice(index)];
      if (!changesStage && deals.every((d, i) => d === state.deals[i])) return state;
      return { ...state, deals };
    }
    case 'deal/add':
      return { ...state, deals: [action.deal, ...state.deals] };
    case 'deal/update':
      if (!state.deals.some((d) => d.id === action.id)) return state;
      return { ...state, deals: state.deals.map((d) => (d.id === action.id ? { ...d, ...action.patch, id: d.id } : d)) };
    case 'deal/delete':
      if (!state.deals.some((d) => d.id === action.id)) return state;
      // Sus eventos y proyectos se conservan, sin el enlace al deal borrado
      return {
        ...state,
        deals: state.deals.filter((d) => d.id !== action.id),
        events: state.events.map((e) => (e.dealId === action.id ? { ...e, dealId: undefined } : e)),
        projects: state.projects.map((p) => (p.dealId === action.id ? { ...p, dealId: undefined } : p)),
      };
    case 'deal/log':
      return {
        ...state,
        deals: state.deals.map((d) => (d.id === action.id ? { ...d, activities: [action.activity, ...d.activities] } : d)),
      };
    case 'deal/handoff':
      return {
        ...state,
        projects: [action.project, ...state.projects],
        deals: state.deals.map((d) =>
          d.id === action.dealId
            ? { ...d, stage: 'kickoff', probability: 100, projectId: action.project.id, activities: [action.activity, ...d.activities] }
            : d,
        ),
      };
    case 'deal/lose':
      return { ...state, deals: state.deals.filter((d) => d.id !== action.id), lost: [action.closed, ...state.lost] };
    case 'project/add':
      if (state.projects.some((p) => p.id === action.project.id) || !action.project.name.trim() || !action.project.company.trim()) return state;
      return { ...state, projects: [action.project, ...state.projects] };
    case 'project/update':
      return { ...state, projects: state.projects.map((p) => (p.id === action.id ? { ...p, ...action.patch, id: p.id } : p)) };
    case 'project/delete':
      if (!state.projects.some((p) => p.id === action.id)) return state;
      // El deal de origen y los eventos se conservan, sin el enlace al proyecto borrado
      return {
        ...state,
        projects: state.projects.filter((p) => p.id !== action.id),
        deals: state.deals.map((d) => (d.projectId === action.id ? { ...d, projectId: undefined } : d)),
        events: state.events.map((e) => (e.projectId === action.id ? { ...e, projectId: undefined } : e)),
      };
    case 'milestone/status': {
      const number = nextInvoiceNumber(state.projects);
      return {
        ...state,
        projects: state.projects.map((p) =>
          p.id !== action.projectId
            ? p
            : {
                ...p,
                milestones: p.milestones.map((m) =>
                  m.id !== action.milestoneId
                    ? m
                    : {
                        ...m,
                        status: action.status,
                        invoiceNumber: m.invoiceNumber ?? (action.status === 'sent' || action.status === 'paid' ? number : undefined),
                        paidAt: action.status === 'paid' ? action.at : m.paidAt,
                      },
                ),
              },
        ),
      };
    }
    case 'event/add':
      return { ...state, events: [...state.events, action.event] };
    case 'event/update': {
      const current = state.events.find((e) => e.id === action.id);
      if (!current) return state;
      const next: CalendarEvent = { ...current, ...action.patch, id: current.id };
      if (!next.title.trim()) return state;
      return { ...state, events: state.events.map((e) => (e.id === action.id ? next : e)) };
    }
    case 'event/delete':
      if (!state.events.some((e) => e.id === action.id)) return state;
      return { ...state, events: state.events.filter((e) => e.id !== action.id) };
    case 'settings/update': {
      const settings = { ...state.settings, ...action.patch };
      // Cambio inválido (p. ej. plan de pagos que no suma 100): se ignora y el estado no cambia
      if (validateSettings(settings).length) return state;
      return { ...state, settings };
    }
    case 'customer/add':
      // Cliente inválido o id repetido: se ignora y el estado no cambia
      if (state.customers.some((c) => c.id === action.customer.id) || validateCustomer(action.customer, state.customers).length) return state;
      return { ...state, customers: [action.customer, ...state.customers] };
    case 'customer/update': {
      const current = state.customers.find((c) => c.id === action.id);
      if (!current) return state;
      const next: Customer = { ...current, ...action.patch, id: current.id };
      if (validateCustomer(next, state.customers, current.id).length) return state;
      const customers = state.customers.map((c) => (c.id === action.id ? next : c));
      // Si cambia el nombre de la empresa, se propaga a todo lo que la enlaza por nombre
      if (next.company === current.company) return { ...state, customers };
      const oldName = current.company;
      const newName = next.company;
      return {
        ...state,
        customers,
        deals: state.deals.map((d) => (d.company === oldName ? { ...d, company: newName } : d)),
        projects: state.projects.map((p) => (p.company === oldName ? { ...p, company: newName } : p)),
        events: state.events.map((e) => (e.company === oldName ? { ...e, company: newName } : e)),
        lost: state.lost.map((l) => (l.company === oldName ? { ...l, company: newName } : l)),
      };
    }
    case 'customer/delete': {
      const customer = state.customers.find((c) => c.id === action.id);
      if (!customer) return state;
      const customers = state.customers.filter((c) => c.id !== action.id);
      if (!action.cascade) return { ...state, customers };
      // Elimina también los deals y proyectos del cliente; los eventos quedan sin el enlace, como en deal/delete y project/delete
      const deadDealIds = new Set(state.deals.filter((d) => d.company === customer.company).map((d) => d.id));
      const deadProjectIds = new Set(state.projects.filter((p) => p.company === customer.company).map((p) => p.id));
      return {
        ...state,
        customers,
        deals: state.deals.filter((d) => !deadDealIds.has(d.id)),
        projects: state.projects.filter((p) => !deadProjectIds.has(p.id)),
        events: state.events.map((e) => {
          const dealId = e.dealId && deadDealIds.has(e.dealId) ? undefined : e.dealId;
          const projectId = e.projectId && deadProjectIds.has(e.projectId) ? undefined : e.projectId;
          return dealId === e.dealId && projectId === e.projectId ? e : { ...e, dealId, projectId };
        }),
      };
    }
    case 'reset':
      // Restablece los datos de la demo; los ajustes de la agencia se conservan
      return { ...seedState(), settings: state.settings };
    case 'clear':
      // Empezar desde cero: borra deals, clientes, proyectos, eventos e historial; los ajustes se conservan
      return emptyState(state.settings);
    case 'backup/exported':
      return { ...state, settings: { ...state.settings, lastBackupAt: action.at } };
    case 'backup/restore':
      // Respaldo ya validado con parseBackup: reemplaza todo el estado
      return action.state;
    default:
      return state;
  }
}

function useStoreValue() {
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    try {
      return loadState();
    } catch {
      return seedState(); // storage bloqueado
    }
  });
  // Se fija durante el render para que los montos de este render ya salgan en la moneda elegida
  setCurrentCurrency(state.settings.currency);
  const { paymentPlan } = state.settings;

  // Persistencia: los cambios sobreviven a una recarga
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage lleno o bloqueado: la demo sigue funcionando en memoria */
    }
  }, [state]);

  const moveDeal = useCallback(
    (id: string, stage: StageId) => dispatch({ type: 'deal/move', id, stage, at: new Date().toISOString(), activityId: uid() }),
    [],
  );
  const reorderDeal = useCallback(
    (id: string, stage: StageId, beforeId: string | null) =>
      dispatch({ type: 'deal/reorder', id, stage, beforeId, at: new Date().toISOString(), activityId: uid() }),
    [],
  );
  const addDeal = useCallback((deal: Deal) => dispatch({ type: 'deal/add', deal }), []);
  const updateDeal = useCallback((id: string, patch: Partial<Deal>) => dispatch({ type: 'deal/update', id, patch }), []);
  const deleteDeal = useCallback((id: string) => dispatch({ type: 'deal/delete', id }), []);
  const logActivity = useCallback(
    (id: string, activity: Omit<Activity, 'id' | 'at'>) =>
      dispatch({ type: 'deal/log', id, activity: { ...activity, id: uid(), at: new Date().toISOString() } }),
    [],
  );

  /** Crea el proyecto (con sus hitos de pago) a partir de un deal ganado. Devuelve el id del proyecto. */
  const handoffDeal = useCallback((deal: Deal) => {
    if (deal.projectId) return deal.projectId;
    const project = projectFromDeal(deal, paymentPlan);
    dispatch({
      type: 'deal/handoff',
      dealId: deal.id,
      project,
      activity: { id: uid(), type: 'note', text: `Proyecto creado en Projects: ${project.name}`, at: new Date().toISOString() },
    });
    return project.id;
  }, [paymentPlan]);

  const updateProject = useCallback((id: string, patch: Partial<Project>) => dispatch({ type: 'project/update', id, patch }), []);

  /** Crea un proyecto manual (sin deal) con el plan de pagos de Ajustes. Devuelve el proyecto creado. */
  const addProject = useCallback(
    (input: ProjectInput) => {
      const project = createProject(input, paymentPlan, `prj-${uid()}`);
      dispatch({ type: 'project/add', project });
      return project;
    },
    [paymentPlan],
  );
  const deleteProject = useCallback((id: string) => dispatch({ type: 'project/delete', id }), []);

  const advancePhase = useCallback(
    (project: Project) => {
      const i = PHASES.findIndex((p) => p.id === project.phase);
      const next = PHASES[i + 1];
      if (!next) return;
      updateProject(project.id, { phase: next.id, progress: Math.max(project.progress, (i + 1) * 20), isNew: false });
    },
    [updateProject],
  );

  const setMilestoneStatus = useCallback(
    (projectId: string, milestoneId: string, status: MilestoneStatus) =>
      dispatch({ type: 'milestone/status', projectId, milestoneId, status, at: new Date().toISOString() }),
    [],
  );

  const addEvent = useCallback((event: CalendarEvent) => dispatch({ type: 'event/add', event }), []);
  const updateEvent = useCallback((id: string, patch: Partial<CalendarEvent>) => dispatch({ type: 'event/update', id, patch }), []);
  const deleteEvent = useCallback((id: string) => dispatch({ type: 'event/delete', id }), []);

  /** Guarda ajustes; devuelve los errores (si hay, no se guarda nada) */
  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      const errors = validateSettings({ ...state.settings, ...patch });
      if (!errors.length) dispatch({ type: 'settings/update', patch });
      return errors;
    },
    [state.settings],
  );

  /** Saca el deal del pipeline y lo registra como perdido con su motivo */
  const loseDeal = useCallback((deal: Deal, reason: string) => {
    dispatch({
      type: 'deal/lose',
      id: deal.id,
      closed: {
        id: `lost-${deal.id}`,
        company: deal.company,
        title: deal.project,
        value: deal.value,
        source: deal.source,
        segment: deal.segments[0] ?? 'smb',
        service: deal.services[0]!,
        outcome: 'lost',
        lossReason: reason,
        reached: STAGES.findIndex((s) => s.id === deal.stage),
        closedAt: new Date().toISOString(),
        cycleDays: Math.max(1, daysSince(deal.createdAt)),
        owner: deal.owner,
      },
    });
  }, []);

  const resetDemo = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* nada que limpiar */
    }
    dispatch({ type: 'reset' });
  }, []);

  /** Borra todos los datos (deals, clientes, proyectos, eventos, historial) y conserva los ajustes */
  const clearAll = useCallback(() => dispatch({ type: 'clear' }), []);

  /** Crea un cliente; devuelve los errores (si hay, no se guarda nada) */
  const addCustomer = useCallback(
    (data: CustomerMeta) => {
      const errors = validateCustomer(data, state.customers);
      if (!errors.length) dispatch({ type: 'customer/add', customer: { ...data, id: `cus-${uid()}` } });
      return errors;
    },
    [state.customers],
  );

  /** Edita un cliente; devuelve los errores (si hay, no se guarda nada) */
  const updateCustomer = useCallback(
    (id: string, patch: Partial<CustomerMeta>) => {
      const current = state.customers.find((c) => c.id === id);
      if (!current) return [];
      const errors = validateCustomer({ ...current, ...patch }, state.customers, id);
      if (!errors.length) dispatch({ type: 'customer/update', id, patch });
      return errors;
    },
    [state.customers],
  );

  /** Borra un cliente; `cascade` también borra sus deals y proyectos (los eventos quedan sin el enlace) */
  const deleteCustomer = useCallback((id: string, cascade?: boolean) => dispatch({ type: 'customer/delete', id, cascade }), []);

  /**
   * Arma el respaldo del estado actual (con la fecha de este respaldo ya registrada),
   * guarda esa fecha en los ajustes y devuelve el nombre y el contenido del archivo.
   */
  const exportBackup = useCallback(() => {
    const now = new Date();
    const at = now.toISOString();
    const json = serializeBackup({ ...state, settings: { ...state.settings, lastBackupAt: at } });
    dispatch({ type: 'backup/exported', at });
    return { fileName: backupFileName(now), json };
  }, [state]);

  /** Reemplaza todo el estado por un respaldo ya validado */
  const restoreBackup = useCallback((next: State) => dispatch({ type: 'backup/restore', state: next }), []);

  return useMemo(
    () => ({
      ...state,
      /** Historial completo: datos de ejemplo + deals perdidos en esta demo */
      history: historyOf(state),
      moveDeal, reorderDeal, addDeal, updateDeal, deleteDeal, logActivity, handoffDeal, addProject, updateProject, deleteProject, advancePhase, setMilestoneStatus,
      addEvent, updateEvent, deleteEvent, loseDeal, resetDemo, clearAll, updateSettings,
      addCustomer, updateCustomer, deleteCustomer, exportBackup, restoreBackup,
    }),
    [state, moveDeal, reorderDeal, addDeal, updateDeal, deleteDeal, logActivity, handoffDeal, addProject, updateProject, deleteProject, advancePhase, setMilestoneStatus, addEvent, updateEvent, deleteEvent, loseDeal, resetDemo, clearAll, updateSettings, addCustomer, updateCustomer, deleteCustomer, exportBackup, restoreBackup],
  );
}

type Store = ReturnType<typeof useStoreValue>;

const StoreContext = createContext<Store | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore debe usarse dentro de <AppStoreProvider>');
  return ctx;
}
