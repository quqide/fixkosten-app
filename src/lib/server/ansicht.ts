import {
	berechneGemeinschaftAnsicht,
	berechnePersonAnsicht,
	berechneRueckstellungen,
	type GemeinschaftEingaben,
	type RueckstellungEingabe
} from '#lib/rechnung/ansicht.ts';
import { heute } from '#lib/rechnung/datum.ts';
import { berechneFixkosten } from '#lib/rechnung/fixkosten.ts';
import { nettoQuelleText } from '#lib/rechnung/netto.ts';
import { eur } from '#lib/format.ts';
import { actualEingerichtet } from './actual.ts';
import type { PersonId } from './db.ts';
import { nettoVon } from './netto.ts';
import {
	ladeAuftraege,
	ladeGemeinschaft,
	ladePerson,
	ladePersonen,
	ladePosten,
	ladeActualStand,
	ladeRueckstellungen,
	type GemeinschaftEintrag,
	type PostenEintrag,
	type RueckstellungEintrag
} from './repo.ts';

export const anderePerson = (id: PersonId): PersonId => (id === 'a' ? 'b' : 'a');

/** Alles, was die Rechnung des Gemeinschaftskontos braucht. */
/**
 * Alles, was die Rechnung des Gemeinschaftskontos braucht. Das Netto je Person ist das für den
 * Gemeinschaftsanteil: Gehalts-Terminplan aus Actual, sonst die Eingabe (Ä1, Entscheidung F3).
 */
export function ladeGemeinschaftEingaben(stichtag: string = heute()) {
	const [a, b] = ladePersonen();
	const na = nettoVon('a', stichtag, a);
	const nb = nettoVon('b', stichtag, b);
	const eingaben: GemeinschaftEingaben<GemeinschaftEintrag, PostenEintrag> = {
		konto: ladeGemeinschaft(),
		posten: ladePosten('gemeinsam'),
		personen: [
			{ name: a.name, nettoCent: na.gemeinschaft.nettoCent },
			{ name: b.name, nettoCent: nb.gemeinschaft.nettoCent }
		]
	};
	/** Womit der Anteil je Person (a, b) berechnet ist; ohne Actual kein Hinweis, wie vorher. */
	const anteilHinweise = [anteilHinweis(na), anteilHinweis(nb)] as [string | null, string | null];
	return { ...eingaben, anteilHinweise };
}

function anteilHinweis(n: ReturnType<typeof nettoVon>): string | null {
	if (!n.actual) return null;
	const laut = n.gemeinschaft.quelle.art === 'actual-terminplan' ? 'Terminplan' : 'Eingabe';
	return `berechnet mit dem Gehalt laut ${laut} (${eur(n.gemeinschaft.nettoCent)})`;
}

export function gemeinschaftAnsicht(stichtag: string) {
	const eingaben = ladeGemeinschaftEingaben(stichtag);
	return { ...berechneGemeinschaftAnsicht(eingaben, stichtag), anteilHinweise: eingaben.anteilHinweise };
}

/** Jeder Posten mit seiner berechneten Zeile und den Zeilen seiner Beteiligungen. */
export function postenMitZeilen<P extends PostenEintrag>(posten: P[], stichtag: string, ueberweisungstag: number) {
	return posten.map((p) => {
		const [haupt, ...beteiligungen] = berechneFixkosten([p], { stichtag, ueberweisungstag }).zeilen;
		return { posten: p, zeile: haupt, beteiligungen };
	});
}

interface ActualSalden {
	kategorieSalden?: Record<string, number>;
	kategorien?: { id: string; name: string }[];
}

/** Warum der Stand aus Actual fehlt, oder null, wenn er da ist (oder keiner gebraucht wird). */
function fehlenderStand(r: RueckstellungEintrag, actual: boolean, stand: ActualSalden | null): string | null {
	if (r.art === 'fest' || !r.actualKategorie || stand?.kategorieSalden?.[r.actualKategorie] != null) return null;
	if (!actual) return 'Actual ist nicht eingerichtet, daher fehlt der Stand aus der Kategorie.';
	if (!stand) return 'Noch kein Abruf aus Actual, daher fehlt der Stand aus der Kategorie.';
	const name = stand.kategorien?.find((k) => k.id === r.actualKategorie)?.name;
	return name ? `Kategorie „${name}“ in Actual nicht gefunden.` : 'Kategorie in Actual nicht gefunden.';
}

/**
 * Rückstellungen einer Person mit ihrem Stand: aus Actual (nur wenn es eingerichtet ist), sonst von Hand.
 */
export function ladeRueckstellungsEingaben(id: PersonId) {
	const actual = actualEingerichtet(id);
	const stand = actual ? (ladeActualStand<ActualSalden>(id)?.daten ?? null) : null;
	return ladeRueckstellungen(id).map((r) => {
		const ausActual = r.actualKategorie ? (stand?.kategorieSalden?.[r.actualKategorie] ?? null) : null;
		const standCent = r.actualKategorie ? ausActual : r.standCent;
		return {
			eintrag: r,
			standCent,
			standQuelle: ausActual != null ? ('actual' as const) : standCent != null ? ('hand' as const) : null,
			hinweis: fehlenderStand(r, actual, stand)
		} satisfies RueckstellungEingabe<RueckstellungEintrag>;
	});
}

/** Stand und Monatsrate je Rückstellung einer Person. Übersicht und Einstellungen rechnen beide hiermit. */
export function rueckstellungenMitStand(id: PersonId, stichtag: string) {
	return berechneRueckstellungen(ladeRueckstellungsEingaben(id), personMitNetto(id, stichtag).person, stichtag);
}

/** Die Person mit dem Netto, mit dem die App rechnet (aus Actual oder von Hand), und dessen Quelle. */
export function personMitNetto(id: PersonId, stichtag: string) {
	const p = ladePerson(id);
	const { netto, actual } = nettoVon(id, stichtag, p);
	return {
		person: { ...p, nettoCent: netto.nettoCent, nettoEingabeCent: p.nettoCent },
		nettoQuelle: netto.quelle,
		/** Halbsatz zur Quelle; ohne Actual keiner, die Anzeige bleibt dann wie vorher. */
		nettoHinweis: actual ? nettoQuelleText(netto.quelle) : null
	};
}

/** Alle Eingaben der Personenansicht: Person, Posten, Rückstellungen mit Stand, Gemeinschaftskonto, Daueraufträge. */
export function ladePersonEingaben(id: PersonId, stichtag: string = heute()) {
	const { person, nettoQuelle, nettoHinweis } = personMitNetto(id, stichtag);
	return {
		id,
		person,
		nettoQuelle,
		nettoHinweis,
		posten: ladePosten(id),
		rueckstellungen: ladeRueckstellungsEingaben(id),
		gemeinschaft: ladeGemeinschaftEingaben(stichtag),
		auftraege: ladeAuftraege(id)
	};
}

export function personAnsicht(id: PersonId, stichtag: string) {
	const eingaben = ladePersonEingaben(id, stichtag);
	return {
		...berechnePersonAnsicht(eingaben, stichtag),
		actual: actualEingerichtet(id),
		nettoQuelle: eingaben.nettoQuelle,
		nettoHinweis: eingaben.nettoHinweis
	};
}
