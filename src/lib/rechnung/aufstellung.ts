import { aufEuroAufrunden } from './fixkosten';
import { runde, rundungText, type Rundung } from './rundung';

/**
 * 1: Fixkosten gehen direkt vom Gehaltskonto ab, aufs Spaßkonto geht ein fester Betrag.
 * 2: Fixkosten laufen über ein eigenes Fixkosten-Konto, der Rest auf dem Gehaltskonto ist Spaß.
 */
export type Kontenmodus = 1 | 2;

export interface Rueckstellung {
	name: string;
	betragCent: number;
	zielkonto?: string | null;
}

/** Woraus sich ein Dauerauftrag zusammensetzt. */
export type Baustein =
	| { typ: 'fest'; betragCent: number }
	/** Prozent vom Netto, z. B. der ETF-Sparplan. */
	| { typ: 'prozent'; prozent: number }
	/** Der eigene Anteil am Gemeinschaftskonto. */
	| { typ: 'gemeinschaft' }
	/** Alle Rücklagen mit diesem Ziel (Konto oder WKN). */
	| { typ: 'ruecklagen'; ziel: string }
	/** Die Monatsrate fürs Fixkosten-Konto, auf volle Euro aufgerundet. */
	| { typ: 'fixkosten' }
	/** Was nach allen anderen Aufträgen (und in Modus 1 den Fixkosten) übrig bleibt. */
	| { typ: 'rest' }
	/**
	 * Der Betrag des Terminplans in Actual, der diesem Auftrag zugeordnet ist (Ä2). Ersetzt alle
	 * anderen Teile; die ergeben dann nur das „Soll laut App“.
	 */
	| { typ: 'terminplan' };

export interface AuftragKonfig {
	name: string;
	zielkonto: string;
	bausteine: Baustein[];
	rundung?: Rundung | null;
}

export interface AufstellungEingaben {
	modus: Kontenmodus;
	nettoCent: number;
	auftraege: AuftragKonfig[];
	rueckstellungen: Rueckstellung[];
	/** Eigener Anteil am Gemeinschaftskonto. */
	gemeinschaftCent: number;
	/** Summe der monatlichen Fixkosten-Beträge (ungerundet). */
	fixkostenMonatlichCent: number;
	/**
	 * Aktive Terminpläne aus Actual je Auftrag (Schlüssel: Name des Auftrags, klein geschrieben).
	 * Nur für eine Person mit Actual; fehlt sonst.
	 */
	terminplaene?: Record<string, AuftragsPlan>;
}

/** Was ein Auftrag mit dem Teil „aus Terminplan“ aus Actual bekommt. */
export interface AuftragsPlan {
	/** Name des Terminplans in Actual. */
	name: string;
	betragCent: number;
}

export interface Dauerauftrag {
	name: string;
	zielkonto: string;
	betragCent: number;
	/** Nur bei Aufträgen mit dem Teil „aus Terminplan“: der zugeordnete Plan, oder null (pausiert). */
	terminplan?: AuftragsPlan | null;
	/**
	 * Nur bei Aufträgen mit dem Teil „aus Terminplan“: was die übrigen Teile ergeben („Soll laut App“),
	 * oder null, wenn der Auftrag nur aus dem Terminplan besteht.
	 */
	sollCent?: number | null;
}

/** Schlüssel für `terminplaene`: Auftragsnamen sind ohne Groß- und Kleinschreibung eindeutig. */
export const planSchluessel = (name: string) => name.trim().toLocaleLowerCase('de-DE');

/** Die Monatsaufstellung in Stufen (Ä2): Netto − Fixkosten − Gemeinschaft − Sparen − Spaß = frei. */
export interface Stufen {
	nettoCent: number;
	fixkostenCent: number;
	gemeinschaftCent: number;
	/** Alle übrigen Aufträge (außer Fixkosten-Rate, Gemeinschaftskonto und Spaßkonto). */
	sparen: { name: string; betragCent: number }[];
	/** Der Spaßkonto-Auftrag, oder null, wenn es keinen gibt. */
	spass: { name: string; betragCent: number } | null;
	freiCent: number;
}

export interface Monatsaufstellung {
	/** Was im Monat für Fixkosten eingeplant ist. */
	fixkostenCent: number;
	/** Frei verfügbar: der Rest-Auftrag (Spaßkonto) oder was auf dem Gehaltskonto frei bleibt. */
	spassCent: number;
	/** Bleibt nach den Daueraufträgen auf dem Gehaltskonto. */
	verbleibtAufGehaltskontoCent: number;
	/** Netto − alle Daueraufträge − in Modus 1 die Fixkosten (ungerundet). Keine Überweisung. */
	freiCent: number;
	stufen: Stufen;
	dauerauftraege: Dauerauftrag[];
	warnungen: string[];
}

export const STANDARD_REST_RUNDUNG: Rundung = { schritt: 100, richtung: 'ab' };
const ETF_RUNDUNG: Rundung = { schritt: 100, richtung: 'kaufm' };

const istRest = (a: AuftragKonfig) => a.bausteine.some((b) => b.typ === 'rest');
export const hatTerminplanTeil = (a: Pick<AuftragKonfig, 'bausteine'>) => a.bausteine.some((b) => b.typ === 'terminplan');
const gleicherName = (a: string, b: string) => planSchluessel(a) === planSchluessel(b);
/** Ziel der Rücklage. Die Aufrufer setzen zielkonto schon mit zielVon (WKN vor Konto) aus rueckstellung.ts. */
const ziel = (r: Rueckstellung) => (r.zielkonto ?? '').trim();
/** Ziele vergleichen ohne Rücksicht auf Groß- und Kleinschreibung, z. B. WKN „a0rpwh“ und „A0RPWH“. */
const gleichesZiel = (a: string, b: string) => a.trim().toLocaleUpperCase('de-DE') === b.trim().toLocaleUpperCase('de-DE');

/**
 * Macht Auftragsnamen eindeutig (ohne Rücksicht auf Groß- und Kleinschreibung), indem spätere
 * Doppel einen Zusatz wie „(2)“ bekommen. Terminpläne werden über den Namen zugeordnet.
 */
export function eindeutigeNamen<T extends { name: string }>(liste: T[]): T[] {
	const vergeben = new Set<string>();
	const schluessel = (n: string) => n.trim().toLocaleLowerCase('de-DE');
	return liste.map((a) => {
		let name = a.name.trim();
		if (!name) return a;
		for (let n = 2; vergeben.has(schluessel(name)); n++) name = `${a.name.trim()} (${n})`;
		vergeben.add(schluessel(name));
		return name === a.name ? a : { ...a, name };
	});
}

/** Ein Name, den es in der Liste noch nicht gibt: „Fixkosten“, sonst „Fixkosten (2)“ usw. */
function freierName(name: string, liste: { name: string }[]): string {
	const vergeben = new Set(liste.map((a) => a.name.trim().toLocaleLowerCase('de-DE')));
	let kandidat = name;
	for (let n = 2; vergeben.has(kandidat.toLocaleLowerCase('de-DE')); n++) kandidat = `${name} (${n})`;
	return kandidat;
}

/**
 * Passt die Daueraufträge an ein neues Kontenmodell an: Modell 2 braucht die Fixkosten-Rate,
 * Modell 1 keine Rate, aber einen Rest fürs Spaßkonto. Bestehende Namen bleiben, nur neue
 * Aufträge bekommen bei Bedarf einen Zusatz wie „(2)“.
 */
export function auftraegeFuerModus(auftraege: AuftragKonfig[], modus: Kontenmodus): AuftragKonfig[] {
	const hatRate = (a: AuftragKonfig) => a.bausteine.some((b) => b.typ === 'fixkosten');
	let liste = auftraege;
	if (modus === 2 && !liste.some(hatRate)) {
		liste = [{ name: freierName('Fixkosten', liste), zielkonto: 'Fixkosten-Konto', bausteine: [{ typ: 'fixkosten' }] }, ...liste];
	}
	if (modus === 1) {
		liste = liste.map((a) => ({ ...a, bausteine: a.bausteine.filter((b) => b.typ !== 'fixkosten') })).filter((a) => a.bausteine.length);
		if (!liste.some((a) => a.bausteine.some((b) => b.typ === 'rest'))) {
			liste = [...liste, { name: freierName('Spaßkonto', liste), zielkonto: 'Spaßkonto', bausteine: [{ typ: 'rest' }], rundung: STANDARD_REST_RUNDUNG }];
		}
	}
	return liste;
}

/** Die Daueraufträge, wie sie die App ohne eigene Einrichtung anlegt. */
export function standardAuftraege(
	modus: Kontenmodus,
	etfProzent: number,
	rueckstellungen: Rueckstellung[]
): AuftragKonfig[] {
	const liste: AuftragKonfig[] = [];
	if (modus === 2) liste.push({ name: 'Fixkosten', zielkonto: 'Fixkosten-Konto', bausteine: [{ typ: 'fixkosten' }] });
	liste.push({ name: 'ETF-Sparplan', zielkonto: 'Depot', bausteine: [{ typ: 'prozent', prozent: etfProzent }], rundung: ETF_RUNDUNG });
	const ziele = new Map<string, Rueckstellung[]>();
	for (const r of rueckstellungen) {
		const schluessel = ziel(r).toLocaleUpperCase('de-DE');
		ziele.set(schluessel, [...(ziele.get(schluessel) ?? []), r]);
	}
	for (const liste_ of ziele.values()) {
		const z = ziel(liste_[0]);
		liste.push({
			name: liste_.length === 1 ? liste_[0].name : `Rücklagen ${z}`.trim(),
			zielkonto: z,
			bausteine: [{ typ: 'ruecklagen', ziel: z }]
		});
	}
	liste.push({ name: 'Gemeinschaftskonto', zielkonto: 'Gemeinschaftskonto', bausteine: [{ typ: 'gemeinschaft' }] });
	if (modus === 1) {
		liste.push({ name: 'Spaßkonto', zielkonto: 'Spaßkonto', bausteine: [{ typ: 'rest' }], rundung: STANDARD_REST_RUNDUNG });
	}
	// Eine Rücklage kann z. B. „Spaßkonto“ heißen.
	return eindeutigeNamen(liste);
}

export function bausteinWert(b: Baustein, e: AufstellungEingaben): number {
	switch (b.typ) {
		case 'fest':
			return b.betragCent;
		case 'prozent':
			return (e.nettoCent * b.prozent) / 100;
		case 'gemeinschaft':
			return e.gemeinschaftCent;
		case 'ruecklagen':
			return e.rueckstellungen.filter((r) => gleichesZiel(ziel(r), b.ziel)).reduce((s, r) => s + r.betragCent, 0);
		case 'fixkosten':
			return aufEuroAufrunden(e.fixkostenMonatlichCent);
		case 'rest':
		case 'terminplan':
			return 0;
	}
}

export function berechneAufstellung(e: AufstellungEingaben): Monatsaufstellung {
	const warnungen: string[] = [];
	const betraege = new Map<AuftragKonfig, number>();
	const ausPlan = new Map<AuftragKonfig, Pick<Dauerauftrag, 'terminplan' | 'sollCent'>>();
	for (const a of e.auftraege) {
		if (istRest(a)) continue;
		const andere = a.bausteine.filter((b) => b.typ !== 'terminplan');
		const soll = Math.max(0, runde(andere.reduce((s, b) => s + bausteinWert(b, e), 0), a.rundung));
		if (hatTerminplanTeil(a)) {
			// Betrag aus Actual, ohne Rundung; ohne zugeordneten Plan ist der Auftrag pausiert.
			const plan = e.terminplaene?.[planSchluessel(a.name)] ?? null;
			betraege.set(a, plan ? Math.max(0, plan.betragCent) : 0);
			ausPlan.set(a, { terminplan: plan, sollCent: andere.length ? soll : null });
		} else betraege.set(a, soll);
	}
	const summeFest = [...betraege.values()].reduce((s, b) => s + b, 0);
	const fixkostenBleiben = e.modus === 1 ? e.fixkostenMonatlichCent : 0;
	const rest = e.nettoCent - summeFest - fixkostenBleiben;

	const restAuftraege = e.auftraege.filter(istRest);
	if (restAuftraege.length > 1) warnungen.push('Nur ein Dauerauftrag kann den Rest bekommen. Die weiteren bekommen nichts.');
	restAuftraege.forEach((a, i) => {
		betraege.set(a, i === 0 ? Math.max(0, runde(rest, a.rundung ?? STANDARD_REST_RUNDUNG)) : 0);
	});
	if (rest < 0) warnungen.push('Die Ausgaben sind höher als das Netto. Es bleibt nichts frei verfügbar.');

	const hatFixkostenRate = e.auftraege.some((a) => a.bausteine.some((b) => b.typ === 'fixkosten'));
	if (e.modus === 2 && !hatFixkostenRate) {
		warnungen.push('Im Modell „Eigenes Fixkosten-Konto“ fehlt der Dauerauftrag mit der Fixkosten-Rate.');
	}
	if (e.modus === 1 && hatFixkostenRate) {
		// Die Fixkosten bleiben in Modus 1 auf dem Gehaltskonto; eine Rate würde sie doppelt abziehen.
		warnungen.push(
			'Im Modell „Spaßkonto mit festem Betrag“ bleiben die Fixkosten auf dem Gehaltskonto. Der Dauerauftrag mit der Fixkosten-Rate zieht sie doppelt ab.'
		);
	}
	const abgedeckt = e.auftraege.flatMap((a) => a.bausteine.flatMap((b) => (b.typ === 'ruecklagen' ? [b.ziel] : [])));
	for (const r of e.rueckstellungen) {
		if (r.betragCent !== 0 && !abgedeckt.some((z) => gleichesZiel(z, ziel(r)))) {
			warnungen.push(`Die Rücklage „${r.name}“ (Ziel ${ziel(r) || 'ohne Konto'}) überweist kein Dauerauftrag.`);
		}
	}

	const dauerauftraege: Dauerauftrag[] = e.auftraege.map((a) => ({
		name: a.name,
		zielkonto: a.zielkonto,
		betragCent: betraege.get(a) ?? 0,
		...ausPlan.get(a)
	}));
	const summe = dauerauftraege.reduce((s, d) => s + d.betragCent, 0);
	const verbleibt = e.nettoCent - summe;
	const frei = verbleibt - fixkostenBleiben;

	// Spaßkonto: der Auftrag mit diesem Zielkonto, sonst der Rest-Auftrag, sonst was frei bleibt.
	const spassIndex = (() => {
		const i = e.auftraege.findIndex((a) => gleicherName(a.zielkonto, 'Spaßkonto'));
		return i >= 0 ? i : restAuftraege.length ? e.auftraege.indexOf(restAuftraege[0]) : -1;
	})();
	const istRate = (a: AuftragKonfig) => a.bausteine.some((b) => b.typ === 'fixkosten');
	const istGemeinschaft = (a: AuftragKonfig) =>
		a.bausteine.some((b) => b.typ === 'gemeinschaft') || gleicherName(a.zielkonto, 'Gemeinschaftskonto');
	const summeVon = (f: (a: AuftragKonfig, i: number) => boolean) =>
		e.auftraege.reduce((s, a, i) => s + (f(a, i) && i !== spassIndex ? dauerauftraege[i].betragCent : 0), 0);
	const stufen: Stufen = {
		nettoCent: e.nettoCent,
		fixkostenCent: fixkostenBleiben + summeVon(istRate),
		gemeinschaftCent: summeVon((a) => !istRate(a) && istGemeinschaft(a)),
		sparen: dauerauftraege.filter((_, i) => i !== spassIndex && !istRate(e.auftraege[i]) && !istGemeinschaft(e.auftraege[i])).map((d) => ({ name: d.name, betragCent: d.betragCent })),
		spass: spassIndex >= 0 ? { name: dauerauftraege[spassIndex].name, betragCent: dauerauftraege[spassIndex].betragCent } : null,
		freiCent: frei
	};
	return {
		fixkostenCent: e.modus === 2 ? aufEuroAufrunden(e.fixkostenMonatlichCent) : e.fixkostenMonatlichCent,
		spassCent: spassIndex >= 0 ? dauerauftraege[spassIndex].betragCent : Math.max(0, frei),
		verbleibtAufGehaltskontoCent: verbleibt,
		freiCent: frei,
		stufen,
		dauerauftraege,
		warnungen
	};
}

/** Kurzbeschreibung eines Dauerauftrags für die Oberfläche, z. B. „20 % vom Netto, auf 10 € aufgerundet“. */
export function beschreibeAuftrag(a: AuftragKonfig): string {
	const teile = a.bausteine.map((b) => {
		switch (b.typ) {
			case 'fest':
				return `${(b.betragCent / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })} fest`;
			case 'prozent':
				return `${b.prozent.toLocaleString('de-DE')} % vom Netto`;
			case 'gemeinschaft':
				return 'dein Anteil am Gemeinschaftskonto';
			case 'ruecklagen':
				return b.ziel ? `Rücklagen mit Ziel ${b.ziel}` : 'Rücklagen ohne Ziel';
			case 'fixkosten':
				return 'Rate für deine Fixkosten';
			case 'rest':
				return 'was übrig bleibt';
			case 'terminplan':
				return 'Betrag aus Actual';
		}
	});
	const rundung = a.rundung && a.rundung.schritt > 1 ? `, ${rundungText(a.rundung)}` : '';
	return teile.join(' + ') + rundung;
}
