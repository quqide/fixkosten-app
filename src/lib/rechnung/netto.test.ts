import { describe, expect, it } from 'vitest';
import { bestimmeNetto, gemeinschaftsNetto, nettoQuelleText, type NettoEingaben } from './netto';

const basis: NettoEingaben = {
	eingabeCent: 338000,
	actual: true,
	gutschrift: null,
	gehaltsplanCent: null,
	stichtag: '2026-12-07'
};

describe('Netto aus Actual (Ä1)', () => {
	it('nimmt die Gutschrift der letzten 35 Tage', () => {
		const n = bestimmeNetto({ ...basis, gutschrift: { datum: '2026-12-05', betragCent: 338619 } });
		expect(n).toEqual({ nettoCent: 338619, quelle: { art: 'actual-buchung', datum: '2026-12-05' } });
		expect(nettoQuelleText(n.quelle)).toBe('aus Actual, Gutschrift vom 05.12.');
	});

	it('nimmt eine Gutschrift von genau 35 Tagen noch, eine ältere nicht mehr', () => {
		expect(bestimmeNetto({ ...basis, gutschrift: { datum: '2026-11-02', betragCent: 338619 } }).quelle.art).toBe('actual-buchung');
		expect(bestimmeNetto({ ...basis, gutschrift: { datum: '2026-11-01', betragCent: 338619 } }).quelle.art).toBe('hand');
	});

	it('ohne frische Gutschrift: der Gehalts-Terminplan, ohne beides die Eingabe', () => {
		const alt = { datum: '2026-10-01', betragCent: 300000 };
		const n = bestimmeNetto({ ...basis, gutschrift: alt, gehaltsplanCent: 338619 });
		expect(n).toEqual({ nettoCent: 338619, quelle: { art: 'actual-terminplan' } });
		expect(nettoQuelleText(n.quelle)).toBe('aus Actual, Terminplan Gehalt');
		const ohne = bestimmeNetto({ ...basis, gutschrift: alt });
		expect(ohne).toEqual({ nettoCent: 338000, quelle: { art: 'hand' } });
		expect(nettoQuelleText(ohne.quelle)).toBe('von Hand');
	});

	it('Weihnachtsgeld: Gutschrift fürs Netto, Terminplan für den Gemeinschaftsanteil', () => {
		const e = { ...basis, gutschrift: { datum: '2026-11-27', betragCent: 420000 }, gehaltsplanCent: 338619 };
		expect(bestimmeNetto(e).nettoCent).toBe(420000);
		expect(gemeinschaftsNetto(e)).toEqual({ nettoCent: 338619, quelle: { art: 'actual-terminplan' } });
		expect(gemeinschaftsNetto({ ...e, gehaltsplanCent: null })).toEqual({ nettoCent: 338000, quelle: { art: 'hand' } });
	});

	it('ohne Actual immer die Eingabe, auch wenn noch Daten da sind', () => {
		const e = { ...basis, actual: false, gutschrift: { datum: '2026-12-05', betragCent: 338619 }, gehaltsplanCent: 338619 };
		expect(bestimmeNetto(e)).toEqual({ nettoCent: 338000, quelle: { art: 'hand' } });
		expect(gemeinschaftsNetto(e)).toEqual({ nettoCent: 338000, quelle: { art: 'hand' } });
	});
});
