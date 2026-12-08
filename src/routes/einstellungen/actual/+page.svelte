<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import { actualStatus } from '#lib/actualStatus.ts';
	import { eur, intervallText } from '#lib/format.ts';
	import { kopiere } from '#lib/kopieren.ts';
	import { vorlagenText, type VorlagenGruppe } from '#lib/rechnung/vorlagen.ts';
	import { hinweisSchluessel, istAusblendbar } from '#lib/rechnung/terminplan.ts';
	import { mitRueckmeldung, zeigeToast } from '#lib/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const p = $derived(data.person);
	const fehler = $derived((form?.fehler ?? {}) as Record<string, string>);
	const fehlerIn = (bereich: string) => (form?.bereich === bereich ? fehler : {});
	const z = $derived(data.zuordnung);

	let laeuft = $state(false);
	const status = $derived(
		actualStatus({
			eingerichtet: data.actual,
			kontoGewaehlt: !!p.actualKontoId,
			letzterAbruf: z?.zeit ?? null,
			fehler: laeuft ? null : (fehlerIn('actual').actual ?? null),
			meldungen: data.warnungen,
			jetzt: new Date()
		})
	);

	const abrufen: SubmitFunction = () => {
		laeuft = true;
		return async ({ result, update }) => {
			laeuft = false;
			await update({ reset: false, invalidateAll: true });
			const daten = result.type === 'success' ? (result.data as { meldung?: string } | undefined) : undefined;
			if (daten?.meldung) zeigeToast(daten.meldung);
		};
	};

	function rhythmus(t: { rhythmus: { frequenz: string; intervall: number } | null }) {
		if (!t.rhythmus) return 'ohne Rhythmus';
		const n = t.rhythmus.intervall;
		if (t.rhythmus.frequenz === 'monthly') return intervallText(n);
		if (t.rhythmus.frequenz === 'yearly') return intervallText(12 * n);
		return t.rhythmus.frequenz === 'weekly' ? 'wöchentlich' : 'täglich';
	}

	async function kopiereVorlagen(g: VorlagenGruppe) {
		const ok = await kopiere(vorlagenText(g));
		zeigeToast(ok ? `Vorlagen für „${g.kategorie}“ kopiert.` : 'Kopieren ging nicht. Markier die Zeilen und kopier sie von Hand.');
	}

	const gehaltText = $derived.by(() => {
		if (!p.actualKontoId) return 'Noch kein Konto gewählt';
		const kat = z?.einnahmeKategorien.find((k) => k.id === p.actualGehaltKategorie);
		return `${p.actualKontoName ?? 'Konto gewählt'} · Gehalt ${kat ? `an Kategorie „${kat.name}“` : 'am Betrag'}`;
	});
	const zugeordnet = $derived(z ? z.terminplaene.filter((t) => t.rolle).length : 0);
</script>

<svelte:head><title>Actual · Fixkosten</title></svelte:head>

<a class="zurueck" href="/einstellungen"><span aria-hidden="true">‹</span> Einstellungen</a>
<h1>Actual</h1>
<p class="lead">Die App liest aus Actual Budget nur, sie ändert dort nichts.</p>

<section class="card status {status.zustand}" aria-labelledby="status-titel" aria-live="polite">
	<span class="punkt" aria-hidden="true"></span>
	<div class="status-text">
		<h2 id="status-titel">{laeuft ? 'Wird abgerufen …' : status.titel}</h2>
		<p>{status.zeile}</p>
	</div>
	{#if data.actual && p.actualKontoId}
		<form method="POST" action="?/actualAbruf" use:enhance={abrufen}>
			<button class="secondary" type="submit" disabled={laeuft}>{laeuft ? 'Lädt …' : 'Abrufen'}</button>
		</form>
	{/if}
</section>

{#if !data.actual}
	<div class="section">
		<div class="card">
			<div class="field">
				<p class="help-text">Wenn du Actual Budget nutzt, kann die App den Kontostand selbst abrufen und erkennen, ob Gehalt und Daueraufträge schon gebucht sind. Ohne Actual trägst du den Kontostand einfach auf der Übersicht ein.</p>
				<details class="einrichten" open>
					<summary>So richtest du es ein</summary>
					<p class="help-text">Trag in Dockge beim Stack diese Umgebungsvariablen ein und starte ihn neu. Für die zweite Person heißen sie ACTUAL_B_… statt ACTUAL_A_….</p>
					<pre>ACTUAL_{p.id.toUpperCase()}_URL=http://actual:5006
ACTUAL_{p.id.toUpperCase()}_PASSWORD=dein Actual-Passwort
ACTUAL_{p.id.toUpperCase()}_SYNC_ID=Sync-ID aus Actual (Einstellungen → Erweitert)</pre>
					<p class="help-text">Ist dein Budget Ende-zu-Ende-verschlüsselt, kommt noch ACTUAL_{p.id.toUpperCase()}_E2E_PASSWORD dazu.</p>
				</details>
			</div>
		</div>
	</div>
{:else}
	<details class="section bereich" open={!p.actualKontoId}>
		<summary><span class="kopf"><strong>Konto und Gehaltskategorie</strong><span>{gehaltText}</span></span></summary>
		<div class="card">
			<form class="field" method="POST" action="?/actualKonto" use:enhance={mitRueckmeldung()}>
				<label for="konto">Welches Konto zeigt die Übersicht?</label>
				{#await data.actualKonten}
					<span class="help">Konten werden aus Actual geladen …</span>
				{:then ergebnis}
					{#if ergebnis?.fehler}
						<span class="error">{ergebnis.fehler}</span>
					{:else}
						<select id="konto" name="konto" onchange={(e) => e.currentTarget.form?.requestSubmit()} aria-describedby="konto-h">
							<option value="" selected={!p.actualKontoId}>Keins, Kontostand von Hand eintragen</option>
							{#each ergebnis?.konten ?? [] as k (k.id)}
								<option value="{k.id}|{k.name}" selected={p.actualKontoId === k.id}>{k.name}</option>
							{/each}
						</select>
						<span class="help" id="konto-h">Wähl dein {p.modus === 1 ? 'Gehaltskonto' : 'Fixkosten-Konto'}. Die App liest nur, sie ändert nichts in Actual.</span>
						<noscript><button class="secondary" type="submit">Übernehmen</button></noscript>
					{/if}
				{/await}
			</form>
			{#if p.actualKontoId && z}
					<form class="field" method="POST" action="?/gehaltKategorie" use:enhance={mitRueckmeldung()}>
						<label for="gehalt">Woran erkennt die App dein Gehalt?</label>
						<select id="gehalt" name="kategorie" onchange={(e) => e.currentTarget.form?.requestSubmit()} aria-describedby="gehalt-h">
							<option value="" selected={!p.actualGehaltKategorie}>Am Betrag (ab 70 % vom Netto)</option>
							{#each z.einnahmeKategorien as k (k.id)}
								<option value={k.id} selected={p.actualGehaltKategorie === k.id}>Kategorie „{k.name}“</option>
							{/each}
						</select>
						<span class="help" id="gehalt-h">Mit Kategorie zählen große Umbuchungen nicht als Gehalt.</span>
						<noscript><button class="secondary" type="submit">Übernehmen</button></noscript>
					</form>
			{/if}
		</div>
	</details>

	<details class="section bereich" open={data.warnungen.length > 0}>
		<summary><span class="kopf"><strong>Prüfung der Einrichtung</strong><span>{data.warnungen.length ? `${data.warnungen.length} ${data.warnungen.length === 1 ? 'Punkt' : 'Punkte'} offen` : 'Alles in Ordnung'}</span></span></summary>
		{#if data.warnungen.length}
		<div class="card"><ul class="rows">
			{#each data.warnungen as w, i (i)}
				<li><div class="row warnung">
					<span class="stufe {w.stufe}" role="img" aria-label={w.stufe === 'warnung' ? 'Warnung' : 'Hinweis'}>{w.stufe === 'warnung' ? '!' : 'i'}</span>
					<span class="main"><span class="title">{w.text}</span><span class="detail">{w.tun}</span>
						{#if istAusblendbar(w)}
							<form method="POST" action="?/ausblenden" use:enhance={mitRueckmeldung()}>
								<button type="submit" class="textlink" name="hinweis" value={hinweisSchluessel(w.terminplanId!, w.art)}>Nicht mehr anzeigen</button>
							</form>
						{/if}
					</span>
				</div></li>
			{/each}
		</ul></div>
		<p class="note">Die App ändert nichts in Actual. Nach einer Korrektur dort einfach neu abrufen.</p>
		{:else}
			<p class="note">Keine Warnungen oder Hinweise.{z ? '' : ' Nach dem ersten Abruf prüft die App die Einrichtung.'}</p>
		{/if}
	</details>

	{#if z && z.terminplaene.length}
		<details class="section bereich">
			<summary><span class="kopf"><strong>Terminpläne zuordnen</strong><span>{z.terminplaene.length} Terminpläne, {zugeordnet === z.terminplaene.length ? 'alle zugeordnet' : `${z.terminplaene.length - zugeordnet} neu`}</span></span></summary>
		<form method="POST" action="?/zuordnung" use:enhance={mitRueckmeldung()}>
			<div class="card">
				<ul class="rows">
					{#each z.terminplaene as t (t.id)}
						{@const wahl = t.wahl}
						<li><div class="row zuordnung">
							<span class="main">
								<span class="title">{t.name}{#if !t.rolle}<span class="neu">neu</span>{/if}</span>
								<span class="detail">{eur(t.betragCent)} · {rhythmus(t)}{t.kontoId !== p.actualKontoId ? ` · ${t.kontoName}` : ''}{t.umbuchung ? ' · Umbuchung' : ''}</span>
							</span>
							<select name="rolle_{t.id}" aria-label="Rolle von {t.name}">
								<option value="fixkosten" selected={wahl === 'fixkosten'}>Fixkosten</option>
								{#each z.freiePosten as fp (fp.id)}
									<option value="fixkosten:{fp.id}" selected={wahl === `fixkosten:${fp.id}`}>Fixkosten, verknüpft mit „{fp.name}“</option>
								{/each}
								{#each z.dauerauftraege as d (d)}
									<option value="dauerauftrag:{d}" selected={wahl === `dauerauftrag:${d}`}>Dauerauftrag {d}</option>
								{/each}
								{#if t.betragCent < 0 || wahl === 'gehalt'}
									<option value="gehalt" selected={wahl === 'gehalt'}>Gehalt</option>
								{/if}
								<option value="ignorieren" selected={wahl === 'ignorieren'}>Nicht berücksichtigen</option>
							</select>
						</div></li>
					{/each}
				</ul>
				<div class="field"><button class="primary" type="submit">Zuordnung speichern</button></div>
			</div>
			<p class="note">Fixkosten übernimmt die App mit Name, Betrag und Rhythmus aus Actual. Von Hand angelegte Posten mit gleichem Namen werden vorgeschlagen, damit nichts doppelt entsteht. Den Terminplan „Gehalt“ (höchstens einer) nimmt die App als Netto, wenn in den letzten 35 Tagen keine Gutschrift kam, und immer für den Anteil am Gemeinschaftskonto.</p>
		</form>
		</details>
	{/if}

	<details class="section bereich">
		<summary><span class="kopf"><strong>Vorlagen für dein Budget</strong><span>Zeilen für die Kategorie-Notizen zum Kopieren</span></span></summary>
		<div class="card">
			<div class="field">
				<p class="help-text">Kopier diese Zeilen in die Notiz der jeweiligen Kategorie in Actual. Dann budgetiert Actual dieselben Raten wie die App. Die App selbst schreibt nichts in Actual.</p>
				<p class="help-text">Vorlagen sind in Actual noch eine experimentelle Funktion: Schalte sie dort unter Einstellungen → Experimentelle Funktionen ein und wähl danach im Budget „Vorlagen anwenden“. Die Namen der Terminpläne müssen exakt stimmen, deshalb übernimmt die App sie unverändert.</p>
			</div>
			{#if !data.vorlagen}
				<div class="field"><span class="help">Noch kein Abruf aus Actual. Nach dem ersten Abruf stehen hier die Vorlagen.</span></div>
			{:else if !data.vorlagen.gruppen.length && !data.vorlagen.ohneKategorie.length && !data.vorlagen.ohneName.length}
				<div class="field"><span class="help">Noch nichts zu kopieren: Ordne Terminpläne als Fixkosten zu oder verknüpf eine Rücklage mit einer Kategorie.</span></div>
			{:else}
				{#each data.vorlagen.gruppen as g (g.kategorieId)}
					<div class="field vorlage">
						<div class="vorlage-kopf">
							<span class="label">{g.kategorie}</span>
							<button type="button" class="secondary" onclick={() => kopiereVorlagen(g)}>Kopieren</button>
						</div>
						<pre>{vorlagenText(g)}</pre>
						<span class="help">{g.zeilen.map((z) => z.quelle).join(', ')}</span>
					</div>
				{/each}
				{#if data.vorlagen.ohneKategorie.length}
					<div class="field">
						<span class="label">Ohne Kategorie, erst in Actual zuordnen</span>
						<span class="help">{data.vorlagen.ohneKategorie.map((n) => `„${n}“`).join(', ')}: Diese Terminpläne haben in Actual keine Kategorie. Ordne sie dort zu und ruf neu ab.</span>
					</div>
				{/if}
				{#if data.vorlagen.ohneName.length}
					<div class="field">
						<span class="label">Ohne Namen, erst in Actual benennen</span>
						<span class="help">{data.vorlagen.ohneName.map((n) => `„${n}“`).join(', ')}: Diese Terminpläne haben in Actual keinen Namen, die App zeigt nur den Empfänger. Gib ihnen dort einen Namen und ruf neu ab.</span>
					</div>
				{/if}
			{/if}
		</div>
	</details>

	{#if data.ausgeblendet.length}
		<details class="section bereich">
			<summary><span class="kopf"><strong>Ausgeblendete Hinweise</strong><span>{data.ausgeblendet.length}</span></span></summary>
			<div class="card"><ul class="rows">
				{#each data.ausgeblendet as h (hinweisSchluessel(h.terminplan, h.art))}
					<li><div class="row">
						<span class="main">
							<span class="title">{h.meldung?.text ?? `Hinweis zu „${h.name ?? 'einem Terminplan'}“`}</span>
							<span class="detail">{h.meldung ? h.meldung.tun : 'Trifft gerade nicht zu.'}</span>
						</span>
						<form method="POST" action="?/einblenden" use:enhance={mitRueckmeldung()}>
							<button type="submit" class="textlink" name="hinweis" value={hinweisSchluessel(h.terminplan, h.art)}>Wieder anzeigen</button>
						</form>
					</div></li>
				{/each}
			</ul></div>
		</details>
	{/if}
{/if}

<style>
	.status { display: flex; align-items: center; gap: 14px; padding: 16px 20px; margin-top: 8px; }
	.punkt { width: 12px; height: 12px; border-radius: 50%; flex: none; background: var(--secondary); }
	.status.verbunden .punkt { background: var(--tint); }
	.status.fehler .punkt, .status.kein-konto .punkt { background: var(--warm); }
	.status-text { flex: 1; min-width: 0; }
	.status h2 { margin: 0; font-size: 17px; }
	.status p { margin: 2px 0 0; font-size: 14px; color: var(--secondary); overflow-wrap: anywhere; }
	.status.fehler p { color: var(--warm); font-weight: 600; }
	.status button { min-height: 44px; }
	.bereich > summary { cursor: pointer; list-style: none; display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 10px 20px; border-radius: var(--r);
		background: var(--surface); box-shadow: var(--shadow); }
	.bereich > summary::-webkit-details-marker { display: none; }
	.bereich > summary::after { content: '›'; color: var(--secondary); font-size: 20px; transition: transform 0.15s; }
	.bereich[open] > summary::after { transform: rotate(90deg); }
	.bereich[open] > summary { margin-bottom: 10px; }
	.kopf { flex: 1; min-width: 0; display: grid; }
	.kopf span { font-size: 14px; color: var(--secondary); }
	.help-text { margin: 0; color: var(--secondary); }
	.abruf .secondary { justify-self: start; }
	.stufe { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; flex: none; }
	.stufe.warnung { background: var(--warm-soft); color: var(--warm); }
	.stufe.hinweis { background: var(--calm-soft); color: var(--calm); }
	.warnung .title { font-weight: 600; }
	.warnung form { margin-top: 2px; }
	.zuordnung { flex-wrap: wrap; }
	.zuordnung .main { flex: 1 1 200px; }
	.zuordnung select { flex: 1 1 220px; max-width: 100%; font-size: 15px; background: var(--fill); border: 2px solid transparent; border-radius: 10px; padding: 8px 10px; min-height: 44px; color: var(--label); }
	.neu { font-size: 12px; font-weight: 700; color: var(--tint); background: var(--tint-soft); border-radius: 999px; padding: 1px 8px; margin-left: 8px; vertical-align: 2px; }
	.einrichten summary { cursor: pointer; color: var(--tint); font-weight: 600; min-height: 44px; display: flex; align-items: center; }
	.vorlage-kopf { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	.vorlage-kopf .secondary { min-height: 40px; }
	.vorlage pre { background: var(--fill); border-radius: 10px; padding: 12px; font-size: 14px; overflow-x: auto; white-space: pre-wrap; word-break: break-word; margin: 0; user-select: all; }
	.einrichten pre { background: var(--fill); border-radius: 10px; padding: 12px; font-size: 13px; overflow-x: auto; white-space: pre-wrap; word-break: break-all; margin: 8px 0; }
</style>
