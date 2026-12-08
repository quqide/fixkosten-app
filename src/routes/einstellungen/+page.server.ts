import { angemeldet } from '#lib/server/aktionen.ts';
import { actualEingerichtet } from '#lib/server/actual.ts';
import { warnungenFuer } from '#lib/server/actualAbgleich.ts';
import { ladeActualStand, ladePerson } from '#lib/server/repo.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const id = angemeldet(locals);
	return {
		person: ladePerson(id),
		actual: actualEingerichtet(id),
		// Für den Status-Halbsatz der Zeile „Actual“.
		letzterAbruf: ladeActualStand(id)?.zeit ?? null,
		meldungen: warnungenFuer(id).map((w) => ({ stufe: w.stufe }))
	};
};
