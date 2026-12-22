// The start page sends to the browser's language.
location.replace((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr/index.html' : 'en/index.html');
