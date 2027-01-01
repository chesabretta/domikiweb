// Все надписи страницы на четырёх языках: немецкий, русский, украинский, французский.
// Порядок в каждой строке всегда de, ru, uk, fr.
//
//   import { words, formats, errorText } from '/lib/words.js';
//   const w = words('de'), f = formats('de');
//   w('book')                 // Buchen
//   w('nights', { n: 3 })     // 3 Nächte
//   f.money(8050)             // 80,50 €
//   f.day('2027-04-20')       // 20. April 2027
//
// Прямо в страницу слова не пишут: npm test проверяет, что каждое есть на всех четырёх языках
// и что страница не просит слов, которых здесь нет.
// Множественное число пишется через | : у немецкого и французского две формы (1 | много),
// у русского и украинского три (1 | 2-4 | 5-20).

export const LANGS = ['de', 'ru', 'uk', 'fr'];

export const WORDS = {
  // шапка
  language: ['Sprache', 'Язык', 'Мова', 'Langue'],
  whatsapp: ['WhatsApp', 'WhatsApp', 'WhatsApp', 'WhatsApp'],
  call: ['Anrufen', 'Позвонить', 'Подзвонити', 'Appeler'],
  book: ['Buchen', 'Забронировать', 'Забронювати', 'Réserver'],
  to_content: ['Zum Inhalt', 'К содержимому', 'До вмісту', 'Aller au contenu'],

  // названия блоков
  houses: ['Unsere Häuser', 'Домики', 'Будиночки', 'Nos chalets'],
  dates: ['Freie Termine', 'Свободные даты', 'Вільні дати', 'Disponibilités'],
  reviews: ['Gästestimmen', 'Отзывы', 'Відгуки', 'Avis des hôtes'],
  terms: ['Konditionen', 'Условия', 'Умови', 'Conditions'],
  camp_rules: ['Regeln des Campingplatzes', 'Правила кемпинга', 'Правила кемпінгу', 'Règlement du camping'],
  camp_note: [
    'Diese Regeln stellt der Campingplatz auf, nicht die Gastgeberin.',
    'Эти правила устанавливает кемпинг, а не хозяйка.',
    'Ці правила встановлює кемпінг, а не господиня.',
    'Ces règles sont celles du camping, pas de l’hôtesse.',
  ],
  house_rules: ['Hausordnung', 'Правила проживания', 'Правила проживання', 'Règles de la maison'],
  way: ['Anfahrt', 'Как добраться', 'Як дістатися', 'Accès'],
  contacts: ['Kontakt', 'Контакты', 'Контакти', 'Contact'],

  // карточка домика
  beds: ['{n} Schlafplatz|{n} Schlafplätze', '{n} спальное место|{n} спальных места|{n} спальных мест', '{n} спальне місце|{n} спальних місця|{n} спальних місць', '{n} couchage|{n} couchages'],
  area: ['{n} m²', '{n} м²', '{n} м²', '{n} m²'],
  from_price: ['ab {price} pro Nacht', 'от {price} за ночь', 'від {price} за ніч', 'à partir de {price} la nuit'],
  more: ['Mehr erfahren', 'Подробнее', 'Докладніше', 'En savoir plus'],
  no_houses: ['Die Häuser werden gerade eingerichtet.', 'Домики пока готовятся.', 'Будиночки поки готуються.', 'Les chalets sont en préparation.'],

  // места под настоящие фотографии: подпись видна, пока фото не загружено
  photo_here: ['Hier kommt ein Foto', 'Здесь будет фотография', 'Тут буде фотографія', 'Photo à venir'],
  photo_place: ['Foto der Anlage', 'Фото территории', 'Фото території', 'Photo du site'],
  photo_house: ['Foto des Hauses', 'Фото домика', 'Фото будиночка', 'Photo du chalet'],

  // метки отличий
  tag_dog: ['Hunde erlaubt', 'Можно с собакой', 'Можна з собакою', 'Chiens admis'],
  tag_bbq: ['Grill', 'Мангал', 'Мангал', 'Barbecue'],
  tag_terrace: ['Terrasse', 'Терраса', 'Тераса', 'Terrasse'],
  tag_parking: ['Parkplatz', 'Парковка', 'Паркування', 'Parking'],
  tag_water: ['Zugang zum Wasser', 'Выход к воде', 'Вихід до води', 'Accès à l’eau'],
  tag_kitchen: ['Küche', 'Кухня', 'Кухня', 'Cuisine'],
  tag_shower: ['Dusche', 'Душ', 'Душ', 'Douche'],
  tag_family: ['Für Familien', 'Для семьи', 'Для родини', 'En famille'],

  // календарь
  house: ['Haus', 'Домик', 'Будиночок', 'Chalet'],
  prev_month: ['Vorheriger Monat', 'Предыдущий месяц', 'Попередній місяць', 'Mois précédent'],
  next_month: ['Nächster Monat', 'Следующий месяц', 'Наступний місяць', 'Mois suivant'],
  legend: ['Durchgestrichene Tage sind belegt.', 'Зачёркнутые дни заняты.', 'Закреслені дні зайняті.', 'Les jours barrés sont occupés.'],
  pick_from: ['Wählen Sie den Anreisetag.', 'Выберите день заезда.', 'Оберіть день заїзду.', 'Choisissez le jour d’arrivée.'],
  pick_to: ['Anreise: {from}. Wählen Sie den Abreisetag.', 'Заезд: {from}. Выберите день выезда.', 'Заїзд: {from}. Оберіть день виїзду.', 'Arrivée : {from}. Choisissez le jour de départ.'],
  picked: ['Anreise: {from}, Abreise: {to}', 'Заезд: {from}, выезд: {to}', 'Заїзд: {from}, виїзд: {to}', 'Arrivée : {from}, départ : {to}'],
  min_nights: ['Mindestens {n} Nacht|Mindestens {n} Nächte', 'Минимум {n} ночь|Минимум {n} ночи|Минимум {n} ночей', 'Мінімум {n} ніч|Мінімум {n} ночі|Мінімум {n} ночей', '{n} nuit minimum|{n} nuits minimum'],
  nights: ['{n} Nacht|{n} Nächte', '{n} ночь|{n} ночи|{n} ночей', '{n} ніч|{n} ночі|{n} ночей', '{n} nuit|{n} nuits'],

  // плашка домика
  about_house: ['Über das Haus', 'О домике', 'Про будиночок', 'Le chalet'],
  sleeping: ['Schlafplätze', 'Спальные места', 'Спальні місця', 'Couchages'],
  inside: ['Im Haus', 'В доме', 'У будинку', 'À l’intérieur'],
  outside: ['Draußen', 'Снаружи', 'Назовні', 'À l’extérieur'],
  prices_by_season: ['Preise nach Saison', 'Цены по сезонам', 'Ціни за сезонами', 'Tarifs par saison'],
  season_line: ['{from} – {to}: {price} pro Nacht', '{from} – {to}: {price} за ночь', '{from} – {to}: {price} за ніч', '{from} – {to} : {price} la nuit'],
  photos: ['Fotos', 'Фотографии', 'Фотографії', 'Photos'],
  close: ['Schließen', 'Закрыть', 'Закрити', 'Fermer'],

  // галерея
  gallery: ['Galerie', 'Галерея', 'Галерея', 'Galerie'],
  prev_photo: ['Vorheriges Foto', 'Предыдущее фото', 'Попереднє фото', 'Photo précédente'],
  next_photo: ['Nächstes Foto', 'Следующее фото', 'Наступне фото', 'Photo suivante'],
  counter: ['{i} von {n}', '{i} из {n}', '{i} з {n}', '{i} sur {n}'],

  // форма брони
  form: ['Buchung', 'Бронирование', 'Бронювання', 'Réservation'],
  name: ['Ihr Name', 'Ваше имя', 'Ваше ім’я', 'Votre nom'],
  phone: ['Telefon', 'Телефон', 'Телефон', 'Téléphone'],
  email: ['E-Mail', 'Электронная почта', 'Електронна пошта', 'E-mail'],
  email_why: ['Dorthin kommen Rechnung und Zugangscodes.', 'На неё придут счёт и коды для заезда.', 'На неї прийдуть рахунок і коди для заїзду.', 'La facture et les codes d’accès y seront envoyés.'],
  address: ['Ihre Anschrift', 'Ваш адрес', 'Ваша адреса', 'Votre adresse'],
  address_why: ['Für die Rechnung nach französischem Recht.', 'Нужен для счёта по французским правилам.', 'Потрібна для рахунку за французькими правилами.', 'Requise sur la facture en France.'],
  guests: ['Gäste', 'Гости', 'Гості', 'Voyageurs'],
  adults: ['Erwachsene', 'Взрослые', 'Дорослі', 'Adultes'],
  children: ['Kinder', 'Дети', 'Діти', 'Enfants'],
  children_age: ['Kinder (bis {n} Jahre)', 'Дети (до {n} лет)', 'Діти (до {n} років)', 'Enfants (jusqu’à {n} ans)'],
  comment: ['Kommentar (optional)', 'Комментарий (необязательно)', 'Коментар (необов’язково)', 'Commentaire (facultatif)'],

  // расчёт
  choose_dates: ['Wählen Sie die Termine, dann sehen Sie sofort den Preis.', 'Выберите даты, и сразу увидите цену.', 'Оберіть дати, і одразу побачите ціну.', 'Choisissez vos dates pour voir aussitôt le prix.'],
  line_night: ['Übernachtung', 'Проживание', 'Проживання', 'Nuitées'],
  line_extra_adult: ['Aufpreis pro Erwachsenem', 'Доплата за взрослого', 'Доплата за дорослого', 'Supplément adulte'],
  line_extra_child: ['Aufpreis pro Kind', 'Доплата за ребёнка', 'Доплата за дитину', 'Supplément enfant'],
  line_cleaning: ['Endreinigung', 'Уборка', 'Прибирання', 'Ménage'],
  line_deposit: ['Kaution', 'Залог', 'Застава', 'Caution'],
  line_tax: ['Kurtaxe', 'Курортный сбор', 'Курортний збір', 'Taxe de séjour'],
  total: ['Gesamt', 'Итого', 'Разом', 'Total'],
  pay_now: ['Jetzt zu zahlen', 'Сейчас', 'Зараз', 'À payer maintenant'],
  pay_later: ['Rest bis {date}', 'Остаток до {date}', 'Залишок до {date}', 'Solde avant le {date}'],
  pay_full: ['Weniger als {n} Tage bis zur Anreise: der gesamte Betrag jetzt.', 'До заезда меньше {n} дней: вся сумма сразу.', 'До заїзду менше {n} днів: уся сума одразу.', 'Moins de {n} jours avant l’arrivée : la totalité maintenant.'],
  on_arrival: ['Vor Ort zu zahlen', 'Оплата на месте', 'Оплата на місці', 'À régler sur place'],
  free_cancel: ['Kostenlose Stornierung bis {date}.', 'Бесплатная отмена до {date}.', 'Безкоштовне скасування до {date}.', 'Annulation gratuite jusqu’au {date}.'],
  read_terms: ['Vollständige Bedingungen', 'Полные условия', 'Повні умови', 'Conditions complètes'],
  pay_card: ['Mit Karte bezahlen', 'Оплатить картой', 'Сплатити карткою', 'Payer par carte'],
  pay_card_only: ['Auf der Seite wird nur per Karte bezahlt.', 'На странице оплата только картой.', 'На сторінці оплата лише карткою.', 'Le paiement en ligne se fait uniquement par carte.'],
  no_card: ['Die Kartenzahlung ist gerade nicht verfügbar: Ihre Anfrage geht ohne Zahlung an die Gastgeberin.', 'Оплата картой сейчас недоступна: заявка уйдёт хозяйке без оплаты.', 'Оплата карткою зараз недоступна: заявка піде господині без оплати.', 'Le paiement par carte est indisponible : votre demande partira sans paiement.'],
  test_mode: ['Testmodus: Karte 4242 4242 4242 4242, beliebiges künftiges Datum und beliebiger Code.', 'Тестовый режим: карта 4242 4242 4242 4242, любой будущий срок и код.', 'Тестовий режим: картка 4242 4242 4242 4242, будь-який майбутній строк і код.', 'Mode test : carte 4242 4242 4242 4242, date future et code au choix.'],
  send: ['Weiter', 'Дальше', 'Далі', 'Continuer'],
  back: ['Zurück', 'Назад', 'Назад', 'Retour'],

  // лист ожидания и занятые даты
  busy_dates: ['Diese Termine sind belegt.', 'Эти даты заняты.', 'Ці дати зайняті.', 'Ces dates sont déjà prises.'],
  free_other: ['In diesen Terminen frei: {house}, {price}', 'В эти даты свободен: {house}, {price}', 'У ці дати вільний: {house}, {price}', 'Libre à ces dates : {house}, {price}'],
  wait_title: ['Warteliste', 'Лист ожидания', 'Лист очікування', 'Liste d’attente'],
  wait_text: ['Hinterlassen Sie einen Kontakt: Wird eine Buchung storniert, meldet sich die Gastgeberin bei Ihnen.', 'Оставьте контакт: если бронь отменят, хозяйка напишет вам.', 'Залиште контакт: якщо бронювання скасують, господиня напише вам.', 'Laissez un contact : en cas d’annulation, l’hôtesse vous préviendra.'],
  wait_contact: ['Telefon oder E-Mail', 'Телефон или почта', 'Телефон або пошта', 'Téléphone ou e-mail'],
  wait_join: ['In die Warteliste eintragen', 'Записаться в лист ожидания', 'Записатися в лист очікування', 'M’inscrire sur la liste'],
  wait_done: ['Eingetragen. Die Gastgeberin meldet sich, sobald die Termine frei werden.', 'Записали. Хозяйка напишет, когда даты освободятся.', 'Записали. Господиня напише, коли дати звільняться.', 'C’est noté. L’hôtesse vous écrira dès que ces dates se libèrent.'],

  // чем кончилось
  done_confirmed: ['Bezahlt, Ihre Buchung ist bestätigt. Die Bestätigung kommt per E-Mail.', 'Оплачено, бронь подтверждена. Подтверждение придёт на почту.', 'Сплачено, бронювання підтверджено. Підтвердження прийде на пошту.', 'Paiement reçu, votre réservation est confirmée. Vous recevrez un e-mail.'],
  done_request: ['Ihre Anfrage ist unterwegs. Die Termine sind reserviert, die Gastgeberin meldet sich.', 'Заявка отправлена. Даты придержаны, хозяйка свяжется с вами.', 'Заявку надіслано. Дати притримані, господиня зв’яжеться з вами.', 'Votre demande est envoyée. Les dates sont réservées, l’hôtesse vous recontacte.'],
  done_hold: ['Die Zahlung wird noch geprüft. Bitte laden Sie die Seite in einer Minute neu.', 'Оплата ещё проверяется. Обновите страницу через минуту.', 'Оплата ще перевіряється. Оновіть сторінку за хвилину.', 'Le paiement est en cours de vérification. Rechargez la page dans une minute.'],
  done_failed: ['Die Buchung kam nicht zustande. Versuchen Sie es bitte erneut.', 'Бронь не состоялась. Попробуйте ещё раз.', 'Бронювання не відбулося. Спробуйте ще раз.', 'La réservation n’a pas abouti. Merci de réessayer.'],

  // подвал
  answer_hours: ['Wir antworten', 'Отвечаем', 'Відповідаємо', 'Nous répondons'],
  made_by: ['Website: {who}', 'Сайт сделала {who}', 'Сайт зробила {who}', 'Site réalisé par {who}'],
  legal: ['Rechtliches', 'Правовая информация', 'Правова інформація', 'Informations légales'],

  // ошибки сервера, по кодам из docs/API.md
  err_required: ['Bitte füllen Sie alle Pflichtfelder aus.', 'Заполните, пожалуйста, все обязательные поля.', 'Заповніть, будь ласка, усі обов’язкові поля.', 'Merci de remplir tous les champs obligatoires.'],
  err_too_long: ['Der Text ist zu lang.', 'Слишком длинный текст.', 'Занадто довгий текст.', 'Le texte est trop long.'],
  err_bad_number: ['Bitte prüfen Sie die Zahl.', 'Проверьте число.', 'Перевірте число.', 'Vérifiez le nombre saisi.'],
  err_bad_email: ['Bitte prüfen Sie die E-Mail-Adresse.', 'Проверьте адрес почты.', 'Перевірте адресу пошти.', 'Vérifiez votre adresse e-mail.'],
  err_bad_dates: ['Bitte prüfen Sie An- und Abreise.', 'Проверьте даты заезда и выезда.', 'Перевірте дати заїзду та виїзду.', 'Vérifiez les dates d’arrivée et de départ.'],
  err_too_long_stay: ['Dieser Zeitraum ist zu lang.', 'Слишком долгий срок.', 'Занадто довгий строк.', 'Ce séjour est trop long.'],
  err_past_dates: ['Dieser Tag ist schon vorbei.', 'Эта дата уже прошла.', 'Ця дата вже минула.', 'Cette date est déjà passée.'],
  err_busy: ['Diese Termine wurden gerade vergeben.', 'Эти даты только что заняли.', 'Ці дати щойно зайняли.', 'Ces dates viennent d’être réservées.'],
  err_price_changed: ['Der Preis hat sich geändert, bitte prüfen Sie die Berechnung.', 'Цена изменилась, проверьте расчёт.', 'Ціна змінилася, перевірте розрахунок.', 'Le prix a changé, vérifiez le calcul.'],
  err_closed_season: ['An diesen Tagen wird das Haus nicht vermietet.', 'В эти дни домик не сдаётся.', 'У ці дні будиночок не здається.', 'Le chalet n’est pas loué à ces dates.'],
  err_min_nights: ['Für diese Termine gilt eine Mindestanzahl Nächte.', 'На эти даты есть минимум ночей.', 'На ці дати є мінімум ночей.', 'Un minimum de nuits s’applique à ces dates.'],
  err_too_many_guests: ['So viele Gäste passen nicht in dieses Haus.', 'Столько гостей в этот домик не поместится.', 'Стільки гостей у цей будиночок не поміститься.', 'Ce chalet ne peut pas accueillir autant de voyageurs.'],
  err_no_house: ['Dieses Haus gibt es nicht.', 'Такого домика нет.', 'Такого будиночка немає.', 'Ce chalet n’existe pas.'],
  err_not_found: ['Nicht gefunden.', 'Не найдено.', 'Не знайдено.', 'Introuvable.'],
  err_too_many: ['Zu viele Versuche. Bitte warten Sie einen Moment.', 'Слишком много попыток. Подождите немного.', 'Забагато спроб. Зачекайте трохи.', 'Trop de tentatives. Patientez un instant.'],
  err_network: ['Keine Verbindung. Bitte versuchen Sie es erneut.', 'Нет связи. Попробуйте ещё раз.', 'Немає зв’язку. Спробуйте ще раз.', 'Connexion perdue. Réessayez.'],
  err_server: ['Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.', 'Что-то пошло не так. Попробуйте ещё раз.', 'Щось пішло не так. Спробуйте ще раз.', 'Une erreur est survenue. Merci de réessayer.'],
};

const LOCALE = { de: 'de-DE', ru: 'ru-RU', uk: 'uk-UA', fr: 'fr-FR' };

// 1 | 2-4 | 5-20 для русского и украинского, 1 | много для немецкого и французского
function plural(forms, n, lang) {
  if (forms.length === 1) return forms[0];
  if (lang === 'ru' || lang === 'uk') {
    const ten = n % 10, hundred = n % 100;
    if (ten === 1 && hundred !== 11) return forms[0];
    if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return forms[1] ?? forms[0];
    return forms[2] ?? forms[1] ?? forms[0];
  }
  return n === 1 ? forms[0] : (forms[1] ?? forms[0]);
}

/** words('de')('nights', { n: 3 }) -> '3 Nächte' */
export function words(lang) {
  const i = Math.max(0, LANGS.indexOf(lang));
  return (key, vars = {}) => {
    const row = WORDS[key];
    if (!row) return '';
    let text = row[i] ?? row[0];
    if (text.includes('|')) text = plural(text.split('|'), Number(vars.n) || 0, LANGS[i]);
    return text.replace(/\{(\w+)\}/g, (m, name) => (vars[name] === undefined ? m : String(vars[name])));
  };
}

/** Деньги и даты так, как их пишут на этом языке: 80 €, 20. April 2027 */
export function formats(lang) {
  const loc = LOCALE[lang] || LOCALE.de, at = (d) => new Date(d + (String(d).length === 10 ? 'T00:00:00Z' : ''));
  const date = (o) => new Intl.DateTimeFormat(loc, { timeZone: 'UTC', ...o });
  const long = date({ day: 'numeric', month: 'long', year: 'numeric' });
  const short = date({ day: 'numeric', month: 'short' });
  const month = date({ month: 'long', year: 'numeric' });
  const week = date({ weekday: 'short' });
  const euro = new Intl.NumberFormat(loc, { style: 'currency', currency: 'EUR', currencyDisplay: 'narrowSymbol', trailingZeroDisplay: 'stripIfInteger' });
  const clean = (t) => t.replace(/\s[гр]\.$/, ''); // «2027 г.» в конце ни к чему
  return {
    money: (cents) => euro.format(cents / 100),
    day: (d) => clean(long.format(at(d))),
    short: (d) => clean(short.format(at(d))),
    month: (m) => clean(month.format(at(m + '-01'))),
    weekdays: [...Array(7)].map((_, i) => week.format(new Date(Date.UTC(2027, 0, 4 + i))).replace('.', '')),
  };
}

/** Сообщение об ошибке сервера на языке гостя. Незнакомый код — общая фраза. */
export function errorText(w, err) {
  const key = `err_${err?.code}`;
  return WORDS[key] ? w(key) : w('err_server');
}
