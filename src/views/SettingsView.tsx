import { AlertTriangle, Download, Eraser, ImagePlus, Plus, RotateCcw, Save, Trash2, Undo2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Avatar, Button, IconButton, Switch } from '../components/ui/primitives';
import { Page, PageHeader, Panel } from '../components/ui/page';
import { paymentLabels } from '../data/projects';
import { cn, CURRENCY_SYMBOL, formatDate, uid } from '../lib/format';
import { useLang, useT } from '../lib/i18n';
import { paymentPlanSum, ROLE_LABEL, ROLES, TAX_RATE } from '../lib/quote';
import type { Theme } from '../lib/theme';
import { BACKUP_STALE_DAYS, isBackupStale, parseBackup, useStore, validateSettings } from '../store/AppStore';
import type { BackupError, SettingsError, State } from '../store/AppStore';
import type { BoardSettings, CompanyInfo, Currency, Settings } from '../types';
import type { ViewProps } from './types';

/** Tope del logo: se guarda como data URL en localStorage, que tiene poco espacio */
export const MAX_LOGO_BYTES = 512 * 1024;
const MAX_MILESTONES = 6;

interface SettingsViewProps extends ViewProps {
  board: BoardSettings;
  onBoard: (s: BoardSettings) => void;
  theme: Theme;
  onToggleTheme: () => void;
}

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-subtle focus:border-ink/20 focus:bg-surface-3';

export function SettingsView({ notify, board, onBoard, theme, onToggleTheme }: SettingsViewProps) {
  const t = useT();
  const { lang, toggle: toggleLang } = useLang();
  const { settings, updateSettings, clearAll, resetDemo, exportBackup, restoreBackup } = useStore();
  // Borrador local: nada se guarda hasta pulsar "Guardar cambios" (y solo si es válido)
  const [draft, setDraft] = useState<Settings>(settings);
  const [logoError, setLogoError] = useState<string | null>(null);
  /** Acción de datos pendiente de confirmar */
  const [dataAction, setDataAction] = useState<'clear' | 'sample' | null>(null);
  const cancelDataAction = useCallback(() => setDataAction(null), []);

  const runDataAction = () => {
    if (dataAction === 'clear') {
      clearAll();
      notify(t('Datos borrados. Empiezas desde cero.'));
    } else if (dataAction === 'sample') {
      resetDemo();
      notify(t('Datos de ejemplo restablecidos'));
    }
    setDataAction(null);
  };

  /** Error del último archivo de respaldo elegido (el estado no se toca) */
  const [backupError, setBackupError] = useState<string | null>(null);
  /** Respaldo ya validado, pendiente de confirmar antes de reemplazar los datos */
  const [pendingRestore, setPendingRestore] = useState<State | null>(null);
  const cancelRestore = useCallback(() => setPendingRestore(null), []);

  // Si los ajustes cambian (guardar, importar), el borrador los sigue; si solo cambia la fecha
  // del último respaldo y hay cambios sin guardar, se conservan esos cambios
  const prevSettings = useRef(settings);
  useEffect(() => {
    const prev = prevSettings.current;
    prevSettings.current = settings;
    setDraft((d) =>
      JSON.stringify({ ...prev, lastBackupAt: null }) === JSON.stringify({ ...settings, lastBackupAt: null })
        ? { ...d, lastBackupAt: settings.lastBackupAt }
        : settings,
    );
  }, [settings]);

  const onExport = () => {
    const { fileName, json } = exportBackup();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(t('Respaldo descargado: {name}', { name: fileName }));
  };

  const backupErrorText = (e: BackupError) =>
    e.kind === 'json'
      ? t('El archivo no es un JSON válido.')
      : t('El respaldo no es válido: «{field}» falta o tiene un tipo incorrecto. Tus datos no se modificaron.', { field: e.field });

  const onImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return setBackupError(t('No se pudo leer el archivo.'));
      const result = parseBackup(reader.result);
      if (!result.ok) return setBackupError(backupErrorText(result.error));
      setBackupError(null);
      setPendingRestore(result.state);
    };
    reader.onerror = () => setBackupError(t('No se pudo leer el archivo.'));
    reader.readAsText(file);
  };

  const confirmRestore = () => {
    if (!pendingRestore) return;
    restoreBackup(pendingRestore);
    setPendingRestore(null);
    notify(t('Respaldo importado'));
  };

  const backupStale = isBackupStale(settings.lastBackupAt);

  const errors = validateSettings(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  const planSum = paymentPlanSum(draft.paymentPlan);
  const labels = paymentLabels(draft.paymentPlan.length);

  const patch = (p: Partial<Settings>) => setDraft((d) => ({ ...d, ...p }));
  const setCompany = (k: keyof CompanyInfo) => (e: ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, company: { ...d.company, [k]: e.target.value } }));

  const save = () => {
    if (updateSettings(draft).length) return;
    notify(t('Ajustes guardados'));
  };

  const onLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setLogoError(t('El logo debe ser una imagen.'));
    if (file.size > MAX_LOGO_BYTES) return setLogoError(t('El logo debe pesar menos de {n} KB.', { n: MAX_LOGO_BYTES / 1024 }));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      setLogoError(null);
      setDraft((d) => ({ ...d, company: { ...d.company, logo: reader.result as string } }));
    };
    reader.onerror = () => setLogoError(t('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  };

  const errorText: Record<SettingsError, string> = {
    profile: t('Escribe tu nombre.'),
    company: t('La empresa necesita un nombre.'),
    rateCard: t('Las tarifas no pueden ser negativas.'),
    paymentPlan:
      planSum === 100 ? t('Cada hito debe tener un porcentaje mayor que 0.') : t('El plan de pagos debe sumar 100 % (ahora suma {n} %).', { n: planSum }),
    team: t('Cada persona del equipo necesita un nombre.'),
  };
  const has = (e: SettingsError) => errors.includes(e);

  return (
    <Page>
      <PageHeader
        eyebrow={t('Ajustes')}
        title={t('Ajustes de la agencia')}
        actions={
          <>
            <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(settings)}>
              <Undo2 className="size-3.5" /> {t('Descartar')}
            </Button>
            <Button variant="primary" disabled={!dirty || errors.length > 0} onClick={save}>
              <Save className="size-3.5" /> {t('Guardar cambios')}
            </Button>
          </>
        }
      >
        <p className="mt-1 text-xs text-fg-subtle">{dirty ? t('Tienes cambios sin guardar.') : t('Todo guardado.')}</p>
      </PageHeader>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-xl border border-danger/40 px-4 py-3 text-[13px] text-danger">
          {errors.map((e) => (
            <li key={e}>{errorText[e]}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {/* Perfil */}
        <Panel title={t('Mi perfil')} subtitle={t('Cómo apareces en la app y como responsable por defecto.')}>
          <div className="flex items-start gap-4">
            <Avatar name={draft.profile.name || '?'} size="lg" />
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <Field id="set-profile-name" label={t('Nombre')} error={has('profile')}>
                <input
                  id="set-profile-name"
                  value={draft.profile.name}
                  onChange={(e) => patch({ profile: { ...draft.profile, name: e.target.value } })}
                  className={inputCls}
                />
              </Field>
              <Field id="set-profile-role" label={t('Cargo')}>
                <input
                  id="set-profile-role"
                  value={draft.profile.role}
                  onChange={(e) => patch({ profile: { ...draft.profile, role: e.target.value } })}
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        </Panel>

        {/* Preferencias (se aplican al instante) */}
        <Panel title={t('Preferencias')} subtitle={t('Se aplican al instante en este navegador.')} bodyClass="px-3 pb-3 pt-2">
          <Switch label={t('Modo claro')} checked={theme === 'light'} onChange={onToggleTheme} />
          <Switch label="English" checked={lang === 'en'} onChange={toggleLang} />
          <Switch label={t('Mostrar probabilidad')} checked={board.showProbability} onChange={(v) => onBoard({ ...board, showProbability: v })} />
          <Switch label={t('Tarjetas compactas')} checked={board.compact} onChange={(v) => onBoard({ ...board, compact: v })} />
        </Panel>

        {/* Empresa */}
        <Panel title={t('Empresa')} subtitle={t('Datos que aparecen en la propuesta impresa.')} className="xl:col-span-2">
          <div className="grid gap-5 lg:grid-cols-[200px_1fr]">
            <div className="flex flex-col items-start gap-2">
              <span className="text-xs font-medium text-fg-muted">{t('Logo')}</span>
              <div className="flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-surface-2">
                {draft.company.logo ? (
                  <img src={draft.company.logo} alt={t('Logo de {name}', { name: draft.company.name })} className="max-h-20 max-w-[90%] object-contain" />
                ) : (
                  <span className="text-xs text-fg-subtle">{t('Sin logo')}</span>
                )}
              </div>
              <div className="flex gap-1.5">
                <label
                  htmlFor="set-logo"
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 px-2.5 text-xs font-medium text-fg hover:bg-surface-3 focus-within:ring-2 focus-within:ring-ink/25"
                >
                  <ImagePlus className="size-3.5" /> {draft.company.logo ? t('Cambiar logo') : t('Subir logo')}
                  <input id="set-logo" type="file" accept="image/*" onChange={onLogo} className="sr-only" />
                </label>
                {draft.company.logo && (
                  <Button size="sm" variant="ghost" onClick={() => patch({ company: { ...draft.company, logo: '' } })}>
                    {t('Quitar')}
                  </Button>
                )}
              </div>
              {logoError ? (
                <p role="alert" className="text-[11.5px] text-danger">
                  {logoError}
                </p>
              ) : (
                <p className="text-[11px] text-fg-subtle">{t('PNG, JPG o SVG · máx. {n} KB', { n: MAX_LOGO_BYTES / 1024 })}</p>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="set-company-name" label={t('Nombre comercial')} error={has('company')}>
                <input id="set-company-name" value={draft.company.name} onChange={setCompany('name')} className={inputCls} />
              </Field>
              <Field id="set-company-ruc" label="RUC">
                <input id="set-company-ruc" value={draft.company.ruc} onChange={setCompany('ruc')} inputMode="numeric" placeholder="20123456789" className={cn(inputCls, 'tabular')} />
              </Field>
              <Field id="set-company-address" label={t('Dirección')} full>
                <input id="set-company-address" value={draft.company.address} onChange={setCompany('address')} placeholder={t('Av. Larco 123, Miraflores, Lima')} className={inputCls} />
              </Field>
              <Field id="set-company-email" label="Email">
                <input id="set-company-email" type="email" value={draft.company.email} onChange={setCompany('email')} placeholder="hola@digihme.pe" className={inputCls} />
              </Field>
              <Field id="set-company-phone" label={t('Teléfono')}>
                <input id="set-company-phone" type="tel" value={draft.company.phone} onChange={setCompany('phone')} placeholder="+51 1 234 5678" className={inputCls} />
              </Field>
              <Field id="set-company-web" label="Web" full>
                <input id="set-company-web" value={draft.company.web} onChange={setCompany('web')} placeholder="digihme.pe" className={inputCls} />
              </Field>
            </div>
          </div>
        </Panel>

        {/* Moneda e impuestos */}
        <Panel title={t('Moneda e impuestos')} subtitle={t('La moneda se usa en todos los montos de la app.')}>
          <div role="radiogroup" aria-label={t('Moneda')} className="grid grid-cols-2 gap-2">
            {(['PEN', 'USD'] as Currency[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={draft.currency === c}
                onClick={() => patch({ currency: c })}
                className={cn(
                  'flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-colors',
                  draft.currency === c ? 'border-ink/25 bg-ink/[0.06]' : 'border-line hover:border-line-strong',
                )}
              >
                <span className="text-[13px] font-medium text-fg">
                  {CURRENCY_SYMBOL[c]} · {c}
                </span>
                <span className="text-xs text-fg-subtle">{c === 'PEN' ? t('Soles peruanos') : t('Dólares estadounidenses')}</span>
              </button>
            ))}
          </div>
          <div className="-mx-2 mt-3">
            <Switch
              label={t('IGV ({p}%) incluido por defecto en cotizaciones nuevas', { p: TAX_RATE * 100 })}
              checked={draft.defaultIncludeTax}
              onChange={(v) => patch({ defaultIncludeTax: v })}
            />
          </div>
        </Panel>

        {/* Plan de pagos */}
        <Panel
          title={t('Plan de pagos')}
          subtitle={t('Hitos de cobro de cada proyecto nuevo y de las cotizaciones.')}
          action={
            <span className={cn('tabular text-xs font-medium', planSum === 100 ? 'text-fg-subtle' : 'text-danger')}>
              {t('Suma: {n} %', { n: planSum })}
            </span>
          }
        >
          <ol className="space-y-2">
            {draft.paymentPlan.map((pct, i) => (
              <li key={i} className="flex items-center gap-2">
                <label htmlFor={`set-plan-${i}`} className="min-w-0 flex-1 truncate text-[13px] text-fg-muted">
                  {i + 1}. {t(labels[i]!)}
                </label>
                <span className="relative w-24">
                  <input
                    id={`set-plan-${i}`}
                    type="number"
                    min={0}
                    max={100}
                    value={pct}
                    onChange={(e) => patch({ paymentPlan: draft.paymentPlan.map((p, j) => (j === i ? Number(e.target.value) : p)) })}
                    className={cn(inputCls, 'tabular pr-7 text-right', has('paymentPlan') && 'border-danger/50')}
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">%</span>
                </span>
                <IconButton
                  label={t('Quitar hito')}
                  disabled={draft.paymentPlan.length === 1}
                  onClick={() => patch({ paymentPlan: draft.paymentPlan.filter((_, j) => j !== i) })}
                  className="disabled:opacity-30"
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ol>
          <Button
            size="sm"
            variant="ghost"
            className="mt-3"
            disabled={draft.paymentPlan.length >= MAX_MILESTONES}
            onClick={() => patch({ paymentPlan: [...draft.paymentPlan, 0] })}
          >
            <Plus className="size-3.5" /> {t('Añadir hito')}
          </Button>
        </Panel>

        {/* Tarifario */}
        <Panel title={t('Tarifario')} subtitle={t('Tarifa por hora de cada rol; el cotizador la usa en las partidas nuevas.')}>
          <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
            {ROLES.map((r) => (
              <div key={r} className="flex items-center gap-2">
                <label htmlFor={`set-rate-${r}`} className="min-w-0 flex-1 truncate text-[13px] text-fg-muted">
                  {t(ROLE_LABEL[r])}
                </label>
                <span className="relative w-28">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">{CURRENCY_SYMBOL[draft.currency]}</span>
                  <input
                    id={`set-rate-${r}`}
                    type="number"
                    min={0}
                    step={5}
                    value={draft.rateCard[r]}
                    onChange={(e) => patch({ rateCard: { ...draft.rateCard, [r]: Number(e.target.value) } })}
                    className={cn(inputCls, 'tabular pl-8 pr-8 text-right', draft.rateCard[r] < 0 && 'border-danger/50')}
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">/h</span>
                </span>
              </div>
            ))}
          </div>
        </Panel>

        {/* Equipo */}
        <Panel title={t('Equipo')} subtitle={t('Personas que puedes elegir como responsables de deals y proyectos.')}>
          <ul className="space-y-2">
            {draft.team.map((m, i) => (
              <li key={m.id} className="flex items-center gap-2">
                <Avatar name={m.name || '?'} size="sm" />
                <input
                  id={`set-team-name-${m.id}`}
                  aria-label={t('Nombre de la persona {n}', { n: i + 1 })}
                  value={m.name}
                  onChange={(e) => patch({ team: draft.team.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)) })}
                  placeholder={t('Nombre y apellido')}
                  className={cn(inputCls, 'h-8 flex-1', !m.name.trim() && 'border-danger/50')}
                />
                <input
                  id={`set-team-role-${m.id}`}
                  aria-label={t('Cargo de la persona {n}', { n: i + 1 })}
                  value={m.role}
                  onChange={(e) => patch({ team: draft.team.map((x) => (x.id === m.id ? { ...x, role: e.target.value } : x)) })}
                  placeholder={t('Cargo')}
                  className={cn(inputCls, 'h-8 flex-1')}
                />
                <IconButton label={t('Quitar a {name}', { name: m.name || t('persona sin nombre') })} onClick={() => patch({ team: draft.team.filter((x) => x.id !== m.id) })}>
                  <Trash2 className="size-3.5" />
                </IconButton>
              </li>
            ))}
            {draft.team.length === 0 && <li className="text-[13px] text-fg-subtle">{t('Aún no hay nadie en el equipo.')}</li>}
          </ul>
          <Button size="sm" variant="ghost" className="mt-3" onClick={() => patch({ team: [...draft.team, { id: `tm-${uid()}`, name: '', role: '' }] })}>
            <Plus className="size-3.5" /> {t('Añadir persona')}
          </Button>
        </Panel>

        {/* Datos */}
        <Panel title={t('Datos')} subtitle={t('Borra los datos de ejemplo para usar Rapport con tus propios clientes. Tus ajustes se conservan.')} className="xl:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-fg-muted">{t('Deals, clientes, proyectos, eventos e historial.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => setDataAction('sample')}>
                <RotateCcw className="size-3.5" /> {t('Restablecer datos de ejemplo')}
              </Button>
              <Button variant="outline" onClick={() => setDataAction('clear')} className="border-danger/40 text-danger hover:bg-danger/10">
                <Eraser className="size-3.5" /> {t('Empezar desde cero')}
              </Button>
            </div>
          </div>
        </Panel>

        {/* Respaldo */}
        <Panel title={t('Respaldo')} subtitle={t('Descarga todos tus datos y ajustes en un archivo JSON, o restaura uno guardado.')} className="xl:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-fg-muted">
              {settings.lastBackupAt
                ? t('Último respaldo: {date}', { date: formatDate(settings.lastBackupAt) })
                : t('Aún no exportaste ningún respaldo.')}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={onExport}>
                <Download className="size-3.5" /> {t('Exportar respaldo')}
              </Button>
              <label
                htmlFor="set-backup-import"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 px-3 text-[13px] font-medium text-fg hover:bg-surface-3 focus-within:ring-2 focus-within:ring-ink/25"
              >
                <Upload className="size-3.5" /> {t('Importar respaldo')}
                <input id="set-backup-import" type="file" accept="application/json,.json" onChange={onImport} className="sr-only" />
              </label>
            </div>
          </div>
          {backupStale && (
            <p
              role="status"
              className="mt-3 flex items-center gap-2 rounded-lg border border-stage-negotiation/40 bg-stage-negotiation/10 px-3 py-2 text-[13px] text-stage-negotiation"
            >
              <AlertTriangle className="size-3.5 shrink-0" /> {t('Hace más de {n} días que no exportás un respaldo', { n: BACKUP_STALE_DAYS })}
            </p>
          )}
          {backupError && (
            <p role="alert" className="mt-3 rounded-lg border border-danger/40 px-3 py-2 text-[13px] text-danger">
              {backupError}
            </p>
          )}
        </Panel>
      </div>

      <ConfirmDialog
        open={pendingRestore !== null}
        title={t('¿Importar este respaldo?')}
        description={`${t('Esto reemplazará todos tus datos actuales')}: ${t('deals, clientes, proyectos, eventos, historial y ajustes. Esta acción no se puede deshacer.')}`}
        confirmLabel={t('Sí, reemplazar')}
        onConfirm={confirmRestore}
        onCancel={cancelRestore}
      />
      <ConfirmDialog
        open={dataAction === 'clear'}
        title={t('¿Empezar desde cero?')}
        description={t('Esto borrará todos tus datos: deals, clientes, proyectos, eventos e historial. Tus ajustes se conservan. Esta acción no se puede deshacer.')}
        confirmLabel={t('Sí, borrar todo')}
        onConfirm={runDataAction}
        onCancel={cancelDataAction}
      />
      <ConfirmDialog
        open={dataAction === 'sample'}
        title={t('¿Restablecer los datos de ejemplo?')}
        description={t('Esto reemplazará tus deals, clientes, proyectos, eventos e historial por los datos de ejemplo. Tus ajustes se conservan.')}
        confirmLabel={t('Restablecer')}
        onConfirm={runDataAction}
        onCancel={cancelDataAction}
      />
    </Page>
  );
}

function Field({ id, label, full, error, children }: { id: string; label: string; full?: boolean; error?: boolean; children: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-1.5', full && 'sm:col-span-2', error && '[&_input]:border-danger/50')}>
      <label htmlFor={id} className="text-xs font-medium text-fg-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
