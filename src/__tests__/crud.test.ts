import { afterEach, describe, expect, it } from 'vitest';
import { setCurrentLang, tr } from '../lib/i18n';
import { createProject, rescaleMilestones, reducer, seedState } from '../store/AppStore';
import type { CalendarEvent, Deal, Project } from '../types';

const newProject = (patch: Partial<Project> = {}): Project => ({
  ...createProject(
    {
      name: 'Web corporativa',
      company: 'Acme Perú',
      value: 20_000,
      phase: 'discovery',
      health: 'on-track',
      lead: 'Andrea Paz',
      team: ['Camila Ruiz'],
      startAt: '2026-01-05T12:00:00.000Z',
      dueAt: '2026-03-02T12:00:00.000Z',
    },
    [30, 40, 30],
    'prj-new',
  ),
  ...patch,
});

describe('CRUD de deals', () => {
  describe('deal/update', () => {
    it('edita todos los campos del deal y conserva id, etapa y actividades', () => {
      const state = seedState();
      const deal = state.deals[0]!;
      const patch: Partial<Deal> = {
        company: 'Nueva SAC',
        project: 'App de delivery',
        value: 77_000,
        contact: { name: 'Rosa Díaz', role: 'CEO', email: 'rosa@nueva.pe', phone: '+51 999 111 222' },
        services: [deal.services[0]!],
        segments: ['enterprise', 'web'],
        priority: 'baja',
        owner: 'Lucía Ferré',
        source: 'Referido',
        nextStep: 'Enviar propuesta',
      };
      const next = reducer(state, { type: 'deal/update', id: deal.id, patch: { ...patch, id: 'otro-id' } });
      const edited = next.deals.find((d) => d.id === deal.id)!;
      expect(edited).toEqual({ ...deal, ...patch });
      expect(next.deals).toHaveLength(state.deals.length);
      expect(next.deals[1]).toBe(state.deals[1]);
      expect(next.deals.some((d) => d.id === 'otro-id')).toBe(false);
    });

    it('un id desconocido devuelve el mismo estado', () => {
      const state = seedState();
      expect(reducer(state, { type: 'deal/update', id: 'nope', patch: { value: 1 } })).toBe(state);
    });
  });

  describe('deal/delete', () => {
    it('quita el deal y desenlaza sus eventos y proyectos', () => {
      const state = seedState();
      const deal = state.deals.find((d) => state.events.some((e) => e.dealId === d.id))!;
      const project = newProject({ dealId: deal.id });
      const withProject = { ...state, projects: [project, ...state.projects] };
      const next = reducer(withProject, { type: 'deal/delete', id: deal.id });
      expect(next.deals).toHaveLength(state.deals.length - 1);
      expect(next.deals.some((d) => d.id === deal.id)).toBe(false);
      expect(next.events).toHaveLength(state.events.length);
      expect(next.events.some((e) => e.dealId === deal.id)).toBe(false);
      expect(next.projects.find((p) => p.id === project.id)!.dealId).toBeUndefined();
      expect(next.lost).toBe(state.lost);
    });

    it('un id desconocido devuelve el mismo estado', () => {
      const state = seedState();
      expect(reducer(state, { type: 'deal/delete', id: 'nope' })).toBe(state);
    });
  });
});

describe('CRUD de proyectos', () => {
  describe('createProject', () => {
    it('crea un proyecto sin deal con los hitos del plan de pagos', () => {
      const p = newProject();
      expect(p.id).toBe('prj-new');
      expect(p.dealId).toBeUndefined();
      expect(p.milestones.map((m) => m.pct)).toEqual([30, 40, 30]);
      expect(p.milestones.map((m) => m.amount)).toEqual([6_000, 8_000, 6_000]);
      expect(p.milestones[2]!.dueAt).toBe('2026-03-02T12:00:00.000Z');
      expect(p.milestones.every((m) => m.status === 'pending')).toBe(true);
      expect(p.progress).toBe(0);
      expect(p.hoursUsed).toBe(0);
    });
  });

  describe('project/add', () => {
    it('agrega el proyecto al inicio sin tocar el resto del estado', () => {
      const state = seedState();
      const next = reducer(state, { type: 'project/add', project: newProject() });
      expect(next.projects).toHaveLength(state.projects.length + 1);
      expect(next.projects[0]).toEqual(newProject());
      expect(next.deals).toBe(state.deals);
    });

    it('rechaza un id repetido o un proyecto sin nombre o sin cliente', () => {
      const state = seedState();
      expect(reducer(state, { type: 'project/add', project: newProject({ id: 'prj-1' }) })).toBe(state);
      expect(reducer(state, { type: 'project/add', project: newProject({ name: '  ' }) })).toBe(state);
      expect(reducer(state, { type: 'project/add', project: newProject({ company: '' }) })).toBe(state);
    });
  });

  describe('project/update', () => {
    it('edita los campos indicados y conserva el id', () => {
      const state = seedState();
      const target = state.projects[0]!;
      const patch: Partial<Project> = { name: 'Otro', company: 'Acme', value: 1_000, phase: 'qa', health: 'delayed', lead: 'Renzo Abad', team: [] };
      const next = reducer(state, { type: 'project/update', id: target.id, patch: { ...patch, id: 'x' } });
      expect(next.projects.find((p) => p.id === target.id)).toEqual({ ...target, ...patch });
    });
  });

  it('rescaleMilestones recalcula solo los hitos no facturados', () => {
    const state = seedState();
    const target = state.projects[0]!; // hitos: pagado, enviado, pendiente
    const rescaled = rescaleMilestones(target.milestones, 200_000);
    expect(rescaled[0]).toBe(target.milestones[0]);
    expect(rescaled[1]).toBe(target.milestones[1]);
    expect(rescaled[2]!.amount).toBe(60_000);
  });

  describe('project/delete', () => {
    it('quita el proyecto y desenlaza su deal y sus eventos', () => {
      const state = seedState();
      const deal = state.deals[0]!;
      const project = newProject({ dealId: deal.id });
      const event: CalendarEvent = { id: 'ev-x', title: 'Sprint review', type: 'internal', projectId: project.id, start: '2026-01-10T15:00:00.000Z', minutes: 60, attendees: [], location: 'Meet' };
      const linked = {
        ...state,
        projects: [project, ...state.projects],
        deals: state.deals.map((d) => (d.id === deal.id ? { ...d, projectId: project.id } : d)),
        events: [...state.events, event],
      };
      const next = reducer(linked, { type: 'project/delete', id: project.id });
      expect(next.projects).toHaveLength(state.projects.length);
      expect(next.projects.some((p) => p.id === project.id)).toBe(false);
      expect(next.deals.find((d) => d.id === deal.id)!.projectId).toBeUndefined();
      expect(next.events.find((e) => e.id === 'ev-x')!.projectId).toBeUndefined();
    });

    it('un id desconocido devuelve el mismo estado', () => {
      const state = seedState();
      expect(reducer(state, { type: 'project/delete', id: 'nope' })).toBe(state);
    });
  });
});

describe('textos del CRUD en inglés', () => {
  afterEach(() => setCurrentLang('es'));

  it('traduce las acciones nuevas de deals, proyectos y eventos', () => {
    setCurrentLang('en');
    expect(tr('Eliminar deal')).toBe('Delete deal');
    expect(tr('Cliente existente')).toBe('Existing customer');
    expect(tr('Nuevo proyecto')).toBe('New project');
    expect(tr('¿Eliminar el proyecto {name}?', { name: 'LMS' })).toBe('Delete the project LMS?');
    expect(tr('Editar evento')).toBe('Edit event');
  });
});

describe('CRUD de eventos', () => {
  describe('event/update', () => {
    it('edita título, fecha, tipo y deal, y conserva el id', () => {
      const state = seedState();
      const target = state.events[0]!;
      const deal = state.deals[1]!;
      const patch: Partial<CalendarEvent> = { title: 'Demo final', type: 'demo', start: '2026-02-03T16:30:00.000Z', dealId: deal.id, company: deal.company };
      const next = reducer(state, { type: 'event/update', id: target.id, patch: { ...patch, id: 'x' } });
      expect(next.events.find((e) => e.id === target.id)).toEqual({ ...target, ...patch });
      expect(next.events).toHaveLength(state.events.length);
    });

    it('rechaza un título vacío o un id desconocido', () => {
      const state = seedState();
      expect(reducer(state, { type: 'event/update', id: state.events[0]!.id, patch: { title: ' ' } })).toBe(state);
      expect(reducer(state, { type: 'event/update', id: 'nope', patch: { title: 'X' } })).toBe(state);
    });
  });

  describe('event/delete', () => {
    it('quita el evento y deja el resto igual', () => {
      const state = seedState();
      const target = state.events[0]!;
      const next = reducer(state, { type: 'event/delete', id: target.id });
      expect(next.events).toHaveLength(state.events.length - 1);
      expect(next.events.some((e) => e.id === target.id)).toBe(false);
      expect(next.deals).toBe(state.deals);
    });

    it('un id desconocido devuelve el mismo estado', () => {
      const state = seedState();
      expect(reducer(state, { type: 'event/delete', id: 'nope' })).toBe(state);
    });
  });
});
