import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Seite from './+page.svelte';

vi.mock('$app/forms', () => ({ enhance: () => ({ destroy: () => {} }) }));

let app: ReturnType<typeof mount> | undefined;
afterEach(() => {
	if (app) unmount(app);
	app = undefined;
	document.body.innerHTML = '';
});

const person = { id: 'a', name: 'Stephan', modus: 1, actualKontoId: 'k1', actualKontoName: 'Gehaltskonto', actualGehaltKategorie: null };
const daten = (x: Record<string, unknown>) => ({
	actual: true,
	actualKonten: Promise.resolve({ konten: [{ id: 'k1', name: 'Gehaltskonto' }] }),
	zuordnung: null,
	vorlagen: null,
	warnungen: [],
	ausgeblendet: [],
	person,
	...x
});
const zeige = (data: unknown, form: unknown = undefined) => {
	app = mount(Seite, { target: document.body, props: { data, form, params: {} } as never });
	flushSync();
};

describe('Seite Actual', () => {
	it('ohne Einrichtung nur Erklärung und Anleitung, keine Bedienelemente', () => {
		zeige(daten({ actual: false, actualKonten: null, person: { ...person, actualKontoId: null } }));
		expect(document.querySelector('#status-titel')!.textContent).toBe('Nicht eingerichtet');
		expect(document.body.textContent).toContain('So richtest du es ein');
		expect(document.querySelectorAll('form, select')).toHaveLength(0);
		expect([...document.querySelectorAll('button')]).toHaveLength(0);
	});

	it('verbunden: Statuskopf mit Abrufen und allen Bereichen', () => {
		zeige(daten({ warnungen: [{ stufe: 'warnung', art: 'x', text: 'Etwas fehlt', tun: 'In Actual nachtragen' }] }));
		expect(document.querySelector('#status-titel')!.textContent).toBe('Verbunden');
		expect(document.querySelector('.status p')!.textContent).toContain('1 Warnung');
		expect(document.querySelector('form[action="?/actualAbruf"] button')!.textContent).toBe('Abrufen');
		const bereiche = [...document.querySelectorAll('details.bereich > summary strong')].map((s) => s.textContent);
		expect(bereiche).toEqual(['Konto und Gehaltskategorie', 'Prüfung der Einrichtung', 'Vorlagen für dein Budget']);
		expect(document.body.textContent).toContain('Etwas fehlt');
	});

	it('nach fehlgeschlagenem Abruf steht die Meldung im Statuskopf', () => {
		zeige(daten({}), { bereich: 'actual', fehler: { actual: 'Actual ist nicht erreichbar.' } });
		expect(document.querySelector('#status-titel')!.textContent).toBe('Abruf fehlgeschlagen');
		expect(document.querySelector('.status p')!.textContent).toBe('Actual ist nicht erreichbar.');
	});
});
