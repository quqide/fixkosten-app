<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { actualStatus } from '#lib/actualStatus.ts';
	import { eurGanz } from '#lib/format.ts';
	import { THEMES } from '#lib/themes.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const p = $derived(data.person);

	const HELL_TEXT: Record<string, string> = { auto: 'automatisch hell oder dunkel', light: 'immer hell', dark: 'immer dunkel' };

	const actualText = $derived(
		actualStatus({
			eingerichtet: data.actual,
			kontoGewaehlt: !!p.actualKontoId,
			letzterAbruf: data.letzterAbruf,
			meldungen: data.meldungen,
			jetzt: new Date()
		}).halbsatz
	);

	const zeilen = $derived([
		{ href: '/einstellungen/profil', titel: 'Über dich', text: `${p.name} · ${eurGanz(data.netto.cent)} netto${data.netto.hinweis ? `, ${data.netto.hinweis}` : ''} · Daueraufträge am ${p.ueberweisungstag}.` },
		{ href: '/einstellungen/darstellung', titel: 'Darstellung', text: `${THEMES[p.theme]?.name ?? p.theme} · ${HELL_TEXT[p.hell] ?? ''}` },
		{ href: '/einstellungen/actual', titel: 'Actual', text: actualText },
		{ href: '/einstellungen/daten', titel: 'Deine Daten', text: 'Sicherung herunterladen oder einspielen' },
		{ href: '/einstellungen/verlauf', titel: 'Letzte Änderungen', text: 'von euch beiden, mit Rückgängig' }
	]);
</script>

<svelte:head><title>Einstellungen · Fixkosten</title></svelte:head>

<h1>Einstellungen</h1>
<p class="lead">Gilt nur für {p.name}. Die andere Person hat eigene Einstellungen.</p>

<nav class="card liste" aria-label="Einstellungen">
	<ul class="rows">
		{#each zeilen as zeile (zeile.href)}
			<li>
				<a class="row" href={zeile.href}>
					<span class="main"><span class="title">{zeile.titel}</span><span class="detail">{zeile.text}</span></span>
					<span class="chev"><Icon name="pfeil" size={14} /></span>
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.liste { margin-top: 8px; }
	a.row { color: var(--label); text-decoration: none; }
	a.row:hover { background: color-mix(in srgb, var(--fill) 55%, transparent); }
</style>
