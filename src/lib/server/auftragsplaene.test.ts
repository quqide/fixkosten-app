import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Terminplan } from '#lib/rechnung/terminplan.ts';
import { actions, load } from '../../routes/plan/+page.server';
import { auftragsPlaene, personAnsicht } from './ansicht';
import { oeffneDatenbank, setzeDatenbank } from './db';
import { pruefeAuftraege } from './formular';
import { aenderePerson, ladeAuftraege, speichereActualStand, speichereAuftraege, speichereZuordnung } from './repo';

const plan = (id: string, name: string, betragCent: number, extra: Partial<Terminplan> = {}): Terminplan => ({
	id,
	name,
	kontoId: 'giro',
	kontoName: 'Giro',
	empfaenger: name,
	umbuchung: true,
	betragCent,
	betragArt: 'fest',
	rhythmus: { frequenz: 'monthly', intervall: 1, muster: false },
	naechsterTermin: '2027-01-07',
	beendet: false,
	kategorieId: null,
	letzteBuchung: null,
	...extra
});

function mitActual() {
	vi.stubEnv('ACTUAL_A_URL', 'http://actual.invalid');
	vi.stubEnv('ACTUAL_A_PASSWORD', 'test');
	vi.stubEnv('ACTUAL_A_SYNC_ID', 'test');
}

const anfrage = (auftraege: unknown) => {
	const f = new FormData();
	f.set('auftraege', JSON.stringify(auftraege));
	return { request: new Request('http://x/', { method: 'POST', body: f }), locals: { person: 'a' } } as never;
};

beforeEach(() => {
	setzeDatenbank(oeffneDatenbank(':memory:'));
	aenderePerson('a', { actualKontoId: 'giro', actualKontoName: 'Giro' }, 'a', 'Test');
	speichereActualStand('a', {
		terminplaene: [plan('dkb', 'Umbuchung DKB', 80000), plan('alt', 'Alter Plan', 5000, { beendet: true })],
		kategorien: []
	});
	speichereZuordnung(
		'a',
		[
			{ terminplan: 'dkb', rolle: 'dauerauftrag', dauerauftrag: 'Spaßkonto' },
			{ terminplan: 'alt', rolle: 'dauerauftrag', dauerauftrag: 'ETF-Sparplan' }
		],
		'a'
	);
});
afterEach(() => vi.unstubAllEnvs());

describe('Terminpläne je Dauerauftrag', () => {
	it('liefert den aktiven Plan je Auftrag, beendete nicht', () => {
		mitActual();
		expect(auftragsPlaene('a')).toEqual({ 'spaßkonto': { name: 'Umbuchung DKB', betragCent: 80000 } });
	});

	it('ohne Actual keine, der Auftrag rechnet wie bisher', () => {
		expect(auftragsPlaene('a')).toBeUndefined();
	});

	it('die Übersicht rechnet mit dem Betrag aus Actual', () => {
		mitActual();
		speichereAuftraege('a', [{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'terminplan' }], rundung: null }], 'a');
		const a = personAnsicht('a', '2026-12-08');
		expect(a.aufstellung.dauerauftraege).toEqual([
			{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', betragCent: 80000, terminplan: { name: 'Umbuchung DKB', betragCent: 80000 }, sollCent: null }
		]);
		expect(a.aufstellung.spassCent).toBe(80000);
	});
});

describe('Teil „Betrag aus Actual“ speichern', () => {
	const mitPlan = [{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'terminplan', wert: '' }] }];

	it('geht mit Actual', async () => {
		mitActual();
		expect(await actions.auftraege(anfrage(mitPlan))).toMatchObject({ meldung: 'Daueraufträge gespeichert.' });
		expect(ladeAuftraege('a')[0].bausteine).toEqual([{ typ: 'terminplan' }]);
		expect((load({ locals: { person: 'a' } } as never) as { actual: boolean }).actual).toBe(true);
	});

	it('ohne Actual nicht neu wählbar; ein schon gespeicherter bleibt bearbeitbar', async () => {
		const r = (await actions.auftraege(anfrage(mitPlan))) as { status: number; data: { fehler: Record<string, string> } };
		expect(r.status).toBe(400);
		expect(r.data.fehler.a_0).toMatch(/nur, wenn Actual eingerichtet ist/);
		speichereAuftraege('a', [{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'terminplan' }], rundung: null }], 'a');
		expect(await actions.auftraege(anfrage([{ ...mitPlan[0], zielkonto: 'DKB' }]))).toMatchObject({ meldung: 'Daueraufträge gespeichert.' });
	});

	it('höchstens einmal je Auftrag', () => {
		const r = pruefeAuftraege([{ name: 'X', zielkonto: '', bausteine: [{ typ: 'terminplan' }, { typ: 'terminplan' }] }]);
		expect(r).toMatchObject({ fehler: { a_0: '„X“: „Betrag aus Actual“ kann nur einmal vorkommen.', feld_0: 'teile' } });
	});

	it('nicht zusammen mit „Was übrig bleibt“', () => {
		expect(pruefeAuftraege([{ name: 'X', zielkonto: '', bausteine: [{ typ: 'terminplan' }, { typ: 'rest' }] }])).toHaveProperty('fehler');
	});
});
