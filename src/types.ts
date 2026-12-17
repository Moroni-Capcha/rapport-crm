export type StageId = 'leads' | 'discovery' | 'proposal' | 'negotiation' | 'kickoff';

export type Segment = 'enterprise' | 'smb' | 'ios' | 'ecommerce' | 'web';

export type ServiceKind = 'mobile' | 'web' | 'cloud' | 'design' | 'commerce' | 'ai' | 'backend';

export type TouchType = 'email' | 'call' | 'meeting' | 'note' | 'proposal';

export type Priority = 'alta' | 'media' | 'baja';

export interface Stage {
  id: StageId;
  name: string;
  hint: string;
  /** Clase Tailwind del color de acento (bg-*) */
  accent: string;
  /** Probabilidad de cierre por defecto al entrar en la etapa */
  probability: number;
}

export interface Service {
  label: string;
  kind: ServiceKind;
}

export interface Activity {
  id: string;
  type: TouchType;
  text: string;
  at: string; // ISO
}

export interface Contact {
  name: string;
  role: string;
  email: string;
  phone: string;
}

export interface Deal {
  id: string;
  company: string;
  project: string;
  contact: Contact;
  value: number;
  probability: number;
  services: Service[];
  segments: Segment[];
  stage: StageId;
  priority: Priority;
  owner: string;
  source: string;
  nextStep?: string;
  notes: string;
  activities: Activity[]; // más reciente primero
  createdAt: string;
  /** Se llena al pasar el deal a Projects */
  projectId?: string;
  /** Cotización armada con el cotizador */
  quote?: Quote;
}

/* ───────────────────────── Cotizador ───────────────────────── */

export type QuoteRole = 'pm' | 'design' | 'frontend' | 'backend' | 'mobile' | 'qa' | 'devops';

export interface QuoteItem {
  id: string;
  role: QuoteRole;
  description: string;
  hours: number;
  /** USD por hora */
  rate: number;
}

export interface Quote {
  items: QuoteItem[];
  discountPct: number;
  /** IGV 18 % (Perú) sobre el neto */
  includeTax: boolean;
  validDays: number;
  notes: string;
  version: number;
  updatedAt: string;
}

export type SortKey = 'recent' | 'value' | 'probability' | 'manual';

/* ───────────────────────── Ajustes ───────────────────────── */

export type Currency = 'PEN' | 'USD';

export interface TeamMember {
  id: string;
  name: string;
  role: string;
}

export interface CompanyInfo {
  name: string;
  ruc: string;
  address: string;
  email: string;
  phone: string;
  web: string;
  /** Logo como data URL (vacío = sin logo) */
  logo: string;
}

export interface Settings {
  profile: { name: string; role: string };
  company: CompanyInfo;
  currency: Currency;
  /** Tarifario por rol (por hora, en la moneda elegida) */
  rateCard: Record<QuoteRole, number>;
  /** Porcentajes de los hitos de pago; deben sumar 100 */
  paymentPlan: number[];
  /** IGV incluido por defecto en cotizaciones nuevas */
  defaultIncludeTax: boolean;
  /** Personas que pueden ser responsables de deals y proyectos */
  team: TeamMember[];
  /** Fecha (ISO) del último respaldo exportado; null si nunca se exportó */
  lastBackupAt: string | null;
}

export interface BoardSettings {
  showProbability: boolean;
  compact: boolean;
}

/* ───────────────────────── Projects / Finance ───────────────────────── */

export type ProjectPhase = 'discovery' | 'design' | 'development' | 'qa' | 'launch';

export type Health = 'on-track' | 'at-risk' | 'delayed';

/** Estado guardado del hito. "Vencida" se deriva (enviada + fecha pasada). */
export type MilestoneStatus = 'pending' | 'draft' | 'sent' | 'paid';

export type InvoiceStatus = MilestoneStatus | 'overdue';

export interface Milestone {
  id: string;
  label: string;
  pct: number;
  amount: number;
  dueAt: string;
  status: MilestoneStatus;
  invoiceNumber?: string;
  paidAt?: string;
}

export interface Project {
  id: string;
  dealId?: string;
  company: string;
  name: string;
  services: Service[];
  value: number;
  phase: ProjectPhase;
  progress: number;
  health: Health;
  startAt: string;
  dueAt: string;
  lead: string;
  team: string[];
  hoursUsed: number;
  hoursBudget: number;
  sprint: number;
  milestones: Milestone[];
  isNew?: boolean;
}

/* ───────────────────────── Schedule ───────────────────────── */

export type EventType = 'discovery' | 'demo' | 'proposal' | 'kickoff' | 'followup' | 'internal';

export interface CalendarEvent {
  id: string;
  title: string;
  type: EventType;
  company?: string;
  dealId?: string;
  projectId?: string;
  start: string; // ISO
  minutes: number;
  attendees: string[];
  location: string;
}

/* ───────────────────────── Customers / Growth ───────────────────────── */

export interface CustomerMeta {
  company: string;
  industry: string;
  city: string;
  website: string;
  since: number;
  segment: Segment;
  contact?: Contact;
}

/** Cliente editable guardado en el store (los deals y proyectos lo enlazan por `company`) */
export interface Customer extends CustomerMeta {
  id: string;
}

export interface ClosedDeal {
  id: string;
  company: string;
  title: string;
  value: number;
  source: string;
  segment: Segment;
  service: Service;
  outcome: 'won' | 'lost';
  lossReason?: string;
  /** Índice de la última etapa alcanzada (0 = Leads … 4 = Kickoff) */
  reached: number;
  closedAt: string;
  cycleDays: number;
  owner: string;
}
