/**
 * Status der Actual-Anbindung für den Statuskopf auf /einstellungen/actual und
 * den Halbsatz in der Liste der Einstellungen.
 */

export type ActualZustand = 'nicht-eingerichtet' | 'kein-konto' | 'verbunden' | 'fehler';

export interface ActualStatusEingaben {
	/** Zugangsdaten für die Person per Umgebungsvariablen gesetzt. */
	eingerichtet: boolean;
	/** In der App ein Konto aus Actual gewählt. */
	kontoGewaehlt: boolean;
	/** Zeitpunkt des letzten erfolgreichen Abrufs (ISO), sonst null. */
	letzterAbruf: string | null;
	/** Fehlermeldung des gerade fehlgeschlagenen Abrufs, sonst null. */
	fehler?: string | null;
	/** Offene Meldungen der Prüfung (ohne ausgeblendete). */
	meldungen: { stufe: 'warnung' | 'hinweis' }[];
	/** Jetzt, für „vor …“. */
	jetzt: Date;
}

export interface ActualStatus {
	zustand: ActualZustand;
	titel: string;
	/** Zweite Zeile im Statuskopf: Zeitpunkt, Anzahl oder Fehlermeldung. */
	zeile: string;
	/** Kurzfassung für die Zeile „Actual“ in den Einstellungen. */
	halbsatz: string;
	warnungen: number;
	hinweise: number;
}

/** „vor 5 Minuten“, „vor 2 Stunden“, „gestern“, „vor 3 Tagen“. */
export function vorZeit(iso: string, jetzt: Date): string {
	const minuten = Math.max(0, Math.floor((jetzt.getTime() - new Date(iso).getTime()) / 60000));
	if (minuten < 1) return 'gerade eben';
	if (minuten < 60) return minuten === 1 ? 'vor einer Minute' : `vor ${minuten} Minuten`;
	const stunden = Math.floor(minuten / 60);
	if (stunden < 24) return stunden === 1 ? 'vor einer Stunde' : `vor ${stunden} Stunden`;
	const tage = Math.floor(stunden / 24);
	return tage === 1 ? 'gestern' : `vor ${tage} Tagen`;
}

const anzahl = (n: number, eins: string, mehr: string) => (n === 1 ? `1 ${eins}` : `${n} ${mehr}`);

export function actualStatus(e: ActualStatusEingaben): ActualStatus {
	const warnungen = e.meldungen.filter((m) => m.stufe === 'warnung').length;
	const hinweise = e.meldungen.length - warnungen;
	const basis = { warnungen, hinweise };
	if (!e.eingerichtet) {
		return { ...basis, zustand: 'nicht-eingerichtet', titel: 'Nicht eingerichtet', zeile: 'Die App läuft auch ohne Actual.', halbsatz: 'Nicht eingerichtet' };
	}
	if (!e.kontoGewaehlt) {
		const zeile = 'Wähl unten das Konto, dessen Stand die Übersicht zeigt.';
		return { ...basis, zustand: 'kein-konto', titel: 'Noch kein Konto gewählt', zeile, halbsatz: 'Eingerichtet, noch kein Konto gewählt' };
	}
	const zeit = e.letzterAbruf ? `Zuletzt abgerufen ${vorZeit(e.letzterAbruf, e.jetzt)}` : 'Noch nichts abgerufen';
	const teile = [warnungen && anzahl(warnungen, 'Warnung', 'Warnungen'), hinweise && anzahl(hinweise, 'Hinweis', 'Hinweise')].filter(Boolean);
	const offen = teile.length ? teile.join(', ') : 'keine offenen Hinweise';
	if (e.fehler) {
		return { ...basis, zustand: 'fehler', titel: 'Abruf fehlgeschlagen', zeile: e.fehler, halbsatz: 'Abruf fehlgeschlagen' };
	}
	return {
		...basis,
		zustand: 'verbunden',
		titel: 'Verbunden',
		zeile: `${zeit} · ${offen}`,
		halbsatz: teile.length ? `Verbunden · ${teile.join(', ')}` : `Verbunden · ${zeit.charAt(0).toLowerCase()}${zeit.slice(1)}`
	};
}
