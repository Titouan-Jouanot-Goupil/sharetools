// Every text of the interface, in each language.
export const TEXTS = {
  fr: {
    name: 'ShareTools', tagline: 'La carte des mathématiques, avec les outils et les astuces des preuves',
    map: 'Carte', tools: 'Outils et astuces', other: 'English', search: 'Chercher un résultat', area: 'Domaine', tool: 'Outil ou astuce', all: 'Tous',
    help: 'Les résultats de base sont en haut. Une flèche va d’un résultat à ceux qui s’en servent. Touchez un résultat pour voir sa fiche et les astuces de sa preuve.',
    results: 'Tous les résultats', close: 'Fermer', fit: 'Voir toute la carte', none: 'Aucun résultat ne correspond.', legend: 'Couleurs',
    statement: 'Énoncé', idea: 'Idée de la preuve', belief: 'Où en est-on ?', rests: 'S’appuie sur', leads: 'Sert à démontrer', sources: 'Sources', nothing: 'Rien d’autre dans cette carte.',
    back: 'Voir sur la carte', used: (n) => `Utilisé ${n} fois`, unused: 'Pas encore utilisé', toolsIntro: 'Pour chaque outil ou astuce, tout ce qu’il aide à démontrer. Les plus utilisés d’abord.', proves: 'sert à', mapLabel: 'Carte des résultats ; la liste plus bas donne les mêmes fiches',
    choose: 'Choisissez une langue',
    areas: { sequences: 'Suites', functions: 'Fonctions', series: 'Séries', integrals: 'Intégrales', beyond: 'Au-delà du cours' },
    kinds: { axiom: 'Axiome', definition: 'Définition', theorem: 'Théorème', calculation: 'Calcul', conjecture: 'Conjecture' },
    levels: { L1: 'L1', L2: 'L2', L3: 'L3', research: 'Recherche' },
    colours: {
      white: ['Prouvé', 'preuve publiée et relue (article ou ouvrage de référence)'],
      green: ['Vérifié par une machine', 'pas encore relu par des mathématiciens, ou appuyé sur un tel résultat'],
      yellow: ['Prouvé sous condition', 'vrai si un résultat non démontré l’est'],
      red: ['Conjecture', 'pas de preuve, mais une forte intuition que c’est vrai'],
    },
  },
  en: {
    name: 'ShareTools', tagline: 'The map of mathematics, with the tools and tricks of the proofs',
    map: 'Map', tools: 'Tools and tricks', other: 'Français', search: 'Find a result', area: 'Area', tool: 'Tool or trick', all: 'All',
    help: 'The basic results are at the top. An arrow goes from a result to those that use it. Tap a result to see its page and the tricks of its proof.',
    results: 'All results', close: 'Close', fit: 'See the whole map', none: 'No result matches.', legend: 'Colours',
    statement: 'Statement', idea: 'Idea of the proof', belief: 'Where does it stand?', rests: 'Rests on', leads: 'Helps to prove', sources: 'Sources', nothing: 'Nothing else in this map.',
    back: 'See on the map', used: (n) => (n === 1 ? 'Used once' : `Used ${n} times`), unused: 'Not used yet', toolsIntro: 'For each tool or trick, everything it helps to prove. Most used first.', proves: 'helps to prove', mapLabel: 'Map of the results; the list below gives the same pages',
    choose: 'Choose a language',
    areas: { sequences: 'Sequences', functions: 'Functions', series: 'Series', integrals: 'Integrals', beyond: 'Beyond the course' },
    kinds: { axiom: 'Axiom', definition: 'Definition', theorem: 'Theorem', calculation: 'Calculation', conjecture: 'Conjecture' },
    levels: { L1: 'Year 1', L2: 'Year 2', L3: 'Year 3', research: 'Research' },
    colours: {
      white: ['Proved', 'the proof is published and reviewed (article or reference book)'],
      green: ['Checked by a machine', 'not yet reviewed by mathematicians, or resting on such a result'],
      yellow: ['Proved under a condition', 'true if an unproved result is'],
      red: ['Conjecture', 'no proof, but a strong belief that it is true'],
    },
  },
};
