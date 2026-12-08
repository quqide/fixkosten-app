import { describe, expect, it } from 'vitest';
import { auftraegeFuerModus, berechneAufstellung, standardAuftraege, type AufstellungEingaben, type Kontenmodus } from './aufstellung';

const rueckstellungen = [
	{ name: 'Urlaub', betragCent: 0, zielkonto: 'Tagesgeld' },
	{ name: 'Schlussrate Mazda 6e', betragCent: 20000, zielkonto: 'Tagesgeld' }
];
const eingaben = (modus: Kontenmodus = 1, nettoCent = 345000): AufstellungEingaben => ({
	modus,
	nettoCent,
	auftraege: standardAuftraege(modus, 20, rueckstellungen),
	rueckstellungen,
	gemeinschaftCent: 73000,
	fixkostenMonatlichCent: 61130
});
const basis = eingaben();

describe('Monatsaufstellung', () => {
	it('warnt, wenn in Modus 1 eine Fixkosten-Rate überwiesen wird', () => {
		const e = { ...basis, auftraege: [{ name: 'Fixkosten', zielkonto: 'Fixkosten-Konto', bausteine: [{ typ: 'fixkosten' as const }] }, ...basis.auftraege] };
		expect(berechneAufstellung(e).warnungen.some((w) => w.includes('doppelt'))).toBe(true);
	});

	it('Modus 1: Spaßkonto bekommt den abgerundeten Überschuss, Fixkosten bleiben auf dem Gehaltskonto', () => {
		const a = berechneAufstellung(basis);
		expect(a.dauerauftraege[0]).toEqual({ name: 'ETF-Sparplan', zielkonto: 'Depot', betragCent: 69000 });
		// 3.450 − 690 − 200 − 730 − 611,30 = 1.218,70 → 1.218 €
		expect(a.spassCent).toBe(121800);
		// Pausierte Rückstellungen (Rate 0) zählen beim Ziel mit, damit der Auftrag bleibt, wenn sie wieder laufen.
		expect(a.dauerauftraege.map((d) => d.name)).toEqual([
			'ETF-Sparplan',
			'Rücklagen Tagesgeld',
			'Gemeinschaftskonto',
			'Spaßkonto'
		]);
		expect(a.verbleibtAufGehaltskontoCent).toBe(61200);
		expect(a.verbleibtAufGehaltskontoCent).toBeGreaterThanOrEqual(basis.fixkostenMonatlichCent);
		expect(a.warnungen).toEqual([]);
	});

	it('Modus 2: Fixkosten-Konto bekommt die aufgerundete Rate, der Rest ist Spaß', () => {
		const a = berechneAufstellung(eingaben(2));
		expect(a.dauerauftraege[0]).toEqual({
			name: 'Fixkosten',
			zielkonto: 'Fixkosten-Konto',
			betragCent: 61200
		});
		expect(a.spassCent).toBe(121800);
		const summe = a.dauerauftraege.reduce((s, d) => s + d.betragCent, 0) + a.spassCent;
		expect(summe).toBe(basis.nettoCent);
	});

	it('warnt, wenn das Netto nicht reicht', () => {
		const a = berechneAufstellung(eingaben(1, 150000));
		expect(a.spassCent).toBe(0);
		expect(a.warnungen).toHaveLength(1);
	});

	it('eigene Daueraufträge: Bausteine summieren, Rundung pro Auftrag', () => {
		const a = berechneAufstellung({
			...basis,
			nettoCent: 347500,
			auftraege: [
				{ name: 'ETF Invest', zielkonto: 'Depot', bausteine: [{ typ: 'prozent', prozent: 20 }], rundung: { schritt: 1000, richtung: 'auf' } },
				{ name: 'ETF Rückstellungen', zielkonto: 'Tagesgeld', bausteine: [{ typ: 'ruecklagen', ziel: 'Tagesgeld' }, { typ: 'fest', betragCent: 5000 }] },
				{ name: 'Gemeinschaft', zielkonto: 'Gemeinschaftskonto', bausteine: [{ typ: 'gemeinschaft' }] },
				{ name: 'Spaß', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'rest' }] }
			]
		});
		// 20 % von 3.475 € = 695 € → auf 10 € aufgerundet 700 €
		expect(a.dauerauftraege.map((d) => d.betragCent)).toEqual([70000, 25000, 73000, 118300]);
		// Rest: 3.475 − 700 − 250 − 730 − 611,30 = 1.183,70 → 1.183 €
		expect(a.warnungen).toEqual([]);
	});

	it('ordnet Rücklagen ohne Rücksicht auf Groß- und Kleinschreibung zu (WKN)', () => {
		const rueck = [{ name: 'Gold', betragCent: 5000, zielkonto: 'A0RPWH' }];
		const a = berechneAufstellung({
			...eingaben(),
			rueckstellungen: rueck,
			auftraege: [{ name: 'Gold-Sparplan', zielkonto: 'Depot', bausteine: [{ typ: 'ruecklagen', ziel: 'a0rpwh' }] }]
		});
		expect(a.dauerauftraege[0].betragCent).toBe(5000);
		expect(a.warnungen.filter((w) => w.includes('überweist kein Dauerauftrag'))).toEqual([]);
	});

	it('warnt bei Rücklagen ohne Dauerauftrag und fehlender Fixkosten-Rate in Modus 2', () => {
		const a = berechneAufstellung({
			...eingaben(2),
			auftraege: [{ name: 'ETF', zielkonto: 'Depot', bausteine: [{ typ: 'prozent', prozent: 20 }] }]
		});
		expect(a.warnungen).toEqual([
			'Im Modell „Eigenes Fixkosten-Konto“ fehlt der Dauerauftrag mit der Fixkosten-Rate.',
			'Die Rücklage „Schlussrate Mazda 6e“ (Ziel Tagesgeld) überweist kein Dauerauftrag.'
		]);
	});
});

describe('Daueraufträge beim Wechsel des Kontenmodells', () => {
	const eigene = [
		{ name: 'Fixkosten', zielkonto: 'Tagesgeld', bausteine: [{ typ: 'fest' as const, betragCent: 100 }] },
		{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'rest' as const }] }
	];

	it('Modell 2: neuer Auftrag mit der Rate, bestehende Namen bleiben', () => {
		const liste = auftraegeFuerModus(eigene, 2);
		expect(liste.map((a) => a.name)).toEqual(['Fixkosten (2)', 'Fixkosten', 'Spaßkonto']);
		expect(liste[0].bausteine).toEqual([{ typ: 'fixkosten' }]);
		// Hat schon ein Auftrag die Rate, bleibt alles, wie es ist.
		expect(auftraegeFuerModus(liste, 2)).toEqual(liste);
	});

	it('Modell 1: Rate entfernen, Rest fürs Spaßkonto ergänzen', () => {
		const liste = auftraegeFuerModus([{ name: 'Fixkosten', zielkonto: 'Fixkosten-Konto', bausteine: [{ typ: 'fixkosten' }] }], 1);
		expect(liste).toEqual([{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'rest' }], rundung: { schritt: 100, richtung: 'ab' } }]);
	});
});

describe('Daueraufträge mit Betrag aus dem Terminplan (Ä2)', () => {
	const ausPlan = { typ: 'terminplan' as const };
	const akzeptanz = (): AufstellungEingaben => ({
		modus: 1,
		nettoCent: 338619,
		rueckstellungen: [{ name: 'Notgroschen', betragCent: 90000, zielkonto: 'Consorsbank Tagesgeld' }],
		gemeinschaftCent: 83500,
		fixkostenMonatlichCent: 55970,
		auftraege: [
			{ name: 'Gemeinschaftskonto', zielkonto: 'Gemeinschaftskonto', bausteine: [ausPlan, { typ: 'gemeinschaft' }] },
			{ name: 'Notgroschen', zielkonto: 'Consorsbank Tagesgeld', bausteine: [ausPlan, { typ: 'ruecklagen', ziel: 'Consorsbank Tagesgeld' }] },
			{ name: 'Mazda 6e Schlussrate', zielkonto: 'Depot', bausteine: [ausPlan] },
			{ name: 'ETF-Sparplan', zielkonto: 'Depot', bausteine: [ausPlan, { typ: 'prozent', prozent: 20 }], rundung: { schritt: 100, richtung: 'kaufm' } },
			{ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [ausPlan] }
		],
		terminplaene: {
			gemeinschaftskonto: { name: 'Umbuchung Gemeinschaftskonto', betragCent: 83500 },
			notgroschen: { name: 'Aufbau Notgroschen', betragCent: 90000 },
			'mazda 6e schlussrate': { name: 'KFZ Schlussrate', betragCent: 20000 },
			'spaßkonto': { name: 'Umbuchung DKB', betragCent: 80000 }
		}
	});

	it('Akzeptanzrechnung: 3.386,19 − 559,70 − 835 − 900 − 200 − 0 − 800 = 91,49 € bleiben frei', () => {
		const a = berechneAufstellung(akzeptanz());
		expect(a.dauerauftraege.map((d) => d.betragCent)).toEqual([83500, 90000, 20000, 0, 80000]);
		expect(a.freiCent).toBe(9149);
		expect(a.spassCent).toBe(80000);
		expect(a.stufen).toEqual({
			nettoCent: 338619,
			fixkostenCent: 55970,
			gemeinschaftCent: 83500,
			sparen: [
				{ name: 'Notgroschen', betragCent: 90000 },
				{ name: 'Mazda 6e Schlussrate', betragCent: 20000 },
				{ name: 'ETF-Sparplan', betragCent: 0 }
			],
			spass: { name: 'Spaßkonto', betragCent: 80000 },
			freiCent: 9149
		});
		// Modus 1 ohne Rest-Auftrag ist gültig: keine Warnung.
		expect(a.warnungen).toEqual([]);
	});

	it('die übrigen Teile ergeben das Soll laut App; nur Terminplan hat kein Soll', () => {
		const [gemeinschaft, notgroschen, mazda] = berechneAufstellung(akzeptanz()).dauerauftraege;
		expect(gemeinschaft).toMatchObject({ betragCent: 83500, sollCent: 83500, terminplan: { name: 'Umbuchung Gemeinschaftskonto' } });
		expect(notgroschen).toMatchObject({ betragCent: 90000, sollCent: 90000 });
		expect(mazda).toMatchObject({ betragCent: 20000, sollCent: null });
	});

	it('ohne zugeordneten Plan: 0 €, pausiert, das Soll steht daneben', () => {
		const etf = berechneAufstellung(akzeptanz()).dauerauftraege[3];
		// 20 % von 3.386,19 € = 677,24 €, kaufmännisch auf 1 € = 677 €.
		expect(etf).toEqual({ name: 'ETF-Sparplan', zielkonto: 'Depot', betragCent: 0, terminplan: null, sollCent: 67700 });
	});

	it('nimmt den Betrag aus Actual ohne Rundung und zählt ihn für „frei“', () => {
		const e = akzeptanz();
		e.auftraege[2].rundung = { schritt: 1000, richtung: 'auf' };
		e.terminplaene!['mazda 6e schlussrate'].betragCent = 20012;
		const a = berechneAufstellung(e);
		expect(a.dauerauftraege[2].betragCent).toBe(20012);
		expect(a.freiCent).toBe(9137);
	});

	it('negatives „frei“ warnt wie bisher', () => {
		const a = berechneAufstellung({ ...akzeptanz(), nettoCent: 200000 });
		expect(a.freiCent).toBeLessThan(0);
		expect(a.warnungen).toContain('Die Ausgaben sind höher als das Netto. Es bleibt nichts frei verfügbar.');
	});

	it('Person ohne Actual mit den Startdaten rechnet wie bisher: Spaßkonto 802,00 €', () => {
		const startdaten = [{ name: 'Schlussrate Mazda 6e', betragCent: 20000, zielkonto: 'Tagesgeld' }];
		const a = berechneAufstellung({
			modus: 1,
			nettoCent: 345000,
			auftraege: standardAuftraege(1, 20, startdaten),
			rueckstellungen: startdaten,
			gemeinschaftCent: 69600,
			fixkostenMonatlichCent: 106130
		});
		expect(a.dauerauftraege.map((d) => [d.name, d.betragCent])).toEqual([
			['ETF-Sparplan', 69000],
			['Schlussrate Mazda 6e', 20000],
			['Gemeinschaftskonto', 69600],
			['Spaßkonto', 80200]
		]);
		expect(a.dauerauftraege.every((d) => !('terminplan' in d))).toBe(true);
		expect(a.spassCent).toBe(80200);
		expect(a.verbleibtAufGehaltskontoCent).toBe(106200);
		// Die 0,70 € aus der Abrundung bleiben frei.
		expect(a.freiCent).toBe(70);
		expect(a.warnungen).toEqual([]);
	});

	it('Kachel „Spaßkonto“: Zielkonto ohne Groß-/Kleinschreibung, sonst Rest-Auftrag, sonst „frei“', () => {
		const e = akzeptanz();
		e.auftraege[4] = { ...e.auftraege[4], zielkonto: 'SPASSKONTO' };
		// „SPASSKONTO“ ist nicht „Spaßkonto“ (ß ≠ SS), also kein Spaß-Auftrag: es zählt „frei“.
		expect(berechneAufstellung(e).stufen.spass).toBeNull();
		e.auftraege[4] = { ...e.auftraege[4], zielkonto: 'spaßkonto' };
		expect(berechneAufstellung(e).spassCent).toBe(80000);
		e.auftraege.pop();
		const ohne = berechneAufstellung(e);
		expect(ohne.stufen.spass).toBeNull();
		expect(ohne.spassCent).toBe(ohne.freiCent);
	});
});
