// Boochs One — Sprachregister. Deutsch wird fest geladen, jede weitere Sprache erst bei Auswahl (lang/<Kürzel>.js).
(function (root) {
  'use strict';
  const LANGS = {
    de: 'Deutsch', en: 'English', ru: 'Русский', uk: 'Українська', pl: 'Polski', tr: 'Türkçe', ar: 'العربية', ur: 'اردو', hi: 'हिन्दी',
    fr: 'Français', es: 'Español', it: 'Italiano', pt: 'Português', nl: 'Nederlands', ro: 'Română', bg: 'Български', el: 'Ελληνικά',
    hr: 'Hrvatski', sr: 'Српски', cs: 'Čeština', sk: 'Slovenčina', hu: 'Magyar', sv: 'Svenska', da: 'Dansk',
  };
  const RTL = ['ar', 'ur'];
  const T = {}, TIPS = {};
  function add(lang, data) { T[lang] = data.ui || {}; TIPS[lang] = data.tips || {}; }
  function load(lang, done) {
    if (T[lang] || typeof document === 'undefined') return done();
    const s = document.createElement('script');
    s.src = 'lang/' + lang + '.js?v=2';
    s.onload = s.onerror = () => done();
    document.head.appendChild(s);
  }
  // Ziffern immer lateinisch, damit Eingabe und Anzeige zusammenpassen
  const locale = lang => (lang === 'de' ? 'de-DE' : lang === 'en' ? 'en-GB' : lang) + '-u-nu-latn';
  root.BI18N = { LANGS, RTL, T, TIPS, add, load, locale };
})(typeof window !== 'undefined' ? window : globalThis);
