import { ArrowRight, Calendar, Check, CircleX, FileText, Mail, Pencil, Phone, Rocket, Tag, Trash2, UserRound, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { LOSS_REASONS } from '../../data/history';
import { SEGMENTS, SERVICES, STAGES, STAGE_BY_ID, TOUCH_LABEL } from '../../data/stages';
import { cn, currentCurrency, formatCurrency, formatDate, formatRelative } from '../../lib/format';
import { proposalNumber, quoteTotals } from '../../lib/quote';
import { useStore } from '../../store/AppStore';
import type { Deal, Priority, Segment, Service, StageId, TouchType } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Avatar, Button, IconButton, ServiceTag } from '../ui/primitives';
import { TOUCH_ICON } from './DealCard';
import { useT } from '../../lib/i18n';

interface DealDrawerProps {
  deal: Deal | null;
  onClose: () => void;
  onMove: (id: string, stage: StageId) => void;
  onUpdate: (id: string, patch: Partial<Deal>) => void;
  onLog: (id: string, type: TouchType, text: string) => void;
  onHandoff: (deal: Deal) => void;
  onLose: (deal: Deal, reason: string) => void;
  onQuote: (deal: Deal) => void;
  onPreview: (deal: Deal) => void;
}

export function DealDrawer({ deal, onClose, onMove, onUpdate, onLog, onHandoff, onLose, onQuote, onPreview }: DealDrawerProps) {
  const t = useT();
  const { settings, customers, deleteDeal } = useStore();
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cancelDelete = useCallback(() => setConfirmDelete(false), []);
  const [logType, setLogType] = useState<TouchType>('call');
  const [logText, setLogText] = useState('');
  // Flujo de pérdida: null = cerrado, '' = abierto sin motivo elegido
  const [lossReason, setLossReason] = useState<string | null>(null);

  useEffect(() => {
    setNotes(deal?.notes ?? '');
    setLogText('');
    setLossReason(null);
    setEditing(false);
    setConfirmDelete(false);
  }, [deal?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!deal) return;
    // Esc cierra el drawer solo si no hay otro modal encima (cotizador, propuesta)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && document.querySelectorAll('[aria-modal="true"]').length <= 1 && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deal, onClose]);

  if (!deal) return null;

  const stageIndex = STAGES.findIndex((s) => s.id === deal.stage);
  const next = STAGES[stageIndex + 1];
  const won = deal.stage === 'kickoff';

  const submitLog = () => {
    if (!logText.trim()) return;
    onLog(deal.id, logType, logText.trim());
    setLogText('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="animate-fade-in absolute inset-0 bg-scrim/50 backdrop-blur-[2px]" onClick={onClose} />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t('Detalle de {name}', { name: deal.company })}
        className="animate-slide-in relative flex h-full w-full max-w-[460px] flex-col border-l border-line-strong bg-surface shadow-2xl shadow-shade/60"
      >
        {/* Cabecera */}
        <div className="flex items-start gap-3 border-b border-line px-5 pb-5 pt-4">
          <Avatar name={deal.company} size="lg" square />
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="truncate text-base font-semibold tracking-tight text-fg">{deal.company}</h2>
            <p className="truncate text-[13px] text-fg-subtle">{t(deal.project)}</p>
          </div>
          {!editing && (
            <IconButton label={t('Editar deal')} onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
            </IconButton>
          )}
          <IconButton label={t('Eliminar deal')} onClick={() => setConfirmDelete(true)} className="hover:text-danger">
            <Trash2 className="size-4" />
          </IconButton>
          <IconButton label={t('Cerrar')} onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>

        {editing ? (
          <DealEditForm
            deal={deal}
            owners={settings.team.map((m) => m.name)}
            companies={customers.map((c) => c.company)}
            onCancel={() => setEditing(false)}
            onSave={(patch) => {
              onUpdate(deal.id, patch);
              setEditing(false);
            }}
          />
        ) : (
        <div className="scroll-thin flex-1 overflow-y-auto">
          {/* Valor + etapa */}
          <section className="space-y-4 px-5 py-5">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-fg-subtle">{t('Valor estimado')}</p>
                <p className="tabular mt-1 text-2xl font-semibold tracking-tight text-fg">{formatCurrency(deal.value)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-medium uppercase tracking-wider text-fg-subtle">{t('Ponderado')}</p>
                <p className="tabular mt-1 text-sm font-medium text-fg-muted">
                  {formatCurrency((deal.value * deal.probability) / 100)} · {deal.probability}%
                </p>
              </div>
            </div>

            {/* Selector de etapa (alternativa accesible al drag & drop) */}
            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">{t('Etapa')}</p>
              <div className="grid grid-cols-5 gap-1">
                {STAGES.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() => onMove(deal.id, s.id)}
                    title={t(s.name)}
                    aria-pressed={s.id === deal.stage}
                    className="group flex flex-col gap-1.5"
                  >
                    <span
                      className={cn(
                        'h-1.5 rounded-full transition-colors',
                        i <= stageIndex ? s.accent : 'bg-ink/[0.07] group-hover:bg-ink/15',
                      )}
                    />
                    <span
                      className={cn(
                        'truncate text-left text-[10.5px] leading-tight',
                        s.id === deal.stage ? 'font-medium text-fg' : 'text-fg-subtle group-hover:text-fg-muted',
                      )}
                    >
                      {t(s.name).split(' ')[0]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              {won ? (
                <Button variant="primary" className="flex-1" onClick={() => onHandoff(deal)}>
                  <Rocket className="size-3.5" /> {deal.projectId ? t('Ver proyecto en Projects') : t('Pasar a Projects')}
                </Button>
              ) : (
                <>
                  {next && (
                    <Button variant="primary" className="flex-1 whitespace-nowrap" onClick={() => onMove(deal.id, next.id)} title={t('Avanzar a {stage}', { stage: t(next.name) })}>
                      {t('Avanzar a {stage}', { stage: t(next.name).split(' ')[0]! })} <ArrowRight className="size-3.5" />
                    </Button>
                  )}
                  {deal.stage !== 'negotiation' && (
                    <Button variant="outline" onClick={() => onMove(deal.id, 'kickoff')}>
                      <Check className="size-3.5" /> {t('Ganado')}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => setLossReason((r) => (r === null ? '' : null))}
                    aria-expanded={lossReason !== null}
                    className={lossReason !== null ? 'border-danger/40 text-danger' : undefined}
                  >
                    <CircleX className="size-3.5" /> {t('Perdido')}
                  </Button>
                </>
              )}
            </div>

            {lossReason !== null && !won && (
              <div className="animate-pop rounded-xl border border-danger/30 bg-danger/[0.04] p-3">
                <p className="text-[13px] font-medium text-fg">{t('¿Por qué se perdió?')}</p>
                <p className="mt-0.5 text-[11.5px] text-fg-subtle">{t('El deal sale del pipeline y su motivo aparece en Growth.')}</p>
                <div role="radiogroup" aria-label={t('Motivo de pérdida')} className="mt-3 flex flex-wrap gap-1.5">
                  {LOSS_REASONS.map((r) => (
                    <button
                      key={r}
                      role="radio"
                      aria-checked={lossReason === r}
                      onClick={() => setLossReason(r)}
                      className={cn(
                        'h-7 rounded-full border px-2.5 text-xs transition-colors',
                        lossReason === r ? 'border-danger/50 bg-danger/10 text-fg' : 'border-line text-fg-muted hover:border-line-strong hover:text-fg',
                      )}
                    >
                      {t(r)}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setLossReason(null)}>
                    {t('Cancelar')}
                  </Button>
                  <Button size="sm" variant="primary" disabled={!lossReason} onClick={() => lossReason && onLose(deal, lossReason)}>
                    {t('Marcar como perdido')}
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* Contacto */}
          <Section title={t('Cotización')}>
            {deal.quote ? (
              (() => {
                const q = quoteTotals(deal.quote);
                return (
                  <div className="rounded-xl border border-line bg-surface-2 p-3">
                    <div className="flex items-start gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface">
                        <FileText className="size-3.5 text-fg-muted" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="tabular text-[13px] font-medium text-fg">{proposalNumber(deal.id, deal.quote.version)}</p>
                        <p className="text-[11.5px] text-fg-subtle">
                          {t('{h} h · {w} semanas · actualizada {when}', { h: q.hours.toLocaleString(), w: q.weeks, when: formatRelative(deal.quote.updatedAt).toLowerCase() })}
                        </p>
                      </div>
                      <span className="tabular text-[13px] font-semibold text-fg">{formatCurrency(q.net)}</span>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => onPreview(deal)}>
                        {t('Ver propuesta')}
                      </Button>
                      <Button size="sm" variant="ghost" className="flex-1" onClick={() => onQuote(deal)}>
                        {t('Editar cotización')}
                      </Button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-line px-3 py-3">
                <p className="text-[12.5px] text-fg-subtle">{t('Arma la propuesta por partidas y el valor del deal se actualiza solo.')}</p>
                <Button size="sm" variant="outline" className="shrink-0" onClick={() => onQuote(deal)}>
                  <FileText className="size-3" /> {t('Cotizar')}
                </Button>
              </div>
            )}
          </Section>

          <Section title={t('Contacto principal')}>
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
              <Avatar name={deal.contact.name} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-fg">{deal.contact.name}</p>
                <p className="truncate text-xs text-fg-subtle">{t(deal.contact.role)}</p>
              </div>
              <a href={`mailto:${deal.contact.email}`} title={deal.contact.email} className="rounded-md p-1.5 text-fg-subtle hover:bg-ink/[0.06] hover:text-fg">
                <Mail className="size-4" />
              </a>
              <a href={`tel:${deal.contact.phone.replace(/\s/g, '')}`} title={deal.contact.phone} className="rounded-md p-1.5 text-fg-subtle hover:bg-ink/[0.06] hover:text-fg">
                <Phone className="size-4" />
              </a>
            </div>
          </Section>

          {/* Detalles */}
          <Section title={t('Detalles')}>
            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-[13px]">
              <dt className="flex items-center gap-2 text-fg-subtle">
                <UserRound className="size-3.5" />
                <label htmlFor={`owner-${deal.id}`}>{t('Responsable')}</label>
              </dt>
              <dd>
                <select
                  id={`owner-${deal.id}`}
                  value={deal.owner}
                  onChange={(e) => onUpdate(deal.id, { owner: e.target.value })}
                  className="h-7 w-full rounded-md border border-line bg-surface-2 px-2 text-[13px] text-fg-muted outline-none focus:border-ink/25"
                >
                  {/* El responsable actual sigue visible aunque ya no esté en el equipo */}
                  {!settings.team.some((m) => m.name === deal.owner) && (
                    <option value={deal.owner} className="bg-surface-2">
                      {deal.owner}
                    </option>
                  )}
                  {settings.team.map((m) => (
                    <option key={m.id} value={m.name} className="bg-surface-2">
                      {m.name}
                    </option>
                  ))}
                </select>
              </dd>
              <Meta icon={Tag} label={t('Fuente')} value={t(deal.source)} />
              <Meta icon={Calendar} label={t('Creado')} value={formatDate(deal.createdAt)} />
              {deal.nextStep && <Meta icon={ArrowRight} label={t('Próximo paso')} value={t(deal.nextStep)} />}
            </dl>
            <div className="mt-4 flex flex-wrap gap-1">
              {deal.services.map((s) => (
                <ServiceTag key={s.label} service={s} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {deal.segments.map((id) => (
                <span key={id} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-fg-subtle">
                  {t(SEGMENTS.find((s) => s.id === id)?.label ?? '')}
                </span>
              ))}
            </div>
          </Section>

          {/* Registrar actividad */}
          <Section title={t('Actividad')}>
            <div className="rounded-xl border border-line bg-surface-2 focus-within:border-line-strong">
              <textarea
                value={logText}
                onChange={(e) => setLogText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && submitLog()}
                rows={2}
                placeholder={t('Registrar llamada, email o reunión…')}
                className="block w-full resize-none bg-transparent px-3 pt-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle"
              />
              <div className="flex items-center justify-between px-2 pb-2">
                <div className="flex gap-0.5">
                  {(['call', 'email', 'meeting', 'note'] as TouchType[]).map((kind) => {
                    const Icon = TOUCH_ICON[kind];
                    return (
                      <button
                        key={kind}
                        onClick={() => setLogType(kind)}
                        title={t(TOUCH_LABEL[kind])}
                        aria-pressed={logType === kind}
                        className={cn(
                          'rounded-md p-1.5 transition-colors',
                          logType === kind ? 'bg-ink/[0.08] text-fg' : 'text-fg-subtle hover:text-fg-muted',
                        )}
                      >
                        <Icon className="size-3.5" />
                      </button>
                    );
                  })}
                </div>
                <Button size="sm" variant="outline" onClick={submitLog} disabled={!logText.trim()}>
                  {t('Registrar')}
                </Button>
              </div>
            </div>

            <ol className="relative mt-4 space-y-4 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-line">
              {deal.activities.map((a) => {
                const Icon = TOUCH_ICON[a.type];
                return (
                  <li key={a.id} className="relative flex gap-3">
                    <span className="z-10 flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-fg-subtle">
                      <Icon className="size-3" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="text-[13px] leading-snug text-fg-muted">{t(a.text)}</p>
                      <p className="mt-0.5 text-[11px] text-fg-subtle">
                        {t(TOUCH_LABEL[a.type])} · {formatRelative(a.at)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Section>

          {/* Notas */}
          <Section title={t('Notas internas')} last>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes !== deal.notes && onUpdate(deal.id, { notes })}
              rows={4}
              placeholder={t('Stakeholders, riesgos, objeciones, decisiones de stack…')}
              className="block w-full resize-none rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-line-strong"
            />
            <p className="mt-1.5 text-[11px] text-fg-subtle">{t('Se guarda al salir del campo.')}</p>
          </Section>
        </div>
        )}

        {/* Footer: stage label */}
        <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-[11px] text-fg-subtle">
          <span className={cn('size-1.5 rounded-full', STAGE_BY_ID[deal.stage].accent)} />
          {t(STAGE_BY_ID[deal.stage].name)}
          <span className="ml-auto">ID {deal.id}</span>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDelete}
        title={t('¿Eliminar el deal de {name}?', { name: deal.company })}
        description={t('Sale del pipeline sin registrarse como perdido. Sus eventos y proyectos se conservan. Esta acción no se puede deshacer.')}
        confirmLabel={t('Eliminar deal')}
        onConfirm={() => {
          setConfirmDelete(false);
          deleteDeal(deal.id);
          onClose();
        }}
        onCancel={cancelDelete}
      />
    </div>
  );
}

/* ── Edición completa del deal ──────────────────────────────────────────────────── */

const SERVICE_LIST = Object.values(SERVICES) as Service[];

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-subtle focus:border-ink/20 focus:bg-surface-3';

interface EditState {
  company: string;
  project: string;
  value: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  source: string;
  nextStep: string;
  owner: string;
  priority: Priority;
  services: Service[];
  segments: Segment[];
}

function DealEditForm({
  deal,
  owners,
  companies,
  onSave,
  onCancel,
}: {
  deal: Deal;
  owners: string[];
  companies: string[];
  onSave: (patch: Partial<Deal>) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [f, setF] = useState<EditState>(() => ({
    company: deal.company,
    project: deal.project,
    value: String(deal.value),
    contactName: deal.contact.name,
    contactRole: deal.contact.role,
    contactEmail: deal.contact.email,
    contactPhone: deal.contact.phone,
    source: deal.source,
    nextStep: deal.nextStep ?? '',
    owner: deal.owner,
    priority: deal.priority,
    // Misma referencia que el catálogo para que los botones se marquen
    services: deal.services.map((s) => SERVICE_LIST.find((x) => x.label === s.label) ?? s),
    segments: deal.segments,
  }));
  const [submitted, setSubmitted] = useState(false);
  const set = (k: keyof EditState) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  // El responsable actual sigue elegible aunque ya no esté en el equipo
  const ownerOptions = owners.includes(deal.owner) ? owners : [deal.owner, ...owners];
  const serviceOptions = [...SERVICE_LIST, ...f.services.filter((s) => !SERVICE_LIST.includes(s))];

  const errors = [
    !f.company.trim() && t('La empresa es obligatoria.'),
    !f.contactName.trim() && t('El contacto necesita un nombre.'),
    !(Number(f.value) > 0) && t('El valor debe ser mayor que 0.'),
    !f.services.length && t('Elige al menos un servicio.'),
    !f.segments.length && t('Elige al menos un segmento.'),
  ].filter((e): e is string => Boolean(e));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.length) return;
    onSave({
      company: f.company.trim(),
      project: f.project.trim() || 'Proyecto por definir',
      value: Number(f.value),
      contact: { name: f.contactName.trim(), role: f.contactRole.trim(), email: f.contactEmail.trim(), phone: f.contactPhone.trim() },
      source: f.source.trim() || 'Manual',
      nextStep: f.nextStep.trim() || undefined,
      owner: f.owner,
      priority: f.priority,
      services: f.services,
      segments: f.segments,
    });
  };

  return (
    <form onSubmit={submit} noValidate aria-label={t('Editar deal')} className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-thin flex-1 space-y-4 overflow-y-auto px-5 py-5">
        {submitted && errors.length > 0 && (
          <ul role="alert" className="space-y-1 rounded-xl border border-danger/40 px-4 py-3 text-[13px] text-danger">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-3">
          <EditField id="deal-edit-company" label={t('Empresa *')} full>
            <input id="deal-edit-company" list="deal-edit-companies" value={f.company} onChange={set('company')} className={inputCls} />
            <datalist id="deal-edit-companies">
              {companies.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </EditField>
          <EditField id="deal-edit-project" label={t('Proyecto')} full>
            <input id="deal-edit-project" value={f.project} onChange={set('project')} className={inputCls} />
          </EditField>
          <EditField id="deal-edit-value" label={t('Valor estimado ({c}) *', { c: currentCurrency() })}>
            <input id="deal-edit-value" type="number" min={0} step={500} value={f.value} onChange={set('value')} className={cn(inputCls, 'tabular')} />
          </EditField>
          <EditField id="deal-edit-owner" label={t('Responsable')}>
            <select id="deal-edit-owner" value={f.owner} onChange={set('owner')} className={inputCls}>
              {ownerOptions.map((n) => (
                <option key={n} value={n} className="bg-surface-2">
                  {n}
                </option>
              ))}
            </select>
          </EditField>
          <EditField id="deal-edit-contact-name" label={t('Contacto *')}>
            <input id="deal-edit-contact-name" value={f.contactName} onChange={set('contactName')} className={inputCls} />
          </EditField>
          <EditField id="deal-edit-contact-role" label={t('Cargo')}>
            <input id="deal-edit-contact-role" value={f.contactRole} onChange={set('contactRole')} className={inputCls} />
          </EditField>
          <EditField id="deal-edit-contact-email" label="Email">
            <input id="deal-edit-contact-email" type="email" value={f.contactEmail} onChange={set('contactEmail')} className={inputCls} />
          </EditField>
          <EditField id="deal-edit-contact-phone" label={t('Teléfono')}>
            <input id="deal-edit-contact-phone" type="tel" value={f.contactPhone} onChange={set('contactPhone')} className={inputCls} />
          </EditField>
          <EditField id="deal-edit-source" label={t('Fuente')}>
            <input id="deal-edit-source" value={f.source} onChange={set('source')} className={inputCls} />
          </EditField>
          <EditField id="deal-edit-next" label={t('Próximo paso')}>
            <input id="deal-edit-next" value={f.nextStep} onChange={set('nextStep')} className={inputCls} />
          </EditField>
        </div>

        <div role="group" aria-label={t('Prioridad')} className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-fg-muted">{t('Prioridad')}</span>
          <div className="flex gap-1.5">
            {(['alta', 'media', 'baja'] as Priority[]).map((p) => (
              <Chip key={p} on={f.priority === p} onClick={() => setF((x) => ({ ...x, priority: p }))}>
                {t(p[0]!.toUpperCase() + p.slice(1))}
              </Chip>
            ))}
          </div>
        </div>
        <div role="group" aria-label={t('Servicios')} className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-fg-muted">{t('Servicios')}</span>
          <div className="flex flex-wrap gap-1.5">
            {serviceOptions.map((s) => {
              const on = f.services.includes(s);
              return (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setF((x) => ({ ...x, services: toggle(x.services, s) }))}
                  aria-pressed={on}
                  className={cn('rounded-md transition-opacity', on ? 'opacity-100 ring-1 ring-ink/30' : 'opacity-60 hover:opacity-100')}
                >
                  <ServiceTag service={s} />
                </button>
              );
            })}
          </div>
        </div>
        <div role="group" aria-label={t('Segmento')} className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-fg-muted">{t('Segmento')}</span>
          <div className="flex flex-wrap gap-1.5">
            {SEGMENTS.map((s) => (
              <Chip key={s.id} on={f.segments.includes(s.id)} onClick={() => setF((x) => ({ ...x, segments: toggle(x.segments, s.id) }))}>
                {t(s.label)}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('Cancelar')}
        </Button>
        <Button type="submit" variant="primary">
          {t('Guardar cambios')}
        </Button>
      </div>
    </form>
  );
}

function EditField({ id, label, full, children }: { id: string; label: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', full && 'col-span-2')}>
      <label htmlFor={id} className="text-xs font-medium text-fg-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'h-7 rounded-full border px-2.5 text-xs transition-colors',
        on ? 'border-ink/20 bg-fg text-canvas' : 'border-line text-fg-muted hover:border-line-strong hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

function Section({ title, children, last }: { title: string; children: ReactNode; last?: boolean }) {
  return (
    <section className={cn('border-t border-line px-5 py-5', last && 'pb-6')}>
      <h3 className="mb-3 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">{title}</h3>
      {children}
    </section>
  );
}

function Meta({ icon: Icon, label, value }: { icon: typeof Tag; label: string; value: string }) {
  return (
    <>
      <dt className="flex items-center gap-2 text-fg-subtle">
        <Icon className="size-3.5" /> {label}
      </dt>
      <dd className="text-fg-muted">{value}</dd>
    </>
  );
}
