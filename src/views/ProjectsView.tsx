import { ArrowRight, CalendarDays, Check, Clock3, Pencil, Plus, Send, Trash2, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Avatar, Button, IconButton, ServiceTag } from '../components/ui/primitives';
import { Drawer, DrawerSection, Kpi, Page, PageHeader, Progress, Segmented, StatusPill } from '../components/ui/page';
import { HEALTH_META, PHASES } from '../data/projects';
import { cn, currentCurrency, daysFromNow, daysUntil, formatCurrency, formatShortDate } from '../lib/format';
import { rescaleMilestones, useStore } from '../store/AppStore';
import type { ProjectInput } from '../store/AppStore';
import { INVOICE_META, invoiceStatus } from '../store/selectors';
import type { Health, Project, ProjectPhase } from '../types';
import type { ViewProps } from './types';
import { currentLocale, useT } from '../lib/i18n';

type Filter = 'all' | Health;

/** Formulario: null = cerrado, 'new' = crear, o el proyecto a editar */
type FormTarget = null | 'new' | Project;

export function ProjectsView({ focus, navigate, notify }: ViewProps) {
  const { projects, addProject, updateProject, deleteProject } = useStore();
  const t = useT();
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormTarget>(null);
  const [toDelete, setToDelete] = useState<Project | null>(null);
  const closeForm = useCallback(() => setForm(null), []);
  const cancelDelete = useCallback(() => setToDelete(null), []);
  const editing = form && form !== 'new' ? form : null;

  const save = (input: ProjectInput) => {
    if (editing) {
      updateProject(editing.id, {
        ...input,
        milestones: input.value !== editing.value ? rescaleMilestones(editing.milestones, input.value) : editing.milestones,
      });
      notify(t('Proyecto actualizado · {name}', { name: input.name }));
    } else {
      const project = addProject(input);
      setSelectedId(project.id);
      notify(t('Proyecto creado · {name}', { name: input.name }));
    }
    setForm(null);
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    deleteProject(toDelete.id);
    if (selectedId === toDelete.id) setSelectedId(null);
    notify(t('Proyecto eliminado · {name}', { name: t(toDelete.name) }));
    setToDelete(null);
  };

  useEffect(() => {
    if (focus?.projectId) setSelectedId(focus.projectId);
  }, [focus]);

  const counts = useMemo(() => {
    const c = { all: projects.length, 'on-track': 0, 'at-risk': 0, delayed: 0 } as Record<Filter, number>;
    for (const p of projects) c[p.health]++;
    return c;
  }, [projects]);

  const visible = useMemo(
    () =>
      projects
        .filter((p) => filter === 'all' || p.health === filter)
        .sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) || a.dueAt.localeCompare(b.dueAt)),
    [projects, filter],
  );

  const kpis = useMemo(() => {
    const used = projects.reduce((s, p) => s + p.hoursUsed, 0);
    const budget = projects.reduce((s, p) => s + p.hoursBudget, 0);
    const toBill = projects.flatMap((p) => p.milestones).filter((m) => m.status === 'pending' || m.status === 'draft');
    const dueSoon = projects.filter((p) => daysUntil(p.dueAt) <= 14 && p.progress < 100);
    return {
      active: projects.length,
      risky: counts['at-risk'] + counts.delayed,
      hoursPct: used / Math.max(1, budget),
      used,
      toBill: toBill.reduce((s, m) => s + m.amount, 0),
      dueSoon: dueSoon.length,
    };
  }, [projects, counts]);

  const selected = projects.find((p) => p.id === selectedId) ?? null;

  return (
    <Page>
      <PageHeader
        eyebrow="Projects · Delivery"
        title={t('Proyectos en curso')}
        actions={
          <>
            <Segmented<Filter>
              label={t('Filtrar por salud')}
              value={filter}
              onChange={setFilter}
              options={[
                { id: 'all', label: t('Todos'), count: counts.all },
                { id: 'on-track', label: t('En tiempo'), count: counts['on-track'] },
                { id: 'at-risk', label: t('En riesgo'), count: counts['at-risk'] },
                { id: 'delayed', label: t('Atrasados'), count: counts.delayed },
              ]}
            />
            <Button variant="primary" onClick={() => setForm('new')}>
              <Plus className="size-3.5" /> {t('Nuevo proyecto')}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={t('Proyectos activos')} value={String(kpis.active)} note={t('{n} entregas en 14 días', { n: kpis.dueSoon })} />
        <Kpi label={t('En riesgo o atrasados')} value={String(kpis.risky)} note={kpis.risky ? t('revisar alcance y horas') : t('todo en tiempo')} tone={kpis.risky ? 'warn' : 'good'} />
        <Kpi label={t('Horas consumidas')} value={`${Math.round(kpis.hoursPct * 100)}%`} note={t('{n} h del presupuesto', { n: kpis.used.toLocaleString(currentLocale()) })} />
        <Kpi label={t('Por facturar')} value={formatCurrency(kpis.toBill, true)} note={t('hitos programados y borradores')} />
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line py-16 text-center text-[13px] text-fg-subtle">
          {projects.length === 0 ? t('Aún no hay proyectos. Crea uno a mano o pasa un deal ganado a Projects.') : t('No hay proyectos con este estado.')}
          {projects.length === 0 && (
            <Button variant="outline" onClick={() => setForm('new')}>
              <Plus className="size-3.5" /> {t('Nuevo proyecto')}
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((p) => (
            <ProjectCard key={p.id} project={p} onOpen={() => setSelectedId(p.id)} />
          ))}
        </div>
      )}

      {/* Oculto mientras hay un formulario o confirmación encima: así Esc cierra solo lo de arriba */}
      <ProjectDrawer
        project={form || toDelete ? null : selected}
        onClose={() => setSelectedId(null)}
        navigate={navigate}
        notify={notify}
        onEdit={setForm}
        onDelete={setToDelete}
      />

      {form && <ProjectFormModal key={editing?.id ?? 'new'} initial={editing} onSave={save} onClose={closeForm} />}

      <ConfirmDialog
        open={toDelete !== null}
        title={t('¿Eliminar el proyecto {name}?', { name: toDelete ? t(toDelete.name) : '' })}
        description={t('Se borrarán el proyecto y sus hitos de pago y facturas. El deal de origen y los eventos se conservan. Esta acción no se puede deshacer.')}
        confirmLabel={t('Eliminar proyecto')}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </Page>
  );
}

/* ───────────────────────── Tarjeta ───────────────────────── */

function PhaseSteps({ phase, size = 'sm' }: { phase: Project['phase']; size?: 'sm' | 'md' }) {
  const t = useT();
  const idx = PHASES.findIndex((p) => p.id === phase);
  return (
    <div className="grid grid-cols-5 gap-1">
      {PHASES.map((p, i) => (
        <div key={p.id} className="min-w-0">
          <div className={cn('rounded-full', size === 'sm' ? 'h-1' : 'h-1.5', i < idx ? 'bg-fg/55' : i === idx ? 'bg-fg' : 'bg-ink/[0.07]')} />
          <p className={cn('mt-1.5 truncate text-[10.5px]', i === idx ? 'font-medium text-fg' : 'text-fg-subtle')}>{t(p.name)}</p>
        </div>
      ))}
    </div>
  );
}

function ProjectCard({ project: p, onOpen }: { project: Project; onOpen: () => void }) {
  const t = useT();
  const health = HEALTH_META[p.health];
  const due = daysUntil(p.dueAt);
  const hoursPct = p.hoursUsed / Math.max(1, p.hoursBudget);
  const nextMilestone = p.milestones.find((m) => m.status !== 'paid');
  const team = [p.lead, ...p.team];

  return (
    <button
      onClick={onOpen}
      className="group flex flex-col rounded-2xl border border-line bg-surface/70 p-4 text-left transition-all hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
    >
      <div className="flex items-start gap-3">
        <Avatar name={p.company} size="md" square />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[14px] font-semibold tracking-tight text-fg">{t(p.name)}</h3>
            {p.isNew && <StatusPill label={t('Nuevo')} cls="border-stage-discovery/40 text-stage-discovery" />}
          </div>
          <p className="truncate text-xs text-fg-subtle">
            {p.company} · {formatCurrency(p.value)}
          </p>
        </div>
        <StatusPill label={t(health.label)} dot={health.dot} cls="border-line" />
      </div>

      <div className="mt-4">
        <PhaseSteps phase={p.phase} />
      </div>

      <div className="mt-4 flex items-center gap-3">
        <Progress value={p.progress} className="flex-1" />
        <span className="tabular w-9 text-right text-xs font-medium text-fg">{p.progress}%</span>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-[11.5px]">
        <div>
          <dt className="flex items-center gap-1 text-fg-subtle"><CalendarDays className="size-3" /> {t('Entrega')}</dt>
          <dd className={cn('tabular mt-0.5 font-medium', due < 0 ? 'text-danger' : due <= 10 ? 'text-stage-negotiation' : 'text-fg-muted')}>
            {formatShortDate(p.dueAt)} <span className="font-normal text-fg-subtle">· {due < 0 ? `+${-due}d` : `${due}d`}</span>
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-fg-subtle"><Clock3 className="size-3" /> {t('Horas')}</dt>
          <dd className={cn('tabular mt-0.5 font-medium', hoursPct > p.progress / 100 + 0.15 ? 'text-stage-negotiation' : 'text-fg-muted')}>
            {Math.round(hoursPct * 100)}% <span className="font-normal text-fg-subtle">{t('usadas')}</span>
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-fg-subtle"><ArrowRight className="size-3" /> Sprint</dt>
          <dd className="tabular mt-0.5 font-medium text-fg-muted">{p.sprint ? `#${p.sprint}` : t('Por iniciar')}</dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <div className="flex -space-x-1">
          {team.slice(0, 4).map((n) => (
            <span key={n} className="rounded-full ring-2 ring-surface" title={n}>
              <Avatar name={n} size="sm" />
            </span>
          ))}
          {team.length > 4 && <span className="flex size-6 items-center justify-center rounded-full bg-surface-3 text-[9px] text-fg-muted ring-2 ring-surface">+{team.length - 4}</span>}
        </div>
        {nextMilestone && (
          <span className="flex min-w-0 items-center gap-2 text-[11.5px] text-fg-subtle">
            <span className="truncate">{t(nextMilestone.label)}</span>
            <span className="tabular font-medium text-fg-muted">{formatCurrency(nextMilestone.amount, true)}</span>
          </span>
        )}
      </div>
    </button>
  );
}

/* ───────────────────────── Drawer ───────────────────────── */

function ProjectDrawer({
  project: p,
  onClose,
  navigate,
  notify,
  onEdit,
  onDelete,
}: {
  project: Project | null;
  onClose: () => void;
  navigate: ViewProps['navigate'];
  notify: ViewProps['notify'];
  onEdit: (p: Project) => void;
  onDelete: (p: Project) => void;
}) {
  const { updateProject, advancePhase, setMilestoneStatus, settings } = useStore();
  const t = useT();
  if (!p) return null;

  // Personas elegibles: el equipo de Ajustes + quienes ya están asignados aunque no figuren ahí
  const teamNames = settings.team.map((m) => m.name);
  const leadOptions = teamNames.includes(p.lead) ? teamNames : [p.lead, ...teamNames];
  const memberOptions = [...new Set([...teamNames, ...p.team])].filter((n) => n !== p.lead);
  const toggleMember = (name: string) =>
    updateProject(p.id, { team: p.team.includes(name) ? p.team.filter((n) => n !== name) : [...p.team, name] });

  const phaseIdx = PHASES.findIndex((x) => x.id === p.phase);
  const nextPhase = PHASES[phaseIdx + 1];
  const billed = p.milestones.filter((m) => m.status === 'sent' || m.status === 'paid').reduce((s, m) => s + m.amount, 0);
  const paid = p.milestones.filter((m) => m.status === 'paid').reduce((s, m) => s + m.amount, 0);
  const hoursPct = Math.round((p.hoursUsed / Math.max(1, p.hoursBudget)) * 100);

  return (
    <Drawer
      open
      onClose={onClose}
      label={t('Proyecto {name}', { name: t(p.name) })}
      header={
        <div className="flex items-start gap-3">
          <Avatar name={p.company} size="lg" square />
          <div className="min-w-0 pt-0.5">
            <h2 className="truncate text-base font-semibold tracking-tight text-fg">{t(p.name)}</h2>
            <p className="truncate text-[13px] text-fg-subtle">
              {p.company} · {t('lidera {name}', { name: p.lead })}
            </p>
          </div>
        </div>
      }
      footer={
        <div className="flex gap-2">
          {p.dealId && (
            <Button variant="ghost" onClick={() => navigate('Pipeline', { dealId: p.dealId })}>
              {t('Ver deal de origen')}
            </Button>
          )}
          <Button variant="ghost" onClick={() => navigate('Customers', { company: p.company })}>
            {t('Ver cliente')}
          </Button>
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={() => onDelete(p)} className="hover:text-danger">
              <Trash2 className="size-3.5" /> {t('Eliminar')}
            </Button>
            <Button variant="outline" onClick={() => onEdit(p)}>
              <Pencil className="size-3.5" /> {t('Editar')}
            </Button>
          </span>
        </div>
      }
    >
      <DrawerSection title={t('Resumen')}>
        <dl className="grid grid-cols-3 gap-3">
          {[
            [t('Valor'), formatCurrency(p.value)],
            [t('Facturado'), formatCurrency(billed)],
            [t('Cobrado'), formatCurrency(paid)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] text-fg-subtle">{k}</dt>
              <dd className="tabular mt-0.5 text-[15px] font-semibold text-fg">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-fg-subtle">
          {t('Inicio {start} · entrega {due} ({n} días)', { start: formatShortDate(p.startAt), due: formatShortDate(p.dueAt), n: daysUntil(p.dueAt) })}
        </p>
      </DrawerSection>

      <DrawerSection title={t('Fase y avance')}>
        <PhaseSteps phase={p.phase} size="md" />
        <div className="mt-4 flex items-center gap-3">
          <input
            id={`progress-${p.id}`}
            aria-label={t('Avance del proyecto')}
            type="range"
            min={0}
            max={100}
            step={5}
            value={p.progress}
            onChange={(e) => updateProject(p.id, { progress: Number(e.target.value) })}
            className="h-1.5 flex-1 cursor-pointer accent-fg"
          />
          <span className="tabular w-10 text-right text-[13px] font-medium text-fg">{p.progress}%</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(Object.keys(HEALTH_META) as Health[]).map((h) => (
            <button
              key={h}
              onClick={() => updateProject(p.id, { health: h })}
              aria-pressed={p.health === h}
              className={cn(
                'flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
                p.health === h ? 'border-ink/20 bg-ink/[0.08] text-fg' : 'border-line text-fg-subtle hover:text-fg-muted',
              )}
            >
              <span className={cn('size-1.5 rounded-full', HEALTH_META[h].dot)} />
              {t(HEALTH_META[h].label)}
            </button>
          ))}
          {nextPhase && (
            <Button
              variant="primary"
              size="sm"
              className="ml-auto"
              onClick={() => {
                advancePhase(p);
                notify(`${t(p.name)} → ${t(nextPhase.name)}`);
              }}
            >
              {t('Avanzar a {stage}', { stage: t(nextPhase.name) })} <ArrowRight className="size-3" />
            </Button>
          )}
        </div>
      </DrawerSection>

      <DrawerSection title={t('Hitos de pago')}>
        <ul className="space-y-2">
          {p.milestones.map((m) => {
            const st = invoiceStatus(m);
            return (
              <li key={m.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
                <span className="tabular w-9 text-xs font-medium text-fg-subtle">{m.pct}%</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-fg">{t(m.label)}</span>
                  <span className="block text-[11px] text-fg-subtle">
                    {m.invoiceNumber ? `${m.invoiceNumber} · ` : ''}{t('vence {date}', { date: formatShortDate(m.dueAt) })}
                  </span>
                </span>
                <span className="tabular text-[13px] font-medium text-fg">{formatCurrency(m.amount)}</span>
                {st === 'pending' || st === 'draft' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setMilestoneStatus(p.id, m.id, 'sent');
                      notify(`${t('Factura enviada')} · ${p.company}`);
                    }}
                  >
                    <Send className="size-3" /> {t('Facturar')}
                  </Button>
                ) : st === 'paid' ? (
                  <StatusPill label={t('Pagada')} cls={INVOICE_META.paid.cls} />
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setMilestoneStatus(p.id, m.id, 'paid');
                      notify(`${t('Pago registrado')} · ${formatCurrency(m.amount)}`);
                    }}
                    className={st === 'overdue' ? 'border-danger/40 text-danger' : undefined}
                  >
                    <Check className="size-3" /> {st === 'overdue' ? t('Vencida · cobrar') : t('Marcar pagada')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </DrawerSection>

      <DrawerSection title={t('Horas')}>
        <div className="flex items-baseline justify-between text-[13px]">
          <span className="text-fg-muted">
            <span className="tabular font-medium text-fg">{p.hoursUsed.toLocaleString(currentLocale())}</span> / {p.hoursBudget.toLocaleString(currentLocale())} h
          </span>
          <span className={cn('tabular text-xs', hoursPct > p.progress + 15 ? 'text-stage-negotiation' : 'text-fg-subtle')}>
            {t('{a}% usado · {b}% avance', { a: hoursPct, b: p.progress })}
          </span>
        </div>
        <Progress value={hoursPct} className="mt-2" barClass={hoursPct > p.progress + 15 ? 'bg-stage-negotiation' : 'bg-fg/70'} />
      </DrawerSection>

      <DrawerSection title={t('Equipo y stack')}>
        <label className="flex items-center gap-2.5 text-[13px] text-fg-muted">
          <Avatar name={p.lead} size="sm" />
          <span className="text-[11px] text-fg-subtle">Project lead</span>
          <select
            id={`lead-${p.id}`}
            value={p.lead}
            onChange={(e) => updateProject(p.id, { lead: e.target.value, team: p.team.filter((n) => n !== e.target.value) })}
            className="h-8 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 text-[13px] text-fg outline-none focus:border-ink/25"
          >
            {leadOptions.map((n) => (
              <option key={n} value={n} className="bg-surface-2">
                {n}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label={t('Equipo')} className="mt-3 flex flex-wrap gap-1.5">
          {memberOptions.map((n) => {
            const on = p.team.includes(n);
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                onClick={() => toggleMember(n)}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-xs transition-colors',
                  on ? 'border-ink/20 bg-ink/[0.08] text-fg' : 'border-line text-fg-subtle hover:text-fg-muted',
                )}
              >
                <Avatar name={n} size="xs" />
                {n}
              </button>
            );
          })}
        </div>
        {p.team.length === 0 && (
          <p className="mt-2 flex items-center gap-2 text-xs text-fg-subtle">
            <Users className="size-3.5" /> {t('Equipo por asignar en el kickoff')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-1">
          {p.services.map((s) => (
            <ServiceTag key={s.label} service={s} />
          ))}
        </div>
      </DrawerSection>
    </Drawer>
  );
}

/* ───────────────────────── Formulario (crear / editar) ───────────────────────── */

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-subtle focus:border-ink/20 focus:bg-surface-3';

const pad = (n: number) => String(n).padStart(2, '0');
/** ISO → valor de <input type="date"> en hora local */
const toDateInput = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** Fecha del formulario → ISO; si no cambió, se conserva la original (sin correr la hora) */
const fromDateInput = (value: string, original?: string) =>
  original && toDateInput(original) === value ? original : new Date(`${value}T12:00:00`).toISOString();

type ProjectFormError = 'name' | 'company' | 'value' | 'dates';

function ProjectFormModal({ initial, onSave, onClose }: { initial: Project | null; onSave: (input: ProjectInput) => void; onClose: () => void }) {
  const { settings, customers } = useStore();
  const t = useT();
  const me = settings.profile.name;
  const [f, setF] = useState(() => ({
    name: initial?.name ?? '',
    company: initial?.company ?? '',
    value: initial ? String(initial.value) : '',
    phase: initial?.phase ?? ('discovery' as ProjectPhase),
    health: initial?.health ?? ('on-track' as Health),
    lead: initial?.lead ?? (settings.team.some((m) => m.name === me) ? me : (settings.team[0]?.name ?? me)),
    team: initial?.team ?? [],
    start: toDateInput(initial?.startAt ?? new Date().toISOString()),
    due: toDateInput(initial?.dueAt ?? daysFromNow(90)),
  }));
  const [errors, setErrors] = useState<ProjectFormError[]>([]);
  const title = initial ? t('Editar proyecto') : t('Nuevo proyecto');

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    requestAnimationFrame(() => document.getElementById('prj-name')?.focus());
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Personas elegibles: el equipo de Ajustes + quienes ya están asignados aunque no figuren ahí
  const teamNames = settings.team.map((m) => m.name);
  const leadOptions = teamNames.includes(f.lead) ? teamNames : [f.lead, ...teamNames];
  const memberOptions = [...new Set([...teamNames, ...f.team])].filter((n) => n !== f.lead);

  const set = (k: 'name' | 'company' | 'value' | 'start' | 'due') => (ev: { target: { value: string } }) => setF((x) => ({ ...x, [k]: ev.target.value }));

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const found: ProjectFormError[] = [];
    if (!f.name.trim()) found.push('name');
    if (!f.company.trim()) found.push('company');
    if (!(Number(f.value) > 0)) found.push('value');
    if (!f.start || !f.due || f.due < f.start) found.push('dates');
    setErrors(found);
    if (found.length) return;
    onSave({
      name: f.name.trim(),
      company: f.company.trim(),
      value: Number(f.value),
      phase: f.phase,
      health: f.health,
      lead: f.lead,
      team: f.team.filter((n) => n !== f.lead),
      startAt: fromDateInput(f.start, initial?.startAt),
      dueAt: fromDateInput(f.due, initial?.dueAt),
    });
  };

  const errorText: Record<ProjectFormError, string> = {
    name: t('El proyecto necesita un nombre.'),
    company: t('Elige o escribe el cliente.'),
    value: t('El valor debe ser mayor que 0.'),
    dates: t('La entrega no puede ser antes del inicio.'),
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4 pt-[8vh]">
      <div className="animate-fade-in fixed inset-0 bg-scrim/55 backdrop-blur-[2px]" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={submit}
        noValidate
        className="animate-pop relative w-full max-w-[600px] rounded-2xl border border-line-strong bg-surface shadow-2xl shadow-shade/60"
      >
        <div className="flex items-start justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
            {!initial && <p className="text-xs text-fg-subtle">{t('Proyecto sin deal asociado; los hitos salen del plan de pagos de Ajustes.')}</p>}
          </div>
          <IconButton type="button" label={t('Cerrar')} onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>

        <div className="space-y-4 px-5 py-4">
          {errors.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-xl border border-danger/40 px-4 py-3 text-[13px] text-danger">
              {errors.map((er) => (
                <li key={er}>{errorText[er]}</li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="prj-name" label={t('Nombre del proyecto')} full error={errors.includes('name')}>
              <input id="prj-name" value={f.name} onChange={set('name')} placeholder={t('Ej. MVP para Startup, Migración a la nube…')} className={inputCls} />
            </FormField>
            <FormField id="prj-company" label={t('Cliente')} error={errors.includes('company')}>
              <input id="prj-company" list="prj-companies" value={f.company} onChange={set('company')} className={inputCls} />
              <datalist id="prj-companies">
                {customers.map((c) => (
                  <option key={c.id} value={c.company} />
                ))}
              </datalist>
            </FormField>
            <FormField id="prj-value" label={t('Valor ({c})', { c: currentCurrency() })} error={errors.includes('value')}>
              <input id="prj-value" type="number" min={0} step={500} value={f.value} onChange={set('value')} className={cn(inputCls, 'tabular')} />
            </FormField>
            <FormField id="prj-phase" label={t('Fase')}>
              <select id="prj-phase" value={f.phase} onChange={(ev) => setF((x) => ({ ...x, phase: ev.target.value as ProjectPhase }))} className={inputCls}>
                {PHASES.map((ph) => (
                  <option key={ph.id} value={ph.id} className="bg-surface-2">
                    {t(ph.name)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="prj-health" label={t('Estado de salud')}>
              <select id="prj-health" value={f.health} onChange={(ev) => setF((x) => ({ ...x, health: ev.target.value as Health }))} className={inputCls}>
                {(Object.keys(HEALTH_META) as Health[]).map((h) => (
                  <option key={h} value={h} className="bg-surface-2">
                    {t(HEALTH_META[h].label)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="prj-start" label={t('Inicio')} error={errors.includes('dates')}>
              <input id="prj-start" type="date" value={f.start} onChange={set('start')} className={inputCls} />
            </FormField>
            <FormField id="prj-due" label={t('Entrega')} error={errors.includes('dates')}>
              <input id="prj-due" type="date" value={f.due} onChange={set('due')} className={inputCls} />
            </FormField>
            <FormField id="prj-lead" label="Project lead" full>
              <select id="prj-lead" value={f.lead} onChange={(ev) => setF((x) => ({ ...x, lead: ev.target.value }))} className={inputCls}>
                {leadOptions.map((n) => (
                  <option key={n} value={n} className="bg-surface-2">
                    {n}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div role="group" aria-label={t('Equipo')} className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-fg-muted">{t('Equipo')}</span>
            <div className="flex flex-wrap gap-1.5">
              {memberOptions.map((n) => {
                const on = f.team.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setF((x) => ({ ...x, team: on ? x.team.filter((m) => m !== n) : [...x.team, n] }))}
                    className={cn(
                      'flex h-7 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-xs transition-colors',
                      on ? 'border-ink/20 bg-ink/[0.08] text-fg' : 'border-line text-fg-subtle hover:text-fg-muted',
                    )}
                  >
                    <Avatar name={n} size="xs" />
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button type="submit" variant="primary">
            {initial ? t('Guardar cambios') : t('Crear proyecto')}
          </Button>
        </div>
      </form>
    </div>
  );
}

function FormField({ id, label, full, error, children }: { id: string; label: string; full?: boolean; error?: boolean; children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', full && 'sm:col-span-2', error && '[&_input]:border-danger/50')}>
      <label htmlFor={id} className="text-xs font-medium text-fg-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
