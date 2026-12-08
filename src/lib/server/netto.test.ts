import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Terminplan } from '#lib/rechnung/terminplan.ts';
import { oeffneDatenbank, setzeDatenbank } from './db';
import { gemeinschaftAnsicht, ladeGemeinschaftEingaben, personAnsicht, personMitNetto } from './ansicht';
import {
	aenderePerson,
	exportiere,
	importiere,
	ladeZuordnung,
	letzteAenderungen,
	speichereActualStand,
	speichereAuftraege,
	speichereZuordnung
} from './repo';

const stichtag = '2026-12-07';

const gehaltsplan = (extra: Partial<Terminplan> = {}): Terminplan => ({
	id: 'lohn',
	name: 'Gehalt',
	kontoId: 'giro',
	kontoName: 'Giro',
	empfaenger: 'Firma',
	umbuchung: false,
	// Terminpläne sind als Ausgabe gespeichert: +3.386,19 € in Actual sind hier −338619.
	betragCent: -338619,
	betragArt: 'fest',
	rhythmus: { frequenz: 'monthly', intervall: 1, muster: false },
	naechsterTermin: '2027-01-05',
	beendet: false,
	kategorieId: 'kat-gehalt',
	letzteBuchung: null,
	...extra
});

function mitActual() {
	// Nur Platzhalter, damit „Actual eingerichtet“ gilt; es wird nichts abgerufen.
	vi.stubEnv('ACTUAL_A_URL', 'http://actual.invalid');
	vi.stubEnv('ACTUAL_A_PASSWORD', 'test');
	vi.stubEnv('ACTUAL_A_SYNC_ID', 'test');
}

function abruf(gutschrift: { datum: string; betragCent: number } | null, terminplaene: Terminplan[] = []) {
	speichereActualStand('a', {
		terminplaene,
		kategorien: [],
		letzteEinnahmen: gutschrift ? { 'kat-gehalt': gutschrift.datum } : {},
		letzteGutschriften: gutschrift ? { 'kat-gehalt': gutschrift } : {},
		kategorieSalden: {}
	});
}

const hinweise = () => gemeinschaftAnsicht(stichtag).anteilHinweise.map((h) => h?.replace(/\u00a0/g, ' ') ?? null);

beforeEach(() => {
	setzeDatenbank(oeffneDatenbank(':memory:'));
	aenderePerson('a', { nettoCent: 338000, actualKontoId: 'giro', actualKontoName: 'Giro', actualGehaltKategorie: 'kat-gehalt' }, 'a', 'Test');
	aenderePerson('b', { nettoCent: 200000 }, 'b', 'Test');
});
afterEach(() => vi.unstubAllEnvs());

describe('Netto der Person mit Actual', () => {
	it('Gutschrift 3.386,19 € am 05.12., Eingabe 3.380 € → 3.386,19 €, Quelle Buchung', () => {
		mitActual();
		abruf({ datum: '2026-12-05', betragCent: 338619 });
		const { person, nettoQuelle, nettoHinweis } = personMitNetto('a', stichtag);
		expect(person.nettoCent).toBe(338619);
		expect(person.nettoEingabeCent).toBe(338000);
		expect(nettoQuelle).toEqual({ art: 'actual-buchung', datum: '2026-12-05' });
		expect(nettoHinweis).toBe('aus Actual, Gutschrift vom 05.12.');
		expect(personAnsicht('a', stichtag).person.nettoCent).toBe(338619);
	});

	it('Gutschrift älter als 35 Tage → Terminplan Gehalt; ohne beides → Eingabe', () => {
		mitActual();
		abruf({ datum: '2026-10-05', betragCent: 300000 }, [gehaltsplan()]);
		speichereZuordnung('a', [{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }], 'a');
		expect(personMitNetto('a', stichtag)).toMatchObject({ person: { nettoCent: 338619 }, nettoHinweis: 'aus Actual, Terminplan Gehalt' });

		speichereZuordnung('a', [], 'a');
		expect(personMitNetto('a', stichtag)).toMatchObject({ person: { nettoCent: 338000 }, nettoHinweis: 'von Hand' });
	});

	it('ein beendeter Gehalts-Terminplan zählt nicht', () => {
		mitActual();
		abruf(null, [gehaltsplan({ beendet: true })]);
		speichereZuordnung('a', [{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }], 'a');
		expect(personMitNetto('a', stichtag).person.nettoCent).toBe(338000);
	});

	it('alter Abruf ohne Betrag gilt als keine Gutschrift', () => {
		mitActual();
		speichereActualStand('a', { terminplaene: [], kategorien: [], letzteEinnahmen: { 'kat-gehalt': '2026-12-05' }, kategorieSalden: {} });
		expect(personMitNetto('a', stichtag)).toMatchObject({ person: { nettoCent: 338000 }, nettoQuelle: { art: 'hand' } });
	});

	it('Weihnachtsgeld: Prozent-Teil und „bleibt frei“ mit 4.200 €, Gemeinschaftsanteil mit 3.386,19 €', () => {
		mitActual();
		speichereAuftraege('a', [{ name: 'ETF-Sparplan', zielkonto: 'Depot', bausteine: [{ typ: 'prozent', prozent: 10 }], rundung: null }], 'a');
		abruf({ datum: '2026-11-27', betragCent: 420000 }, [gehaltsplan()]);
		speichereZuordnung('a', [{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }], 'a');

		const a = personAnsicht('a', stichtag);
		expect(a.person.nettoCent).toBe(420000);
		expect(a.aufstellung.dauerauftraege.find((d) => d.name === 'ETF-Sparplan')?.betragCent).toBe(42000);
		const summe = a.aufstellung.dauerauftraege.reduce((s, d) => s + d.betragCent, 0);
		expect(a.aufstellung.verbleibtAufGehaltskontoCent).toBe(420000 - summe);

		const g = ladeGemeinschaftEingaben(stichtag);
		expect(g.personen.map((p) => p.nettoCent)).toEqual([338619, 200000]);
		expect(a.gemeinschaft.anteil.a.gehaltsanteil).toBeCloseTo(338619 / (338619 + 200000));
		expect(hinweise()).toEqual(['berechnet mit dem Gehalt laut Terminplan (3.386,19 €)', null]);

		// Ohne Gehalts-Terminplan rechnet der Gemeinschaftsanteil mit der Eingabe.
		speichereZuordnung('a', [], 'a');
		expect(ladeGemeinschaftEingaben(stichtag).personen[0].nettoCent).toBe(338000);
		expect(hinweise()[0]).toBe('berechnet mit dem Gehalt laut Eingabe (3.380,00 €)');
		expect(personAnsicht('a', stichtag).person.nettoCent).toBe(420000);
	});

	it('ohne gewähltes Konto zählt ein alter Abruf nicht', () => {
		mitActual();
		abruf({ datum: '2026-12-05', betragCent: 338619 });
		aenderePerson('a', { actualKontoId: null }, 'a', 'Test');
		expect(personMitNetto('a', stichtag)).toMatchObject({ person: { nettoCent: 338000 }, nettoHinweis: null });
	});
});

describe('Person ohne Actual', () => {
	it('rechnet unverändert mit der Eingabe, Quelle von Hand, ohne Hinweis', () => {
		// Kein mitActual(): ein alter Abruf mit Gutschrift und Gehaltsplan bleibt ohne Wirkung.
		abruf({ datum: '2026-12-05', betragCent: 420000 }, [gehaltsplan()]);
		speichereZuordnung('a', [{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }], 'a');
		expect(personMitNetto('a', stichtag)).toMatchObject({ person: { nettoCent: 338000 }, nettoQuelle: { art: 'hand' }, nettoHinweis: null });
		expect(personMitNetto('b', stichtag)).toMatchObject({ person: { nettoCent: 200000 }, nettoQuelle: { art: 'hand' }, nettoHinweis: null });
		expect(ladeGemeinschaftEingaben(stichtag).personen.map((p) => p.nettoCent)).toEqual([338000, 200000]);
		expect(hinweise()).toEqual([null, null]);
	});
});

describe('Rolle Gehalt', () => {
	it('höchstens ein Terminplan: der neu gewählte behält sie, mit Verlaufseintrag', () => {
		speichereZuordnung('a', [{ terminplan: 'alt', rolle: 'gehalt', dauerauftrag: null }], 'a');
		const text = speichereZuordnung(
			'a',
			[
				{ terminplan: 'alt', rolle: 'gehalt', dauerauftrag: null },
				{ terminplan: 'neu', rolle: 'gehalt', dauerauftrag: null }
			],
			'a',
			(id) => (id === 'alt' ? 'Gehalt alt' : 'Gehalt neu')
		);
		expect(ladeZuordnung('a').filter((z) => z.rolle === 'gehalt').map((z) => z.terminplan)).toEqual(['neu']);
		expect(ladeZuordnung('a').find((z) => z.terminplan === 'alt')?.rolle).toBe('ignorieren');
		expect(text).toBe('Gehalt ist jetzt „Gehalt neu“, „Gehalt alt“ nicht mehr');
		expect(letzteAenderungen().map((a) => a.text)).toContain(text);
	});

	it('die Datenbank lässt keinen zweiten Gehalts-Terminplan zu', async () => {
		const { db } = await import('./db');
		const einf = db().prepare("INSERT INTO actual_zuordnung (person, terminplan, rolle) VALUES ('a', ?, 'gehalt')");
		einf.run('eins');
		expect(() => einf.run('zwei')).toThrow();
	});

	it('kommt mit Sicherung und Einspielen mit', () => {
		speichereZuordnung('a', [{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }], 'a');
		const sicherung = exportiere();
		expect(sicherung.zuordnung?.a).toEqual([{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }]);
		speichereZuordnung('a', [], 'a');
		importiere(sicherung, 'a');
		expect(ladeZuordnung('a')).toEqual([{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }]);
	});

	it('eine ältere Sicherung ohne Zuordnung lässt die vorhandene stehen', () => {
		speichereZuordnung('a', [{ terminplan: 'lohn', rolle: 'gehalt', dauerauftrag: null }], 'a');
		const { zuordnung: _, ...alt } = exportiere();
		importiere(alt, 'a');
		expect(ladeZuordnung('a')).toHaveLength(1);
	});
});
