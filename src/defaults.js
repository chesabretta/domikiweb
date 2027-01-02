// Настройки и тексты по умолчанию. Всё это правится в кабинете, правка хранится в базе.

export const SETTINGS = {
  rates: {
    included_guests: 2, // сколько гостей уже в цене ночи
    extra_adult: 0, extra_child: 0, // доплата за ночь, центы
    child_max_age: 12, // до какого возраста гость считается ребёнком
    cleaning: 0, cleaning_mode: 'extra', // extra: отдельной строкой, included: уже в цене
    deposit: 0, deposit_mode: 'none', // booking: вместе с бронью, arrival: на месте, none: нет
    tax_adult: 0, tax_mode: 'none', // owner: берёт хозяйка, camping: кемпинг на въезде, none: нет
    prepay_percent: 50,
  },
  terms: {
    hold_minutes: 30, // сколько держим даты, пока гость вводит карту
    first_reminder_days: 3, // нет первой половины: письмо хозяйке
    guest_reminder_days: 5, // всё ещё нет: письмо гостю
    second_reminder_days: 14, // за сколько дней до заезда напомнить о второй половине
    full_days: 14, // до заезда меньше: вся сумма сразу, без второй половины
    second_due_days: 7, // за сколько дней до заезда она должна прийти
    free_cancel_days: 0, // за сколько дней до заезда отмена ещё бесплатная; 0 — срок не задан
    checkin_time: '16:00', checkout_time: '10:00', // время по Франции
    info_days: 2, // за сколько дней до заезда письмо «что взять с собой, как доехать»
    code_hours: 4, // за сколько часов до заезда письмо с кодом
  },
  contact: { phone: '', whatsapp: '', email: '', instagram: '', facebook: '', site_author: '' },
  business: {
    name: '', address: '', siret: '', status: '', vat_note: '',
    holder: '', iban: '', bic: '', hosting: 'Netlify, Inc., [À COMPLÉTER : adresse et téléphone de l’hébergeur], USA',
    mediator_name: '', mediator_url: '',
  },
  codes: { gate_code: '' }, // код шлагбаума; код ключного бокса у каждого домика свой
  notify: { owner_email: '' }, // куда слать письма хозяйке
};
export const CHOICES = {
  cleaning_mode: ['extra', 'included'],
  deposit_mode: ['booking', 'arrival', 'none'],
  tax_mode: ['owner', 'camping', 'none'],
};
export const LIMITS = { prepay_percent: [1, 100], hold_minutes: [10, 120], included_guests: [1, 50], info_days: [0, 30], code_hours: [0, 48], full_days: [0, 60], free_cancel_days: [0, 365] };

// Поля, которые есть в кабинете в разделе «Содержимое»
export const TEXT_FIELDS = {
  site: { title: 'Название', phrase: 'Фраза о месте' },
  seo: { title: 'Заголовок для поиска', description: 'Описание для поиска' },
  terms: { pay: 'Оплата', cancel: 'Условия отмены', pets: 'Животные', smoking: 'Курение', children: 'Дети', tax: 'Строка о курортном сборе' },
  rules: { kitchen: 'Кухня', trash: 'Мусор', smoking: 'Курение в домике', parking: 'Парковка', linen: 'Бельё' },
  camp: { gate: 'Шлагбаум', quiet: 'Часы тишины', pool: 'Бассейн', visitors: 'Гости со стороны' },
  way: { address: 'Адрес', car: 'На машине', train: 'На поезде', near: 'Что рядом' },
  contact: { hours: 'Часы ответа' },
  info: { bring: 'Что взять с собой (для письма перед приездом)' },
};
export const HOUSE_FIELDS = { name: 'Название', short: 'Коротко, 2-3 фразы', description: 'Описание', sleeping: 'Спальные места', inside: 'В доме', outside: 'Снаружи' };

/* Письма гостю. {{поле}} подставляется, {{#поле}}...{{/поле}} показывается, только если поле не пустое. */
export const MAIL = {
  confirmed: {
    title: 'Бронь подтверждена',
    de: ['Ihre Buchung ist bestätigt: {{house}}, {{from}}', `Guten Tag {{name}},

wir freuen uns auf Sie! Ihre Buchung ist bestätigt.

{{house}}
Anreise: {{from}}
Abreise: {{to}}
Gesamt: {{total}}

{{#full_paid}}Der gesamte Betrag ({{first}}) ist eingegangen. Vielen Dank!
{{/full_paid}}{{#full_open}}Bitte überweisen Sie jetzt den gesamten Betrag: {{first}}.
{{/full_open}}{{#first_paid}}Die erste Hälfte ({{first}}) ist eingegangen. Vielen Dank!
{{/first_paid}}{{#first_open}}Bitte überweisen Sie jetzt die erste Hälfte: {{first}}.
{{/first_open}}{{#second_open}}Zweite Hälfte: {{second}}, bitte bis {{second_due}}.
{{/second_open}}{{#invoice_url}}
Rechnung ansehen: {{invoice_url}}
Rechnung als PDF: {{invoice_pdf}}
{{/invoice_url}}{{#iban}}
Bankverbindung: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Verwendungszweck: {{reference}}
{{/iban}}`],
    ru: ['Бронь подтверждена: {{house}}, {{from}}', `Здравствуйте, {{name}}!

Рады, что вы приедете. Бронь подтверждена.

{{house}}
Заезд: {{from}}
Выезд: {{to}}
Итого: {{total}}

{{#full_paid}}Вся сумма ({{first}}) получена, спасибо!
{{/full_paid}}{{#full_open}}Пожалуйста, переведите сейчас всю сумму: {{first}}.
{{/full_open}}{{#first_paid}}Первая половина ({{first}}) получена, спасибо!
{{/first_paid}}{{#first_open}}Пожалуйста, переведите сейчас первую половину: {{first}}.
{{/first_open}}{{#second_open}}Вторая половина: {{second}}, до {{second_due}}.
{{/second_open}}{{#invoice_url}}
Посмотреть счёт: {{invoice_url}}
Счёт в PDF: {{invoice_pdf}}
{{/invoice_url}}{{#iban}}
Реквизиты: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Назначение платежа: {{reference}}
{{/iban}}`],
    uk: ['Бронювання підтверджено: {{house}}, {{from}}', `Вітаємо, {{name}}!

Раді, що ви приїдете. Бронювання підтверджено.

{{house}}
Заїзд: {{from}}
Виїзд: {{to}}
Разом: {{total}}

{{#full_paid}}Усю суму ({{first}}) отримано, дякуємо!
{{/full_paid}}{{#full_open}}Будь ласка, перекажіть зараз усю суму: {{first}}.
{{/full_open}}{{#first_paid}}Першу половину ({{first}}) отримано, дякуємо!
{{/first_paid}}{{#first_open}}Будь ласка, перекажіть зараз першу половину: {{first}}.
{{/first_open}}{{#second_open}}Друга половина: {{second}}, до {{second_due}}.
{{/second_open}}{{#invoice_url}}
Переглянути рахунок: {{invoice_url}}
Рахунок у PDF: {{invoice_pdf}}
{{/invoice_url}}{{#iban}}
Реквізити: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Призначення платежу: {{reference}}
{{/iban}}`],
    fr: ['Votre réservation est confirmée : {{house}}, {{from}}', `Bonjour {{name}},

Nous avons hâte de vous accueillir ! Votre réservation est confirmée.

{{house}}
Arrivée : {{from}}
Départ : {{to}}
Total : {{total}}

{{#full_paid}}Le montant total ({{first}}) a bien été reçu, merci !
{{/full_paid}}{{#full_open}}Merci de virer dès maintenant le montant total : {{first}}.
{{/full_open}}{{#first_paid}}La première moitié ({{first}}) a bien été reçue, merci !
{{/first_paid}}{{#first_open}}Merci de virer dès maintenant la première moitié : {{first}}.
{{/first_open}}{{#second_open}}Seconde moitié : {{second}}, avant le {{second_due}}.
{{/second_open}}{{#invoice_url}}
Voir la facture : {{invoice_url}}
Facture en PDF : {{invoice_pdf}}
{{/invoice_url}}{{#iban}}
Coordonnées bancaires : {{holder}}, IBAN {{iban}}, BIC {{bic}}
Référence : {{reference}}
{{/iban}}`],
  },
  request: {
    title: 'Заявка получена',
    de: ['Wir haben Ihre Anfrage: {{house}}, {{from}}', `Guten Tag {{name}},

danke für Ihre Anfrage: {{house}}, {{from}} bis {{to}}, gesamt {{total}}.

Die Termine sind für Sie reserviert. Es ist noch keine Buchung: Wir melden uns mit der Bestätigung und der Rechnung.`],
    ru: ['Мы получили вашу заявку: {{house}}, {{from}}', `Здравствуйте, {{name}}!

Спасибо за заявку: {{house}}, с {{from}} по {{to}}, итого {{total}}.

Даты мы за вами придержали. Это ещё не бронь: напишем вам с подтверждением и счётом.`],
    uk: ['Ми отримали вашу заявку: {{house}}, {{from}}', `Вітаємо, {{name}}!

Дякуємо за заявку: {{house}}, з {{from}} до {{to}}, разом {{total}}.

Дати ми за вами притримали. Це ще не бронювання: напишемо вам із підтвердженням і рахунком.`],
    fr: ['Nous avons reçu votre demande : {{house}}, {{from}}', `Bonjour {{name}},

Merci pour votre demande : {{house}}, du {{from}} au {{to}}, total {{total}}.

Les dates sont retenues pour vous. Ce n’est pas encore une réservation : nous vous enverrons la confirmation et la facture.`],
  },
  declined: {
    title: 'Заявка отклонена',
    de: ['Zu Ihrer Anfrage: {{house}}, {{from}}', `Guten Tag {{name}},

leider können wir Ihre Anfrage für {{house}} vom {{from}} bis {{to}} nicht bestätigen. Es wurde nichts berechnet.

Schauen Sie gern nach anderen Terminen: {{site}}`],
    ru: ['О вашей заявке: {{house}}, {{from}}', `Здравствуйте, {{name}}!

К сожалению, мы не можем подтвердить заявку на {{house}} с {{from}} по {{to}}. Денег с вас не списали.

Посмотрите, пожалуйста, другие даты: {{site}}`],
    uk: ['Щодо вашої заявки: {{house}}, {{from}}', `Вітаємо, {{name}}!

На жаль, ми не можемо підтвердити заявку на {{house}} з {{from}} до {{to}}. Гроші з вас не списано.

Подивіться, будь ласка, інші дати: {{site}}`],
    fr: ['Votre demande : {{house}}, {{from}}', `Bonjour {{name}},

Nous sommes désolés, nous ne pouvons pas confirmer votre demande pour {{house}} du {{from}} au {{to}}. Rien n’a été débité.

N’hésitez pas à regarder d’autres dates : {{site}}`],
  },
  remind_first: {
    title: 'Напоминание об оплате',
    de: ['Erinnerung: Zahlung für {{house}}, {{from}}', `Guten Tag {{name}},

wir haben die Zahlung ({{first}}) für Ihren Aufenthalt vom {{from}} bis {{to}} noch nicht gesehen. Falls Sie schon überwiesen haben, ist alles in Ordnung.
{{#invoice_url}}
Rechnung: {{invoice_url}}
{{/invoice_url}}{{#iban}}
Bankverbindung: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Verwendungszweck: {{reference}}
{{/iban}}`],
    ru: ['Напоминание об оплате: {{house}}, {{from}}', `Здравствуйте, {{name}}!

Мы пока не видим оплату ({{first}}) за проживание с {{from}} по {{to}}. Если вы уже перевели, всё в порядке.
{{#invoice_url}}
Счёт: {{invoice_url}}
{{/invoice_url}}{{#iban}}
Реквизиты: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Назначение платежа: {{reference}}
{{/iban}}`],
    uk: ['Нагадування про оплату: {{house}}, {{from}}', `Вітаємо, {{name}}!

Ми поки не бачимо оплату ({{first}}) за проживання з {{from}} до {{to}}. Якщо ви вже переказали, усе гаразд.
{{#invoice_url}}
Рахунок: {{invoice_url}}
{{/invoice_url}}{{#iban}}
Реквізити: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Призначення платежу: {{reference}}
{{/iban}}`],
    fr: ['Rappel de paiement : {{house}}, {{from}}', `Bonjour {{name}},

Nous n’avons pas encore reçu le paiement ({{first}}) pour votre séjour du {{from}} au {{to}}. Si le virement est déjà parti, tout va bien.
{{#invoice_url}}
Facture : {{invoice_url}}
{{/invoice_url}}{{#iban}}
Coordonnées bancaires : {{holder}}, IBAN {{iban}}, BIC {{bic}}
Référence : {{reference}}
{{/iban}}`],
  },
  remind_second: {
    title: 'Напоминание о второй половине',
    de: ['Bald geht es los: zweite Hälfte für {{house}}', `Guten Tag {{name}},

in zwei Wochen ist es so weit: {{house}}, Anreise {{from}}.

Bitte zahlen Sie die zweite Hälfte ({{second}}) bis {{second_due}}.
{{#invoice_url}}
Rechnung: {{invoice_url}}
{{/invoice_url}}{{#iban}}
Bankverbindung: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Verwendungszweck: {{reference}}
{{/iban}}`],
    ru: ['Скоро приезд: вторая половина за {{house}}', `Здравствуйте, {{name}}!

До вашего приезда две недели: {{house}}, заезд {{from}}.

Пожалуйста, оплатите вторую половину ({{second}}) до {{second_due}}.
{{#invoice_url}}
Счёт: {{invoice_url}}
{{/invoice_url}}{{#iban}}
Реквизиты: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Назначение платежа: {{reference}}
{{/iban}}`],
    uk: ['Скоро приїзд: друга половина за {{house}}', `Вітаємо, {{name}}!

До вашого приїзду два тижні: {{house}}, заїзд {{from}}.

Будь ласка, сплатіть другу половину ({{second}}) до {{second_due}}.
{{#invoice_url}}
Рахунок: {{invoice_url}}
{{/invoice_url}}{{#iban}}
Реквізити: {{holder}}, IBAN {{iban}}, BIC {{bic}}
Призначення платежу: {{reference}}
{{/iban}}`],
    fr: ['Votre séjour approche : seconde moitié pour {{house}}', `Bonjour {{name}},

Plus que deux semaines : {{house}}, arrivée le {{from}}.

Merci de régler la seconde moitié ({{second}}) avant le {{second_due}}.
{{#invoice_url}}
Facture : {{invoice_url}}
{{/invoice_url}}{{#iban}}
Coordonnées bancaires : {{holder}}, IBAN {{iban}}, BIC {{bic}}
Référence : {{reference}}
{{/iban}}`],
  },
  arrival: {
    title: 'Перед приездом: что взять и как доехать',
    de: ['Bis bald! {{house}}, Anreise {{from}}', `Guten Tag {{name}},

bald sind Sie da: {{house}}, {{from}}.
{{#checkin}}
Anreise ab: {{checkin}}
{{/checkin}}{{#address}}
Adresse: {{address}}
{{/address}}{{#car}}
Mit dem Auto: {{car}}
{{/car}}{{#train}}
Mit dem Zug: {{train}}
{{/train}}{{#bring}}
Bitte mitbringen: {{bring}}
{{/bring}}{{#codes_later}}
Die Zugangscodes erhalten Sie am Anreisetag per E-Mail.
{{/codes_later}}{{#second_open}}
Noch offen: {{second}}. Falls schon überwiesen, ist alles in Ordnung.
{{/second_open}}{{#phone}}
Fragen? Rufen Sie an: {{phone}}
{{/phone}}`],
    ru: ['До встречи! {{house}}, заезд {{from}}', `Здравствуйте, {{name}}!

Скоро увидимся: {{house}}, {{from}}.
{{#checkin}}
Заезд с: {{checkin}}
{{/checkin}}{{#address}}
Адрес: {{address}}
{{/address}}{{#car}}
На машине: {{car}}
{{/car}}{{#train}}
На поезде: {{train}}
{{/train}}{{#bring}}
Возьмите с собой: {{bring}}
{{/bring}}{{#codes_later}}
Коды для въезда и входа придут отдельным письмом в день приезда.
{{/codes_later}}{{#second_open}}
Осталось оплатить: {{second}}. Если уже перевели, всё в порядке.
{{/second_open}}{{#phone}}
Вопросы? Звоните: {{phone}}
{{/phone}}`],
    uk: ['До зустрічі! {{house}}, заїзд {{from}}', `Вітаємо, {{name}}!

Скоро побачимося: {{house}}, {{from}}.
{{#checkin}}
Заїзд з: {{checkin}}
{{/checkin}}{{#address}}
Адреса: {{address}}
{{/address}}{{#car}}
Автомобілем: {{car}}
{{/car}}{{#train}}
Потягом: {{train}}
{{/train}}{{#bring}}
Візьміть із собою: {{bring}}
{{/bring}}{{#codes_later}}
Коди для в’їзду та входу надійдуть окремим листом у день приїзду.
{{/codes_later}}{{#second_open}}
Залишилося сплатити: {{second}}. Якщо вже переказали, усе гаразд.
{{/second_open}}{{#phone}}
Питання? Телефонуйте: {{phone}}
{{/phone}}`],
    fr: ['À très bientôt ! {{house}}, arrivée le {{from}}', `Bonjour {{name}},

À très bientôt : {{house}}, {{from}}.
{{#checkin}}
Arrivée à partir de : {{checkin}}
{{/checkin}}{{#address}}
Adresse : {{address}}
{{/address}}{{#car}}
En voiture : {{car}}
{{/car}}{{#train}}
En train : {{train}}
{{/train}}{{#bring}}
À apporter : {{bring}}
{{/bring}}{{#codes_later}}
Les codes d’accès vous seront envoyés par e-mail le jour de l’arrivée.
{{/codes_later}}{{#second_open}}
Reste à régler : {{second}}. Si le virement est déjà parti, tout va bien.
{{/second_open}}{{#phone}}
Une question ? Appelez-nous : {{phone}}
{{/phone}}`],
  },
  code: {
    title: 'В день заезда: коды шлагбаума и ключного бокса',
    de: ['Ihre Zugangscodes: {{house}}', `Guten Tag {{name}},

heute ist es so weit! {{house}} ist ab {{checkin}} für Sie bereit.

Code für die Schranke: {{gate}}
Code für die Schlüsselbox: {{box}}
{{#address}}
Adresse: {{address}}
{{/address}}{{#phone}}
Falls etwas nicht klappt, rufen Sie an: {{phone}}
{{/phone}}`],
    ru: ['Ваши коды для входа: {{house}}', `Здравствуйте, {{name}}!

Сегодня ваш заезд. {{house}} ждёт вас с {{checkin}}.

Код шлагбаума: {{gate}}
Код ключного бокса: {{box}}
{{#address}}
Адрес: {{address}}
{{/address}}{{#phone}}
Если что-то не получается, звоните: {{phone}}
{{/phone}}`],
    uk: ['Ваші коди для входу: {{house}}', `Вітаємо, {{name}}!

Сьогодні ваш заїзд. {{house}} чекає на вас з {{checkin}}.

Код шлагбаума: {{gate}}
Код ключового боксу: {{box}}
{{#address}}
Адреса: {{address}}
{{/address}}{{#phone}}
Якщо щось не виходить, телефонуйте: {{phone}}
{{/phone}}`],
    fr: ['Vos codes d’accès : {{house}}', `Bonjour {{name}},

C’est aujourd’hui ! {{house}} vous attend à partir de {{checkin}}.

Code de la barrière : {{gate}}
Code de la boîte à clés : {{box}}
{{#address}}
Adresse : {{address}}
{{/address}}{{#phone}}
En cas de problème, appelez-nous : {{phone}}
{{/phone}}`],
  },
  review: {
    title: 'После выезда, просьба об отзыве',
    de: ['Wie war Ihr Aufenthalt?', `Guten Tag {{name}},

danke, dass Sie bei uns waren! Wie hat es Ihnen in {{house}} gefallen? Antworten Sie einfach auf diese E-Mail, ein paar Sätze genügen.`],
    ru: ['Как вам отдохнулось?', `Здравствуйте, {{name}}!

Спасибо, что были у нас! Как вам {{house}}? Просто ответьте на это письмо, хватит пары фраз.`],
    uk: ['Як вам відпочилося?', `Вітаємо, {{name}}!

Дякуємо, що були в нас! Як вам {{house}}? Просто дайте відповідь на цей лист, вистачить кількох фраз.`],
    fr: ['Comment s’est passé votre séjour ?', `Bonjour {{name}},

Merci d’être venus ! Comment avez-vous trouvé {{house}} ? Répondez simplement à cet e-mail, quelques phrases suffisent.`],
  },
  cancelled: {
    title: 'Бронь отменена',
    de: ['Ihre Buchung ist storniert: {{house}}, {{from}}', `Guten Tag {{name}},

Ihre Buchung für {{house}} vom {{from}} bis {{to}} ist storniert.
{{#paid_any}}
Zur Rückzahlung melden wir uns gemäß unseren Stornobedingungen.
{{/paid_any}}`],
    ru: ['Бронь отменена: {{house}}, {{from}}', `Здравствуйте, {{name}}!

Ваша бронь на {{house}} с {{from}} по {{to}} отменена.
{{#paid_any}}
О возврате напишем вам отдельно, по условиям отмены.
{{/paid_any}}`],
    uk: ['Бронювання скасовано: {{house}}, {{from}}', `Вітаємо, {{name}}!

Ваше бронювання на {{house}} з {{from}} до {{to}} скасовано.
{{#paid_any}}
Щодо повернення напишемо вам окремо, за умовами скасування.
{{/paid_any}}`],
    fr: ['Votre réservation est annulée : {{house}}, {{from}}', `Bonjour {{name}},

Votre réservation pour {{house}} du {{from}} au {{to}} est annulée.
{{#paid_any}}
Pour le remboursement, nous vous écrirons séparément, selon les conditions d’annulation.
{{/paid_any}}`],
  },
  refunded: {
    title: 'Даты заняли, деньги возвращены',
    de: ['Ihre Zahlung wird erstattet: {{house}}, {{from}}', `Guten Tag {{name}},

Ihre Zahlung kam an, als die Termine schon vergeben waren. Es tut uns leid! Wir haben {{first}} sofort auf Ihre Karte zurückerstattet. Je nach Bank dauert es einige Tage.

Andere Termine finden Sie hier: {{site}}`],
    ru: ['Мы возвращаем оплату: {{house}}, {{from}}', `Здравствуйте, {{name}}!

Ваша оплата пришла, когда даты уже заняли. Нам очень жаль! Мы сразу вернули {{first}} на вашу карту. Банку может понадобиться несколько дней.

Другие даты здесь: {{site}}`],
    uk: ['Ми повертаємо оплату: {{house}}, {{from}}', `Вітаємо, {{name}}!

Ваша оплата надійшла, коли дати вже зайняли. Нам дуже шкода! Ми одразу повернули {{first}} на вашу картку. Банку може знадобитися кілька днів.

Інші дати тут: {{site}}`],
    fr: ['Nous vous remboursons : {{house}}, {{from}}', `Bonjour {{name}},

Votre paiement est arrivé alors que les dates venaient d’être prises. Nous en sommes désolés ! Nous avons aussitôt remboursé {{first}} sur votre carte. Selon la banque, cela peut prendre quelques jours.

D’autres dates ici : {{site}}`],
  },
};

/* Черновики четырёх документов. Это заготовка структуры, а не готовый юридический текст. */
export const LEGAL = {
  'mentions-legales': ['Mentions légales', `Éditeur du site : {{name}}, {{status}}
Adresse : {{address}}
SIRET : {{siret}}
Téléphone : {{phone}}
E-mail : {{email}}
{{vat_note}}

Hébergeur : {{hosting}}`],
  confidentialite: ['Politique de confidentialité', `Responsable du traitement : {{name}}, {{address}}, {{email}}

Données collectées : nom, téléphone, e-mail, adresse, dates du séjour, nombre de voyageurs, commentaire.

Finalités : gestion de la réservation, facturation, messages relatifs au séjour.

Destinataires : Stripe (paiement et factures), Resend (envoi des e-mails), Netlify (hébergement).

Durée de conservation : [À COMPLÉTER]

Vos droits : accès, rectification, effacement, opposition. Écrivez à {{email}}. Réclamation possible auprès de la CNIL (www.cnil.fr).`],
  cgv: ['Conditions générales de vente', `[BROUILLON À FAIRE RELIRE]

Loueur : {{name}}, {{address}}, SIRET {{siret}}. {{vat_note}}

Prix : à partir de {{price_from}} par nuit et par hébergement, selon la saison.{{#cleaning}} Ménage : {{cleaning}} par réservation.{{/cleaning}} Les prix s’entendent toutes taxes comprises. Le total est affiché avant le paiement.

Paiement : {{prepay}} % à la réservation, le solde {{second_due_days}} jours avant l’arrivée au plus tard. Pour une réservation effectuée moins de {{full_days}} jours avant l’arrivée, la totalité est due à la réservation.

Annulation : {{#free_cancel_days}}annulation sans frais jusqu’à {{free_cancel_days}} jours avant l’arrivée. {{/free_cancel_days}}{{cancel}}

Remboursement : lorsqu’un paiement par carte est remboursé, les frais effectivement prélevés par le prestataire de paiement pour cette opération sont déduits du montant remboursé. Si aucun frais n’est prélevé, la somme est remboursée en totalité.

Droit de rétractation : conformément à l’article L221-28 12° du Code de la consommation, le délai de 14 jours ne s’applique pas aux prestations d’hébergement fournies à une date déterminée.

Règles du séjour : {{rules}}

Droit applicable : droit français.`],
  mediateur: ['Médiateur de la consommation', `{{mediator_name}}
{{mediator_url}}`],
};
