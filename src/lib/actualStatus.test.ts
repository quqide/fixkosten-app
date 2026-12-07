import { describe, expect, it } from 'vitest';
import { actualStatus, vorZeit } from './actualStatus.ts';

const jetzt = new Date('2026-12-07T20:00:00Z');
const basis = { eingerichtet: true, kontoGewaehlt: true, letzterAbruf: '2026-12-07T18:00:00Z', meldungen: [], jetzt };

describe('Status der Actual-Anbindung', () => {
	it('nicht eingerichtet', () => {
		const s = actualStatus({ ...basis, eingerichtet: false, kontoGewaehlt: false, letzterAbruf: null });
		expect(s).toMatchObject({ zustand: 'nicht-eingerichtet', titel: 'Nicht eingerichtet', halbsatz: 'Nicht eingerichtet' });
	});

	it('eingerichtet, aber noch kein Konto gewählt', () => {
		expect(actualStatus({ ...basis, kontoGewaehlt: false })).toMatchObject({ zustand: 'kein-konto', halbsatz: 'Eingerichtet, noch kein Konto gewählt' });
	});

	it('verbunden mit Zeitpunkt und Anzahl der Warnungen und Hinweise', () => {
		const s = actualStatus({ ...basis, meldungen: [{ stufe: 'warnung' }, { stufe: 'hinweis' }, { stufe: 'hinweis' }] });
		expect(s).toMatchObject({ zustand: 'verbunden', titel: 'Verbunden', warnungen: 1, hinweise: 2 });
		expect(s.zeile).toBe('Zuletzt abgerufen vor 2 Stunden · 1 Warnung, 2 Hinweise');
		expect(s.halbsatz).toBe('Verbunden · 1 Warnung, 2 Hinweise');
	});

	it('verbunden ohne offene Punkte und ohne Abruf', () => {
		expect(actualStatus(basis)).toMatchObject({ zeile: 'Zuletzt abgerufen vor 2 Stunden · keine offenen Hinweise', halbsatz: 'Verbunden · zuletzt abgerufen vor 2 Stunden' });
		expect(actualStatus({ ...basis, letzterAbruf: null }).zeile).toBe('Noch nichts abgerufen · keine offenen Hinweise');
	});

	it('ein fehlgeschlagener Abruf zeigt die Meldung in Klartext', () => {
		const s = actualStatus({ ...basis, fehler: 'Actual ist nicht erreichbar. Läuft der Server?' });
		expect(s).toMatchObject({ zustand: 'fehler', titel: 'Abruf fehlgeschlagen', zeile: 'Actual ist nicht erreichbar. Läuft der Server?' });
	});

	it('„vor …“ in Minuten, Stunden und Tagen', () => {
		const vor = (min: number) => vorZeit(new Date(jetzt.getTime() - min * 60000).toISOString(), jetzt);
		expect([vor(0), vor(1), vor(45), vor(60), vor(300), vor(1500), vor(4 * 1440)]).toEqual([
			'gerade eben', 'vor einer Minute', 'vor 45 Minuten', 'vor einer Stunde', 'vor 5 Stunden', 'gestern', 'vor 4 Tagen'
		]);
	});
});
