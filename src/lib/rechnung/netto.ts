/**
 * Welches Netto die App rechnet (Angleichung Ä1). Mit eingerichtetem Actual: die jüngste Gutschrift
 * in der Gehaltskategorie der letzten 35 Tage, sonst der Terminplan mit der Rolle Gehalt, sonst die
 * Eingabe. Ohne Actual immer die Eingabe, genau wie vorher.
 */
import type { IsoDatum } from './datum';

/** Wie alt die letzte Gutschrift höchstens sein darf, damit sie als Netto zählt. */
export const GUTSCHRIFT_MAX_TAGE = 35;

export type NettoQuelle =
	| { art: 'actual-buchung'; datum: IsoDatum }
	| { art: 'actual-terminplan' }
	| { art: 'hand' };

export interface Netto {
	nettoCent: number;
	quelle: NettoQuelle;
}

export interface NettoEingaben {
	/** Das Netto aus „Über dich“. */
	eingabeCent: number;
	/** Ob Actual für die Person eingerichtet ist. Ohne: immer die Eingabe. */
	actual: boolean;
	/** Jüngste Gutschrift in der Gehaltskategorie, aus dem letzten Abruf, oder null. */
	gutschrift: { datum: IsoDatum; betragCent: number } | null;
	/** Betrag des (nicht beendeten) Terminplans mit der Rolle Gehalt, positiv, oder null. */
	gehaltsplanCent: number | null;
	stichtag: IsoDatum;
}

function tageZwischen(von: IsoDatum, bis: IsoDatum) {
	return Math.round((Date.parse(bis) - Date.parse(von)) / 86_400_000);
}

/** Das Netto für „bleibt frei“, Prozent-Teile, Rückstellungen, Rechner und die Gehaltserkennung. */
export function bestimmeNetto(e: NettoEingaben): Netto {
	if (e.actual) {
		const g = e.gutschrift;
		if (g && g.betragCent > 0 && tageZwischen(g.datum, e.stichtag) <= GUTSCHRIFT_MAX_TAGE) {
			return { nettoCent: g.betragCent, quelle: { art: 'actual-buchung', datum: g.datum } };
		}
	}
	return gemeinschaftsNetto(e);
}

/**
 * Das Netto für den Anteil am Gemeinschaftskonto: nie die Gutschrift, damit eine einmalige Zahlung
 * (etwa Weihnachtsgeld) den Split nicht verschiebt (Entscheidung F3).
 */
export function gemeinschaftsNetto(e: Pick<NettoEingaben, 'eingabeCent' | 'actual' | 'gehaltsplanCent'>): Netto {
	if (e.actual && e.gehaltsplanCent != null && e.gehaltsplanCent > 0) {
		return { nettoCent: e.gehaltsplanCent, quelle: { art: 'actual-terminplan' } };
	}
	return { nettoCent: e.eingabeCent, quelle: { art: 'hand' } };
}

/** Halbsatz zur Quelle: „aus Actual, Gutschrift vom 05.12.“, „aus Actual, Terminplan Gehalt“, „von Hand“. */
export function nettoQuelleText(q: NettoQuelle): string {
	if (q.art === 'actual-buchung') {
		const [, m, t] = q.datum.split('-');
		return `aus Actual, Gutschrift vom ${t}.${m}.`;
	}
	return q.art === 'actual-terminplan' ? 'aus Actual, Terminplan Gehalt' : 'von Hand';
}
