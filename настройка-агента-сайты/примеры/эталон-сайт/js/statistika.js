/* ==========================================================================
   Что на странице нажимают. Отправляется в Umami рядом с обычным счётчиком
   посещений (скрипт подключён в <head>).

   Зачем. Просмотры страницы говорят только «пришли». Нам нужно другое:
   написал человек в WhatsApp или в Telegram, открыл ли он кейсы, и
   переключал ли язык — то есть нужны ли переводы вообще.

   Как. Один слушатель на весь документ, имя события собирается из ссылки.
   В разметке не правится ничего: ни атрибутов, ни классов. Если Umami
   не загрузился (блокировщик, нет сети), всё молчит и ничего не ломается.

   Имена событий латиницей: в панели Umami так читается ровнее. Увидеть
   их можно на вкладке Events.
   ========================================================================== */
(function () {
  'use strict';

  function послать(имя) {
    try {
      if (window.umami && typeof umami.track === 'function') {
        umami.track(String(имя).slice(0, 50));
      }
    } catch (e) { /* статистика не вправе ломать страницу */ }
  }

  /* из ссылки на кейс делаем короткое имя: /accosmetics/ → accosmetics,
     https://deutschmitalex.de/ → deutschmitalex */
  function имяКейса(href) {
    var чистый = String(href)
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/+$/, '');
    var куски = чистый.split('/');
    var последний = куски[куски.length - 1] || куски[0] || '';
    return последний.split('.')[0].slice(0, 30) || 'case';
  }

  document.addEventListener('click', function (соб) {
    var цель = соб.target;
    if (!цель || !цель.closest) return;

    /* кнопки языка: нажал — значит русского ему мало */
    var кнЯзык = цель.closest('[data-язык]');
    if (кнЯзык) {
      послать('lang-' + кнЯзык.getAttribute('data-язык'));
      return;
    }

    var ссылка = цель.closest('a[href]');
    if (!ссылка) return;
    var href = ссылка.getAttribute('href') || '';

    if (href.indexOf('mailto:') === 0) { послать('contact-email'); return; }
    if (/wa\.me|whatsapp/.test(href))  { послать('contact-whatsapp'); return; }
    if (/t\.me|telegram/.test(href))   { послать('contact-telegram'); return; }

    if (ссылка.classList.contains('ссылка-кейс')) {
      послать('case-' + имяКейса(href));
      return;
    }

    if (href === '/impressum.html')   { послать('page-impressum'); return; }
    if (href === '/datenschutz.html') { послать('page-datenschutz'); return; }
  }, { passive: true });
})();
