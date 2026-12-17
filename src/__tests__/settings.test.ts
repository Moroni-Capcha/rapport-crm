import { afterEach, describe, expect, it } from 'vitest';
import { paymentLabels, projectFromDeal } from '../data/projects';
import { currentCurrency, formatCurrency, formatRate, setCurrentCurrency } from '../lib/format';
import { setCurrentLang, tr } from '../lib/i18n';
import { emptyQuote, isValidPaymentPlan, itemsFromTemplate, newItem, paymentPlanSum, quoteTotals, RATE_CARD } from '../lib/quote';
import { defaultSettings, LEGACY_STORAGE_KEY, loadState, migrateState, normalizeSettings, reducer, seedState, STORAGE_KEY, validateSettings } from '../store/AppStore';
import type { State } from '../store/AppStore';

const storage = (entries: Record<string, string>) => ({ getItem: (k: string) => entries[k] ?? null });

describe('ajustes: valores por defecto', () => {
  it('parten de los valores que antes estaban fijos', () => {
    const s = defaultSettings();
    expect(s.profile).toEqual({ name: 'Andrea Paz', role: 'Head of Sales' });
    expect(s.company.name).toBe('DigiHME');
    expect(s.company.logo).toBe('');
    expect(s.currency).toBe('PEN');
    expect(s.rateCard).toEqual(RATE_CARD);
    expect(s.paymentPlan).toEqual([30, 40, 30]);
    expect(s.defaultIncludeTax).toBe(false);
    expect(s.team.map((m) => m.name)).toContain('Andrea Paz');
    expect(validateSettings(s)).toEqual([]);
  });

  it('el estado inicial incluye los ajustes', () => {
    expect(seedState().settings).toEqual(defaultSettings());
  });
});

describe('reducer: settings/update', () => {
  it('aplica un cambio válido sin tocar el resto del estado', () => {
    const state = seedState();
    const next = reducer(state, {
      type: 'settings/update',
      patch: { profile: { name: 'Rosa Quispe', role: 'CEO' }, currency: 'USD', paymentPlan: [50, 50], defaultIncludeTax: true },
    });
    expect(next.settings.profile).toEqual({ name: 'Rosa Quispe', role: 'CEO' });
    expect(next.settings.currency).toBe('USD');
    expect(next.settings.paymentPlan).toEqual([50, 50]);
    expect(next.settings.defaultIncludeTax).toBe(true);
    expect(next.settings.company).toBe(state.settings.company);
    expect(next.deals).toBe(state.deals);
    expect(next.projects).toBe(state.projects);
  });

  it('edita el tarifario, la empresa y el equipo', () => {
    const state = seedState();
    const team = [...state.settings.team, { id: 'tm-x', name: 'Nuevo Dev', role: 'Mobile Developer' }];
    const next = reducer(state, {
      type: 'settings/update',
      patch: { rateCard: { ...state.settings.rateCard, frontend: 80 }, company: { ...state.settings.company, ruc: '20123456789', logo: 'data:image/png;base64,AAA' }, team },
    });
    expect(next.settings.rateCard.frontend).toBe(80);
    expect(next.settings.company.ruc).toBe('20123456789');
    expect(next.settings.company.logo).toBe('data:image/png;base64,AAA');
    expect(next.settings.team).toHaveLength(state.settings.team.length + 1);
  });

  it.each([
    ['no suma 100', [30, 40, 20]],
    ['suma más de 100', [60, 50]],
    ['vacío', []],
    ['con un hito en 0', [100, 0]],
    ['con un porcentaje negativo', [120, -20]],
  ])('rechaza un plan de pagos que %s y deja el estado igual', (_, paymentPlan) => {
    const state = seedState();
    const next = reducer(state, { type: 'settings/update', patch: { paymentPlan } });
    expect(next).toBe(state);
    expect(next.settings.paymentPlan).toEqual([30, 40, 30]);
  });

  it('rechaza tarifas negativas, nombres vacíos y miembros del equipo sin nombre', () => {
    const state = seedState();
    expect(reducer(state, { type: 'settings/update', patch: { rateCard: { ...state.settings.rateCard, qa: -5 } } })).toBe(state);
    expect(reducer(state, { type: 'settings/update', patch: { profile: { name: '  ', role: 'CEO' } } })).toBe(state);
    expect(reducer(state, { type: 'settings/update', patch: { company: { ...state.settings.company, name: '' } } })).toBe(state);
    expect(reducer(state, { type: 'settings/update', patch: { team: [{ id: 'a', name: '', role: 'QA' }] } })).toBe(state);
  });

  it('restablecer la demo conserva los ajustes', () => {
    const custom = reducer(seedState(), { type: 'settings/update', patch: { currency: 'USD' } });
    const reset = reducer(custom, { type: 'reset' });
    expect(reset.settings.currency).toBe('USD');
    expect(reset.deals).toEqual(seedState().deals);
  });

  it('validateSettings indica qué regla falla', () => {
    expect(validateSettings({ ...defaultSettings(), paymentPlan: [30, 30] })).toEqual(['paymentPlan']);
  });
});

describe('plan de pagos', () => {
  it('es válido solo si suma exactamente 100 con hitos positivos', () => {
    expect(isValidPaymentPlan([30, 40, 30])).toBe(true);
    expect(isValidPaymentPlan([100])).toBe(true);
    expect(isValidPaymentPlan([25, 25, 25, 25])).toBe(true);
    expect(isValidPaymentPlan([33, 33, 33])).toBe(false);
    expect(isValidPaymentPlan([50, 51])).toBe(false);
    expect(isValidPaymentPlan([])).toBe(false);
    expect(isValidPaymentPlan([Number.NaN, 100])).toBe(false);
    expect(paymentPlanSum([33, 33, 33])).toBe(99);
  });

  it('nombra los hitos según su cantidad', () => {
    expect(paymentLabels(1)).toEqual(['Pago único']);
    expect(paymentLabels(3)).toEqual(['Anticipo', 'Entrega beta', 'Cierre y lanzamiento']);
    expect(paymentLabels(4)).toEqual(['Anticipo', 'Hito 2', 'Hito 3', 'Cierre y lanzamiento']);
  });

  it('el cotizador reparte el neto según el plan elegido', () => {
    const totals = quoteTotals({ items: [newItem('frontend', '', 100)], discountPct: 0, includeTax: false }, [50, 50]);
    expect(totals.payments).toEqual([
      { label: 'Anticipo', pct: 50, amount: 2500 },
      { label: 'Cierre y lanzamiento', pct: 50, amount: 2500 },
    ]);
  });

  it('el proyecto creado desde un deal usa el plan elegido', () => {
    const deal = seedState().deals.find((d) => d.stage === 'kickoff')!;
    const project = projectFromDeal(deal, [25, 25, 25, 25]);
    expect(project.milestones.map((m) => m.pct)).toEqual([25, 25, 25, 25]);
    expect(project.milestones.map((m) => m.label)).toEqual(paymentLabels(4));
    expect(Math.abs(project.milestones.reduce((s, m) => s + m.amount, 0) - deal.value)).toBeLessThan(4);
    const dues = project.milestones.map((m) => m.dueAt);
    expect([...dues].sort()).toEqual(dues);
  });
});

describe('cotizador con ajustes', () => {
  it('las partidas toman la tarifa del tarifario de ajustes', () => {
    const rateCard = { ...RATE_CARD, frontend: 99 };
    expect(newItem('frontend', '', 8, rateCard).rate).toBe(99);
    expect(itemsFromTemplate('web', undefined, rateCard).find((i) => i.role === 'frontend')!.rate).toBe(99);
    expect(newItem('frontend').rate).toBe(RATE_CARD.frontend);
  });

  it('una cotización nueva parte del IGV por defecto', () => {
    expect(emptyQuote(true).includeTax).toBe(true);
    expect(emptyQuote().includeTax).toBe(false);
  });
});

describe('formatCurrency', () => {
  afterEach(() => setCurrentCurrency('PEN'));

  it('por defecto usa soles', () => {
    expect(currentCurrency()).toBe('PEN');
    expect(formatCurrency(1234)).toMatch(/^S\/\s1,234$/);
  });

  it('formatea soles y dólares, completos y compactos', () => {
    expect(formatCurrency(45_000, false, 'PEN')).toMatch(/^S\/\s45,000$/);
    expect(formatCurrency(45_000, true, 'PEN')).toMatch(/^S\/\s45\sK$/);
    expect(formatCurrency(45_000, false, 'USD')).toBe('$45,000');
    expect(formatCurrency(1_250_000, true, 'USD')).toBe('$1.3M');
  });

  it('sigue la moneda activa elegida en ajustes', () => {
    setCurrentCurrency('USD');
    expect(formatCurrency(1234)).toBe('$1,234');
    expect(formatRate(50)).toBe('$50/h');
    setCurrentCurrency('PEN');
    expect(formatCurrency(1234)).toMatch(/^S\/\s1,234$/);
    expect(formatRate(50)).toBe('S/ 50/h');
  });
});

describe('textos de ajustes en inglés', () => {
  afterEach(() => setCurrentLang('es'));

  it('traduce los nombres de hitos generados y los textos con moneda', () => {
    setCurrentLang('en');
    expect(tr('Hito 3')).toBe('Milestone 3');
    expect(tr('Pago único')).toBe('Single payment');
    expect(tr('Montos en {c}, sin impuestos.', { c: 'PEN' })).toBe('Amounts in PEN, excluding taxes.');
    expect(tr('El plan de pagos debe sumar 100 % (ahora suma {n} %).', { n: 90 })).toBe('The payment plan must add up to 100% (currently 90%).');
  });
});

describe('persistencia: clave v3 y migración desde v2', () => {
  const v2 = (): Omit<State, 'settings'> => {
    const { settings: _settings, ...rest } = seedState();
    return { ...rest, deals: rest.deals.slice(0, 2) };
  };

  it('usa la clave rapport-state-v3', () => {
    expect(STORAGE_KEY).toBe('rapport-state-v3');
    expect(LEGACY_STORAGE_KEY).toBe('rapport-state-v2');
  });

  it('migra los datos de v2 y añade los ajustes por defecto', () => {
    const state = loadState(storage({ [LEGACY_STORAGE_KEY]: JSON.stringify(v2()) }));
    expect(state.deals.map((d) => d.id)).toEqual(v2().deals.map((d) => d.id));
    expect(state.settings).toEqual(defaultSettings());
  });

  it('prefiere v3 cuando existe', () => {
    const saved = { ...seedState(), deals: [], settings: { ...defaultSettings(), currency: 'USD' } };
    const state = loadState(storage({ [STORAGE_KEY]: JSON.stringify(saved), [LEGACY_STORAGE_KEY]: JSON.stringify(v2()) }));
    expect(state.deals).toEqual([]);
    expect(state.settings.currency).toBe('USD');
  });

  it('sin datos o con datos corruptos usa los datos de ejemplo', () => {
    expect(loadState(storage({})).deals).toHaveLength(seedState().deals.length);
    expect(loadState(storage({ [STORAGE_KEY]: '{oops' })).deals).toHaveLength(seedState().deals.length);
    expect(migrateState({ deals: 'x' })).toBeNull();
  });

  it('completa ajustes guardados incompletos o inválidos con los valores por defecto', () => {
    const s = normalizeSettings({ currency: 'EUR', paymentPlan: [10, 10], rateCard: { pm: 70, qa: -1 }, company: { name: 'Acme' } });
    expect(s.currency).toBe('PEN');
    expect(s.paymentPlan).toEqual([30, 40, 30]);
    expect(s.rateCard.pm).toBe(70);
    expect(s.rateCard.qa).toBe(RATE_CARD.qa);
    expect(s.company.name).toBe('Acme');
    expect(s.profile.name).toBe('Andrea Paz');
  });
});
