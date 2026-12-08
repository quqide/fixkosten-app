/** Das Netto einer Person aus Eingabe, letztem Actual-Abruf und Zuordnung (Ä1). */
import { bestimmeNetto, gemeinschaftsNetto, type Netto } from '#lib/rechnung/netto.ts';
import type { Terminplan } from '#lib/rechnung/terminplan.ts';
import { actualEingerichtet } from './actual.ts';
import type { PersonId } from './db.ts';
import { ladeActualStand, ladePerson, ladeZuordnung, type Person } from './repo.ts';

interface NettoStand {
	terminplaene?: Pick<Terminplan, 'id' | 'betragCent' | 'beendet'>[];
	letzteGutschriften?: Record<string, { datum: string; betragCent: number }>;
}

/** Betrag des nicht beendeten Terminplans mit der Rolle Gehalt, als positiver Betrag, oder null. */
function gehaltsplanCent(person: PersonId, stand: NettoStand | null): number | null {
	const id = ladeZuordnung(person).find((z) => z.rolle === 'gehalt')?.terminplan;
	const plan = id ? stand?.terminplaene?.find((t) => t.id === id && !t.beendet) : undefined;
	// Terminpläne sind als Ausgabe gespeichert: eine Gutschrift ist dort negativ.
	return plan && plan.betragCent < 0 ? -plan.betragCent : null;
}

/**
 * Netto für alles außer dem Gemeinschaftsanteil (`netto`) und für den Gemeinschaftsanteil
 * (`gemeinschaft`). Ohne eingerichtetes Actual oder ohne gewähltes Konto zählt ein alter Abruf nicht:
 * beides ist dann die Eingabe.
 */
export function nettoVon(
	id: PersonId,
	stichtag: string,
	p: Person = ladePerson(id)
): { netto: Netto; gemeinschaft: Netto; actual: boolean } {
	const actual = actualEingerichtet(id) && !!p.actualKontoId;
	const stand = actual ? (ladeActualStand<NettoStand>(id)?.daten ?? null) : null;
	const kategorie = p.actualGehaltKategorie;
	const eingaben = {
		eingabeCent: p.nettoCent,
		actual,
		gutschrift: kategorie ? (stand?.letzteGutschriften?.[kategorie] ?? null) : null,
		gehaltsplanCent: actual ? gehaltsplanCent(id, stand) : null,
		stichtag
	};
	return { netto: bestimmeNetto(eingaben), gemeinschaft: gemeinschaftsNetto(eingaben), actual };
}
