import { afterEach, describe, expect, it } from 'vitest';
import { SEED_CUSTOMERS } from '../data/customers';
import { HISTORY } from '../data/history';
import { defaultSettings, historyOf, LEGACY_STORAGE_KEY, loadState, reducer, seedState, STORAGE_KEY, validateCustomer } from '../store/AppStore';
import { setCurrentLang, tr } from '../lib/i18n';
import type { Customer } from '../types';

const storage = (entries: Record<string, string>) => ({ getItem: (k: string) => entries[k] ?? null });

const newCustomer = (patch: Partial<Customer> = {}): Customer => ({
  id: 'cus-new',
  company: 'Acme Perú',
  industry: 'Retail',
  city: 'Lima',
  website: 'acme.pe',
  since: 2026,
  segment: 'smb',
  ...patch,
});

describe('clientes en el store', () => {
  it('el estado inicial trae los clientes de ejemplo con id único', () => {
    const { customers } = seedState();
    expect(customers).toBe(SEED_CUSTOMERS);
    expect(customers.length).toBeGreaterThan(0);
    expect(new Set(customers.map((c) => c.id)).size).toBe(customers.length);
    expect(customers.find((c) => c.company === 'Inca Pay')?.contact?.name).toBe('Fernando Arce');
  });

  describe('customer/add', () => {
    it('agrega el cliente al inicio sin tocar el resto del estado', () => {
      const state = seedState();
      const next = reducer(state, { type: 'customer/add', customer: newCustomer() });
      expect(next.customers).toHaveLength(state.customers.length + 1);
      expect(next.customers[0]).toEqual(newCustomer());
      expect(next.deals).toBe(state.deals);
      expect(next.settings).toBe(state.settings);
    });

    it.each([
      ['sin nombre', newCustomer({ company: '   ' })],
      ['con un nombre que ya existe (sin importar mayúsculas)', newCustomer({ company: ' inca pay ' })],
      ['con un año inválido', newCustomer({ since: 1800 })],
      ['con un id repetido', newCustomer({ id: 'cus-1' })],
    ])('rechaza un cliente %s y deja el estado igual', (_, customer) => {
      const state = seedState();
      const next = reducer(state, { type: 'customer/add', customer });
      expect(next).toBe(state);
      expect(next.customers).toHaveLength(SEED_CUSTOMERS.length);
    });
  });

  describe('customer/update', () => {
    it('edita los campos indicados y conserva el id y el resto', () => {
      const state = seedState();
      const target = state.customers[0]!;
      const next = reducer(state, { type: 'customer/update', id: target.id, patch: { city: 'Cusco', industry: 'Banca' } });
      const edited = next.customers.find((c) => c.id === target.id)!;
      expect(edited).toEqual({ ...target, city: 'Cusco', industry: 'Banca' });
      expect(next.customers).toHaveLength(state.customers.length);
      expect(next.customers[1]).toBe(state.customers[1]);
    });

    it('permite guardar el mismo nombre del propio cliente', () => {
      const state = seedState();
      const target = state.customers[0]!;
      const next = reducer(state, { type: 'customer/update', id: target.id, patch: { company: target.company.toUpperCase() } });
      expect(next.customers[0]!.company).toBe(target.company.toUpperCase());
    });

    it('rechaza un nombre vacío o de otro cliente y un id desconocido', () => {
      const state = seedState();
      const [a, b] = state.customers;
      expect(reducer(state, { type: 'customer/update', id: a!.id, patch: { company: '' } })).toBe(state);
      expect(reducer(state, { type: 'customer/update', id: a!.id, patch: { company: b!.company } })).toBe(state);
      expect(reducer(state, { type: 'customer/update', id: 'nope', patch: { city: 'X' } })).toBe(state);
    });
  });

  describe('customer/delete', () => {
    it('elimina solo ese cliente', () => {
      const state = seedState();
      const target = state.customers[2]!;
      const next = reducer(state, { type: 'customer/delete', id: target.id });
      expect(next.customers).toHaveLength(state.customers.length - 1);
      expect(next.customers.some((c) => c.id === target.id)).toBe(false);
      expect(next.deals).toBe(state.deals);
    });

    it('un id desconocido devuelve el mismo estado', () => {
      const state = seedState();
      expect(reducer(state, { type: 'customer/delete', id: 'nope' })).toBe(state);
    });
  });

  it('validateCustomer indica qué regla falla', () => {
    const { customers } = seedState();
    expect(validateCustomer(newCustomer(), customers)).toEqual([]);
    expect(validateCustomer(newCustomer({ company: '' }), customers)).toEqual(['company']);
    expect(validateCustomer(newCustomer({ company: 'Kallpa Gym' }), customers)).toEqual(['duplicate']);
    expect(validateCustomer(newCustomer({ since: 2025.5 }), customers)).toEqual(['since']);
  });
});

describe('reset y empezar desde cero', () => {
  const edited = () => {
    let state = reducer(seedState(), { type: 'settings/update', patch: { currency: 'USD' } });
    state = reducer(state, { type: 'customer/add', customer: newCustomer() });
    return reducer(state, { type: 'customer/delete', id: 'cus-1' });
  };

  it('clear borra deals, clientes, proyectos, eventos e historial y conserva los ajustes', () => {
    const state = edited();
    const next = reducer(state, { type: 'clear' });
    expect(next.deals).toEqual([]);
    expect(next.customers).toEqual([]);
    expect(next.projects).toEqual([]);
    expect(next.events).toEqual([]);
    expect(next.lost).toEqual([]);
    expect(next.sampleHistory).toBe(false);
    expect(historyOf(next)).toEqual([]);
    expect(next.settings).toBe(state.settings);
    expect(next.settings.currency).toBe('USD');
  });

  it('reset vuelve a los clientes y el historial de ejemplo y conserva los ajustes', () => {
    const cleared = reducer(edited(), { type: 'clear' });
    const next = reducer(cleared, { type: 'reset' });
    expect(next.customers).toEqual(SEED_CUSTOMERS);
    expect(next.deals).toEqual(seedState().deals);
    expect(next.sampleHistory).toBe(true);
    expect(historyOf(next)).toHaveLength(HISTORY.length);
    expect(next.settings.currency).toBe('USD');
  });

  it('el historial suma los perdidos de la demo al de ejemplo', () => {
    const state = seedState();
    expect(historyOf(state)).toHaveLength(HISTORY.length);
    expect(historyOf({ lost: state.lost, sampleHistory: false })).toEqual([]);
  });
});

describe('textos de clientes y datos en inglés', () => {
  afterEach(() => setCurrentLang('es'));

  it('traduce los textos nuevos e interpola el nombre', () => {
    setCurrentLang('en');
    expect(tr('Nuevo cliente')).toBe('New customer');
    expect(tr('¿Eliminar a {name}?', { name: 'Inca Pay' })).toBe('Delete Inca Pay?');
    expect(tr('Empezar desde cero')).toBe('Start from scratch');
    expect(tr('Aún no hay historial de ventas')).toBe('No sales history yet');
  });
});

describe('persistencia de clientes (clave v3)', () => {
  it('sigue usando rapport-state-v3', () => {
    expect(STORAGE_KEY).toBe('rapport-state-v3');
  });

  it('restaura los clientes editados y el estado vacío guardados', () => {
    const custom = reducer(seedState(), { type: 'customer/add', customer: newCustomer() });
    expect(loadState(storage({ [STORAGE_KEY]: JSON.stringify(custom) })).customers[0]).toEqual(newCustomer());

    const cleared = reducer(seedState(), { type: 'clear' });
    const loaded = loadState(storage({ [STORAGE_KEY]: JSON.stringify(cleared) }));
    expect(loaded.customers).toEqual([]);
    expect(loaded.sampleHistory).toBe(false);
    expect(loaded.settings).toEqual(defaultSettings());
  });

  it('un estado guardado sin clientes (v3 anterior o v2) parte de los clientes e historial de ejemplo', () => {
    const { customers: _c, sampleHistory: _s, ...old } = seedState();
    for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
      const loaded = loadState(storage({ [key]: JSON.stringify(old) }));
      expect(loaded.customers).toEqual(SEED_CUSTOMERS);
      expect(loaded.sampleHistory).toBe(true);
    }
  });
});
