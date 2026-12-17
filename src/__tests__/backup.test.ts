import { describe, expect, it } from 'vitest';
import { backupFileName, defaultSettings, isBackupStale, normalizeSettings, parseBackup, reducer, seedState, serializeBackup } from '../store/AppStore';
import type { State } from '../store/AppStore';

/** Estado con cambios del usuario en todas sus partes (no solo los datos de ejemplo) */
function editedState(): State {
  const base = seedState();
  const deal = base.deals[0]!;
  return {
    ...base,
    deals: base.deals.slice(0, 3),
    lost: [
      {
        id: 'lost-x',
        company: deal.company,
        title: deal.project,
        value: deal.value,
        source: deal.source,
        segment: deal.segments[0] ?? 'smb',
        service: deal.services[0]!,
        outcome: 'lost',
        lossReason: 'Precio',
        reached: 2,
        closedAt: '2025-01-02T10:00:00.000Z',
        cycleDays: 12,
        owner: deal.owner,
      },
    ],
    sampleHistory: false,
    settings: { ...defaultSettings(), currency: 'USD', paymentPlan: [50, 50], defaultIncludeTax: true, lastBackupAt: '2025-01-15T12:00:00.000Z' },
  };
}

describe('respaldo: exportar e importar', () => {
  it('exportar y luego importar devuelve exactamente los mismos datos', () => {
    const state = editedState();
    const result = parseBackup(serializeBackup(state));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state).toEqual(state);
    // Un segundo ciclo produce el mismo archivo
    expect(serializeBackup(result.state)).toBe(serializeBackup(state));
  });

  it('el archivo incluye deals, clientes, proyectos, eventos, perdidos, historial y ajustes', () => {
    const json = JSON.parse(serializeBackup(seedState())) as Record<string, unknown>;
    expect(Object.keys(json).sort()).toEqual(['customers', 'deals', 'events', 'lost', 'projects', 'sampleHistory', 'settings']);
  });

  it('el nombre del archivo lleva la fecha local', () => {
    expect(backupFileName(new Date(2025, 0, 15, 23, 59))).toBe('rapport-backup-2025-01-15.json');
  });

  it('restaurar reemplaza todo el estado', () => {
    const backup = editedState();
    expect(reducer(seedState(), { type: 'backup/restore', state: backup })).toBe(backup);
  });

  it('registrar un respaldo exportado solo cambia lastBackupAt', () => {
    const state = seedState();
    const next = reducer(state, { type: 'backup/exported', at: '2025-02-01T09:00:00.000Z' });
    expect(next.settings).toEqual({ ...state.settings, lastBackupAt: '2025-02-01T09:00:00.000Z' });
    expect(next.deals).toBe(state.deals);
  });
});

describe('respaldo: validación al importar', () => {
  const valid = () => JSON.parse(serializeBackup(seedState())) as Record<string, unknown>;
  const withSettings = (patch: Record<string, unknown>) => {
    const v = valid();
    return JSON.stringify({ ...v, settings: { ...(v.settings as object), ...patch } });
  };

  it('rechaza un archivo que no es JSON', () => {
    expect(parseBackup('no es json')).toEqual({ ok: false, error: { kind: 'json' } });
  });

  it('rechaza un JSON que no es un objeto', () => {
    expect(parseBackup('[]')).toEqual({ ok: false, error: { kind: 'structure', field: 'root' } });
  });

  it.each(['deals', 'customers', 'projects', 'events', 'lost'])('rechaza %s ausente o que no es una lista', (key) => {
    const v = valid();
    expect(parseBackup(JSON.stringify({ ...v, [key]: undefined }))).toEqual({ ok: false, error: { kind: 'structure', field: key } });
    expect(parseBackup(JSON.stringify({ ...v, [key]: {} }))).toEqual({ ok: false, error: { kind: 'structure', field: key } });
    expect(parseBackup(JSON.stringify({ ...v, [key]: [{ name: 'sin id' }] }))).toEqual({ ok: false, error: { kind: 'structure', field: key } });
  });

  it('rechaza sampleHistory que no es booleano', () => {
    expect(parseBackup(JSON.stringify({ ...valid(), sampleHistory: 'sí' }))).toEqual({ ok: false, error: { kind: 'structure', field: 'sampleHistory' } });
  });

  it('rechaza settings ausente', () => {
    expect(parseBackup(JSON.stringify({ ...valid(), settings: null }))).toEqual({ ok: false, error: { kind: 'structure', field: 'settings' } });
  });

  it.each([
    ['profile', { profile: { name: 1, role: '' } }],
    ['company', { company: { name: 'X' } }],
    ['currency', { currency: 'EUR' }],
    ['rateCard', { rateCard: {} }],
    ['paymentPlan', { paymentPlan: ['30'] }],
    ['defaultIncludeTax', { defaultIncludeTax: 'no' }],
    ['team', { team: [{ id: 'a', name: 'Ana' }] }],
    ['lastBackupAt', { lastBackupAt: 5 }],
  ])('rechaza settings.%s con tipo incorrecto', (field, patch) => {
    expect(parseBackup(withSettings(patch))).toEqual({ ok: false, error: { kind: 'structure', field: `settings.${field}` } });
  });

  it('rechaza ajustes que no cumplen sus reglas (plan de pagos que no suma 100)', () => {
    expect(parseBackup(withSettings({ paymentPlan: [30, 30] }))).toEqual({ ok: false, error: { kind: 'structure', field: 'settings.paymentPlan' } });
  });
});

describe('respaldo: fecha del último respaldo', () => {
  const now = new Date('2025-01-20T12:00:00.000Z');

  it('sin respaldo previo, avisa', () => {
    expect(isBackupStale(null, now)).toBe(true);
  });

  it('con un respaldo de hace 7 días o menos, no avisa', () => {
    expect(isBackupStale('2025-01-13T12:00:00.000Z', now)).toBe(false);
    expect(isBackupStale('2025-01-19T12:00:00.000Z', now)).toBe(false);
  });

  it('con un respaldo de hace más de 7 días, avisa', () => {
    expect(isBackupStale('2025-01-13T11:59:00.000Z', now)).toBe(true);
  });

  it('los ajustes por defecto no tienen respaldo y los guardados lo conservan', () => {
    expect(defaultSettings().lastBackupAt).toBeNull();
    expect(normalizeSettings({ lastBackupAt: '2025-01-15T12:00:00.000Z' }).lastBackupAt).toBe('2025-01-15T12:00:00.000Z');
    expect(normalizeSettings({ lastBackupAt: 3 }).lastBackupAt).toBeNull();
  });
});
