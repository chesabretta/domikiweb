/* ==========================================================================
   sharpink — переключение языка (RU / EN / DE)

   Как устроено. В разметке у каждого переводимого элемента стоит
   data-i="ключ". Здесь лежит словарь: ключ → три строки. Переключение
   подставляет строку в innerHTML, меняет lang у <html>, заголовок вкладки
   и описание, запоминает выбор и шлёт событие «язык-сменился».

   Событие нужно двум другим скриптам: js/шапка.js разбирает слова первого
   экрана на отдельные буквы и после смены текста раскладывает их заново,
   а js/переносы.js ставит мягкие переносы и делает это только в русской
   версии. Поэтому этот файл подключается последним: к моменту его запуска
   оба слушателя уже стоят.

   Русский текст лежит и в разметке, и в словаре нарочно. В разметке он
   нужен поисковикам и на случай, если скрипт не загрузился; в словаре —
   чтобы переключение туда и обратно возвращало ровно то же самое.

   Немецкие и английские тексты вопросов, кейсов и отзыва взяты из её
   старой страницы (макет-структуры/index.html, словарь T): это её
   собственные переводы, а не мои. Остальное переведено здесь.
   ========================================================================== */

(function языки() {
  'use strict';

  var ЯЗЫКИ = ['ru', 'en', 'de'];
  var ПАМЯТЬ = 'sp-lang';

  var С = {

    /* ===== вкладка ======================================================= */
    title: {
      ru: 'sharpink · сайты для бизнеса и соцсетей',
      de: 'sharpink · Websites für Unternehmen und Social Media',
      en: 'sharpink · websites for businesses and social media'
    },
    desc: {
      ru: 'Сайты для небольших бизнесов и для тех, кто продаёт через соцсети.',
      de: 'Websites für kleine Unternehmen und für alle, die über Social Media verkaufen.',
      en: 'Websites for small businesses and for people who sell through social media.'
    },

    /* ===== шапка и подвал ================================================ */
    nav_cases:   { ru: 'Кейсы',     de: 'Arbeiten', en: 'Work' },
    nav_contact: { ru: 'Связаться', de: 'Kontakt',  en: 'Contact' },

    /* ===== первый экран ================================================== */
    h1: {
      ru: 'Собрали. Запустили. Работает.',
      de: 'Gebaut. Gestartet. Läuft.',
      en: 'Built. Launched. Working.'
    },
    w1: { ru: 'Собрали.', de: 'Gebaut.', en: 'Built.' },
    w1t: {
      ru: 'Всё готово за 14 дней: тексты, фото, домен, юридические страницы. У вас это займёт около часа на отправку материалов и правки.',
      de: 'Alles fertig in 14 Tagen: Texte, Fotos, Domain, Rechtsseiten. Sie brauchen dafür etwa eine Stunde — Material schicken und Korrekturen durchgeben.',
      en: 'Everything ready in 14 days: copy, photos, domain, legal pages. On your side it takes about an hour — sending materials and giving feedback.'
    },
    w2: { ru: 'Запустили.', de: 'Gestartet.', en: 'Launched.' },
    w2t: {
      ru: 'В день запуска вы получаете файл со всеми доступами на ваше имя и видео о том, как самому вносить правки и пользоваться.',
      de: 'Am Tag des Starts bekommen Sie eine Datei mit allen Zugängen auf Ihren Namen und ein Video, wie Sie selbst Änderungen machen.',
      en: 'On launch day you get a file with every login in your own name and a video showing how to make changes yourself.'
    },
    w3: { ru: 'Работает.', de: 'Läuft.', en: 'Working.' },
    w3t: {
      ru: 'У собранного мной онлайн-каталога за первый месяц пришло на 8 процентов больше дохода до покупки, чем у стандартных каталогов. Как это выглядит, смотрите ниже.',
      de: 'Ein von mir gebauter Online-Katalog hat im ersten Monat 8 Prozent mehr Umsatz bis zum Kauf gebracht als übliche Kataloge. Wie das aussieht, sehen Sie unten.',
      en: 'An online catalog I built brought 8 percent more revenue up to purchase in its first month than standard catalogs. See below how that looks.'
    },
    see: { ru: 'Смотреть ниже', de: 'Weiter unten ansehen', en: 'See it below' },

    /* ===== кейс и цифры ================================================== */
    cases_h: {
      ru: 'Как это выглядит на деле',
      de: 'Wie das in der Praxis aussieht',
      en: 'What it looks like in practice'
    },
    c1_h: {
      ru: 'Сайт вместо переписки',
      de: 'Website statt Chatverlauf',
      en: 'A site instead of a chat thread'
    },
    c1_p: {
      ru: 'Александр пишет учебники немецкого и продаёт их через TikTok. Раньше каждому, кто писал «хочу», уходило длинное сообщение с реквизитами, и <b>большинство до покупки не доходило</b>.',
      de: 'Alexander schreibt Deutsch-Lehrbücher und verkauft sie über TikTok. Früher bekam jeder, der „will haben“ schrieb, eine lange Nachricht mit Bankdaten — und <b>die meisten kamen nie bis zum Kauf</b>.',
      en: 'Alexander writes German textbooks and sells them through TikTok. Everyone who messaged “I want it” used to get a long message with bank details, and <b>most never made it to buying</b>.'
    },
    rev_q: {
      ru: '«Сайт получился невероятно красивым, современным и удобным. Всё выполнено профессионально, качественно и в кратчайшие сроки. Отдельно хочу отметить внимательность к деталям, ответственность и приятное общение на протяжении всей работы.»',
      de: '„Die Website ist unglaublich schön, modern und praktisch geworden. Alles wurde professionell, sorgfältig und in kürzester Zeit umgesetzt. Besonders möchte ich die Liebe zum Detail, die Zuverlässigkeit und die angenehme Kommunikation während der ganzen Arbeit hervorheben.“',
      en: '“The site turned out incredibly beautiful, modern and easy to use. Everything was done professionally, carefully and very fast. I especially want to mention the attention to detail, the reliability and how pleasant it was to work together the whole time.”'
    },
    rev_cap: {
      ru: 'Александр, Deutsch mit Alex',
      de: 'Alexander, Deutsch mit Alex · aus dem Russischen übersetzt',
      en: 'Alexander, Deutsch mit Alex · translated from Russian'
    },
    rev_big: {
      ru: 'В четыре раза чаще доходят до покупки.',
      de: 'Viermal so viele kommen bis zum Kauf.',
      en: 'Four times as many reach the purchase.'
    },
    st1: {
      ru: 'Доходят до оплаты на странице, которую собрали мы. Замер за три месяца после запуска, тот же товар и тот же трафик.',
      de: 'Kommen auf der Seite, die wir gebaut haben, bis zur Zahlung. Gemessen über drei Monate nach dem Start, gleiches Produkt, gleicher Traffic.',
      en: 'Reach payment on the page we built. Measured over three months after launch, same product, same traffic.'
    },
    st2: {
      ru: 'Обычная доля в интернет-магазине. Столько же было у Александра, пока заказ собирался в переписке вручную.',
      de: 'Üblicher Anteil in einem Onlineshop. Genauso viel war es bei Alexander, solange die Bestellung per Chat von Hand zusammenkam.',
      en: 'The usual share in an online store. Alexander had the same while orders were put together by hand in chat.'
    },

    /* ===== другие работы ================================================= */
    more_h: { ru: 'Другие работы', de: 'Weitere Arbeiten', en: 'More work' },
    view:   { ru: 'Посмотреть сайт', de: 'Website ansehen', en: 'View site' },

    k1_lab: {
      ru: 'Обучение для бьюти-мастеров, Ханау',
      de: 'Schulungen für Beauty-Artists in Hanau',
      en: 'Beauty training academy in Hanau'
    },
    k1_p: {
      ru: 'Всё, что ученицы обычно спрашивают в директ, собрано на одной странице: программа по дням, что входит в цену, ближайшие даты, ответы на частые вопросы и <b>запись на бесплатную консультацию</b>.',
      de: 'Alles, was Schülerinnen sonst per DM fragen, steht auf einer Seite: Ablauf pro Tag, was im Preis enthalten ist, die nächsten Termine, häufige Fragen und <b>die Anfrage für ein kostenloses Beratungsgespräch</b>.',
      en: 'Everything students usually ask in DMs is on one page: the day-by-day plan, what the price includes, upcoming dates, common questions and <b>a request form for a free consultation</b>.'
    },
    k1_in: {
      ru: 'программа и цены на странице<i>·</i>запись на консультацию',
      de: 'Ablauf und Preise auf der Seite<i>·</i>Anfrage für Beratung',
      en: 'plan and prices on the page<i>·</i>consultation request'
    },

    k2_lab: {
      ru: 'Мебельная студия, Алматы',
      de: 'Möbelstudio in Almaty',
      en: 'Furniture studio in Almaty'
    },
    k2_h: { ru: 'Кухни «Ясень»', de: 'Yasen Küchen', en: 'Yasen Kitchens' },
    k2_p: {
      ru: 'Первый вопрос в переписке всегда «сколько стоит». Здесь на него отвечает калькулятор: человек выбирает длину, столешницу и фурнитуру и сразу видит сумму. <b>Заявка уходит менеджеру уже с расчётом</b>.',
      de: 'Die erste Frage im Chat ist immer „Was kostet das?“. Hier beantwortet sie ein Rechner: Länge, Arbeitsplatte und Beschläge wählen, der Preis erscheint sofort. <b>Die Anfrage kommt beim Manager mit der fertigen Berechnung an</b>.',
      en: 'The first question in every chat is “how much?”. Here a calculator answers it: pick the length, worktop and hardware and see the price right away. <b>The request reaches the manager with the estimate attached</b>.'
    },
    k2_in: {
      ru: 'каталог с фильтрами<i>·</i>калькулятор цены<i>·</i>заявка с расчётом',
      de: 'Katalog mit Filtern<i>·</i>Preisrechner<i>·</i>Anfrage mit Berechnung',
      en: 'catalog with filters<i>·</i>price calculator<i>·</i>request with estimate'
    },

    k3_lab: {
      ru: 'Кровельная компания, Калифорния',
      de: 'Dachdeckerfirma in Kalifornien',
      en: 'Roofing company in California'
    },
    k3_p: {
      ru: 'Клиенты говорят по-испански и по-английски, поэтому сайт на двух языках. Позвонить или написать в WhatsApp можно с первого экрана, <b>номер искать не нужно</b>.',
      de: 'Die Kunden sprechen Spanisch und Englisch, deshalb ist die Seite zweisprachig. Anrufen oder per WhatsApp schreiben geht direkt vom ersten Bildschirm aus, <b>die Nummer muss niemand suchen</b>.',
      en: 'Their customers speak Spanish and English, so the site has both. Calling or messaging on WhatsApp works right from the first screen, <b>no hunting for the number</b>.'
    },
    k3_in: {
      ru: 'две языковые версии<i>·</i>заявки в WhatsApp',
      de: 'zwei Sprachversionen<i>·</i>Anfragen per WhatsApp',
      en: 'two language versions<i>·</i>requests via WhatsApp'
    },

    k4_lab: {
      ru: 'Кровельщик, Джорджия, США',
      de: 'Dachdecker in Georgia, USA',
      en: 'Roofer in Georgia, USA'
    },
    k4_p: {
      ru: 'После шторма кровельщик нужен срочно. На первом экране номер, кнопка сообщения, города, где они работают, и что <b>оценка бесплатная</b>.',
      de: 'Nach einem Sturm braucht man schnell einen Dachdecker. Auf dem ersten Bildschirm stehen Nummer, Nachrichten-Button, die Orte, in denen sie arbeiten, und dass <b>die Einschätzung kostenlos ist</b>.',
      en: 'After a storm people need a roofer fast. The first screen shows the number, a text button, the towns they cover and that <b>the estimate is free</b>.'
    },
    k4_in: {
      ru: 'звонок и сообщение с первого экрана<i>·</i>города работы',
      de: 'Anruf und Nachricht vom ersten Bildschirm<i>·</i>Einsatzorte',
      en: 'call and message from the first screen<i>·</i>service areas'
    },

    k5_lab: {
      ru: 'Кровельщик, Версаль, Франция',
      de: 'Dachdecker in Versailles, Frankreich',
      en: 'Roofer in Versailles, France'
    },
    k5_p: {
      ru: 'Весь сайт на французском. Сразу видно, чем занимается мастер и где работает, а <b>позвонить можно в одно нажатие</b>.',
      de: 'Die ganze Seite ist auf Französisch. Man sieht sofort, was der Handwerker macht und wo er arbeitet, und <b>anrufen geht mit einem Tippen</b>.',
      en: 'The whole site is in French. You see right away what he does and where he works, and <b>calling takes one tap</b>.'
    },
    k5_in: {
      ru: 'французская версия<i>·</i>звонок в одно нажатие',
      de: 'französische Version<i>·</i>Anruf mit einem Tippen',
      en: 'French version<i>·</i>one-tap call'
    },

    k6_lab: {
      ru: 'Строительная компания, Берлин',
      de: 'Bauunternehmen in Berlin',
      en: 'Construction company in Berlin'
    },
    k6_p: {
      ru: 'Заказчику важно понять, что одна компания ведёт весь проект и <b>не сорвёт сроки</b>. На сайте коротко о подходе, готовые объекты и форма, где можно описать свой проект.',
      de: 'Auftraggebern ist wichtig, dass eine Firma das ganze Projekt übernimmt und <b>die Termine hält</b>. Auf der Seite steht kurz der Ansatz, dazu fertige Objekte und ein Formular für das eigene Projekt.',
      en: 'Clients want to know that one company runs the whole project and <b>won’t blow the deadline</b>. The site has a short note on the approach, finished projects and a form to describe your own.'
    },
    k6_in: {
      ru: 'готовые объекты<i>·</i>форма под проект',
      de: 'fertige Objekte<i>·</i>Formular fürs Projekt',
      en: 'finished projects<i>·</i>project form'
    },

    k7_lab: {
      ru: 'Кровельщик, Амстердам',
      de: 'Dachdecker in Amsterdam',
      en: 'Roofer in Amsterdam'
    },
    k7_p: {
      ru: 'Когда течёт крыша, человек хочет знать, как быстро приедут. Поэтому сразу видно: <b>осмотр в течение 48&nbsp;часов</b>, гарантия и кнопка записи на бесплатный осмотр.',
      de: 'Wenn das Dach undicht ist, will man wissen, wie schnell jemand kommt. Deshalb sieht man sofort: <b>Besichtigung innerhalb von 48&nbsp;Stunden</b>, Garantie und ein Button für die kostenlose Besichtigung.',
      en: 'When the roof leaks, people want to know how fast someone can come. So it’s right there: <b>inspection within 48&nbsp;hours</b>, a warranty and a button to book a free inspection.'
    },
    k7_in: {
      ru: 'срок осмотра на странице<i>·</i>запись на осмотр',
      de: 'Termin der Besichtigung auf der Seite<i>·</i>Besichtigung buchen',
      en: 'inspection time on the page<i>·</i>book an inspection'
    },

    /* ===== как мы работаем =============================================== */
    how_h: { ru: 'Как мы работаем', de: 'Wie wir arbeiten', en: 'How we work' },

    p1_h: { ru: 'Половина суммы', de: 'Die Hälfte der Summe', en: 'Half the amount' },
    p1_t: {
      ru: 'На каждую оплату счёт, работаю официально в Германии.',
      de: 'Für jede Zahlung eine Rechnung, ich arbeite offiziell in Deutschland.',
      en: 'An invoice for every payment; I work officially registered in Germany.'
    },
    p2_h: { ru: 'Работа', de: 'Die Arbeit', en: 'The work' },
    p2_t: {
      ru: 'Срок идёт от предоплаты и ваших материалов. Точную дату называю, когда договорились, что входит, и дальше она не сдвигается.',
      de: 'Die Frist läuft ab Anzahlung und Ihren Materialien. Das genaue Datum nenne ich, sobald wir festgelegt haben, was dazugehört — danach verschiebt es sich nicht.',
      en: 'The clock starts with the deposit and your materials. I give the exact date once we have agreed on the scope, and it does not move after that.'
    },
    p3_h: {
      ru: 'Четыре круга правок и семь дней',
      de: 'Vier Korrekturrunden und sieben Tage',
      en: 'Four rounds of edits and seven days'
    },
    p3_t: {
      ru: 'Чтобы вы спокойно посмотрели и показали кому хотите.',
      de: 'Damit Sie alles in Ruhe ansehen und zeigen können, wem Sie wollen.',
      en: 'So you can look it over calmly and show it to whoever you like.'
    },
    p4_h: { ru: 'Вторая половина', de: 'Die zweite Hälfte', en: 'The second half' },
    p4_t: {
      ru: 'Платите, когда увидели готовый сайт и всё устроило. Не по вашим продажам и не «посмотрим потом», а по готовности.',
      de: 'Sie zahlen, wenn Sie die fertige Website gesehen haben und alles passt. Nicht nach Ihren Verkäufen und nicht „schauen wir später“, sondern nach Fertigstellung.',
      en: 'You pay once you have seen the finished site and you are happy with it. Not tied to your sales, not “we’ll see later” — tied to the work being done.'
    },
    p5_h: {
      ru: 'Домен и доступы ваши',
      de: 'Domain und Zugänge gehören Ihnen',
      en: 'The domain and logins are yours'
    },
    p5_t: {
      ru: 'Домен регистрируется на вас, хостинг тоже на ваш аккаунт. Уйти от меня можно в любой день, ничего не переносится и не выключается.',
      de: 'Die Domain wird auf Sie registriert, das Hosting läuft auch auf Ihr Konto. Sie können jeden Tag gehen, es muss nichts umgezogen oder abgeschaltet werden.',
      en: 'The domain is registered to you and the hosting sits on your own account. You can leave any day; nothing has to be moved or switched off.'
    },
    p6_h: { ru: 'Я на связи', de: 'Ich bleibe erreichbar', en: 'I stay reachable' },
    p6_t: {
      ru: 'Бесплатно исправляю, если что-то сломалось. Плюс видео, как самому поменять цену, фото или текст.',
      de: 'Wenn etwas kaputtgeht, behebe ich es kostenlos. Dazu ein Video, wie Sie Preis, Foto oder Text selbst ändern.',
      en: 'If something breaks, I fix it for free. Plus a video on changing a price, a photo or a line of text yourself.'
    },

    /* ===== кто это делает ================================================ */
    who_h: { ru: 'Кто это делает', de: 'Wer das macht', en: 'Who does this' },
    who_t: {
      ru: '<b>Ханна, 20&nbsp;лет, дизайнер-маркетолог.</b> Более 4&nbsp;лет обучения дизайну и маркетингу, основательница агентства sharpink в Германии.',
      de: '<b>Hanna, 20&nbsp;Jahre, Designerin und Marketerin.</b> Über 4&nbsp;Jahre Ausbildung in Design und Marketing, Gründerin der Agentur sharpink in Deutschland.',
      en: '<b>Hanna, 20, designer and marketer.</b> Over 4&nbsp;years of training in design and marketing, founder of the sharpink agency in Germany.'
    },

    /* ===== вопросы ======================================================= */
    faq_h: { ru: 'Вопросы', de: 'Fragen', en: 'Questions' },

    q1: {
      ru: 'Сколько времени это займёт?',
      de: 'Wie lange dauert das?',
      en: 'How long does it take?'
    },
    a1: {
      ru: 'Обычно до двух недель. Точную дату называю, когда мы договорились, что входит в работу, и дальше она не сдвигается.',
      de: 'Meistens bis zu zwei Wochen. Das genaue Datum nenne ich, sobald wir festgelegt haben, was dazugehört. Danach verschiebt es sich nicht.',
      en: 'Usually up to two weeks. I give you the exact date once we agree on the scope, and it does not move after that.'
    },
    q2: {
      ru: 'Как проходит оплата?',
      de: 'Wie läuft die Bezahlung?',
      en: 'How does payment work?'
    },
    a2: {
      ru: '50% перед началом и 50%, когда вы увидели готовый сайт и всё устроило. Сумму и сроки записываем в договор заранее.',
      de: '50 % vor dem Start und 50 %, wenn Sie die fertige Website gesehen haben und alles passt. Betrag und Zeitrahmen halten wir vorher im Vertrag fest.',
      en: '50% before we start and 50% once you have seen the finished site and you are happy with it. The amount and timeline go into the contract upfront.'
    },
    q3: {
      ru: 'Что нужно от меня?',
      de: 'Was brauchen Sie von mir?',
      en: 'What do you need from me?'
    },
    a3: {
      ru: 'Фото, товары и то, что вы сейчас пишете клиентам в личку. Если готовых текстов нет, напишу сама по вашим голосовым.',
      de: 'Fotos, Produkte und das, was Sie Kunden jetzt per DM schreiben. Wenn es noch keine Texte gibt, schreibe ich sie aus Ihren Sprachnachrichten.',
      en: 'Photos, products and what you currently tell customers in DMs. If there is no copy yet, I will write it from your voice notes.'
    },
    q4: {
      ru: 'Смогу сам что-то поменять после запуска?',
      de: 'Kann ich nach dem Launch selbst etwas ändern?',
      en: 'Can I change things myself after launch?'
    },
    a4: {
      ru: 'Да. Записываю видео, как поменять цену, фото или текст. 30&nbsp;дней после запуска я на связи и бесплатно исправляю, если что-то сломалось.',
      de: 'Ja. Ich nehme ein Video auf, wie Sie Preise, Fotos oder Texte ändern. 30&nbsp;Tage nach dem Launch bin ich erreichbar und behebe kostenlos, falls etwas nicht funktioniert.',
      en: 'Yes. I record a video showing how to change prices, photos or text. For 30&nbsp;days after launch I am reachable and fix anything that breaks for free.'
    },
    q5: {
      ru: 'Я работаю в Германии. Что с Impressum и Datenschutz?',
      de: 'Ich arbeite in Deutschland. Was ist mit Impressum und Datenschutz?',
      en: 'I work in Germany. What about Impressum and Datenschutz?'
    },
    a5: {
      ru: 'Обе страницы делаю сразу и ставлю ссылки внизу сайта. Данные для Impressum даёте вы.',
      de: 'Beide Seiten baue ich von Anfang an ein und verlinke sie im Footer. Die Angaben fürs Impressum kommen von Ihnen.',
      en: 'I build both pages in from the start and link them in the footer. The Impressum details come from you.'
    },

    /* ===== написать мне ================================================== */
    contact_h: { ru: 'Написать мне', de: 'Schreiben Sie mir', en: 'Message me' },
    contact_t: {
      ru: 'Расскажите в двух словах, что у вас сейчас и что хотите получить. Отвечу туда, куда вам удобно: в&nbsp;WhatsApp, в&nbsp;Telegram или почтой на <a class="связь__почта" href="mailto:info@sharpink.co">info@sharpink.co</a>.',
      de: 'Erzählen Sie in zwei Sätzen, was Sie jetzt haben und was Sie bekommen möchten. Ich antworte dort, wo es Ihnen passt: per&nbsp;WhatsApp, per&nbsp;Telegram oder per Mail an <a class="связь__почта" href="mailto:info@sharpink.co">info@sharpink.co</a>.',
      en: 'Tell me in a couple of lines what you have now and what you want to get. I will answer wherever suits you: on&nbsp;WhatsApp, on&nbsp;Telegram or by email at <a class="связь__почта" href="mailto:info@sharpink.co">info@sharpink.co</a>.'
    }
  };

  /* Подписи к снимкам. Их не видно глазами, но их читают вслух программы
     для незрячих и поисковики, поэтому они переводятся тоже. Ключ стоит
     в data-alt у <img>, а сам alt остаётся русским в разметке */
  var ПОДПИСИ = {
    alt1: {
      ru: 'Страница Deutsch mit Alex: учебники немецкого с пробными страницами и заказом в WhatsApp',
      de: 'Seite von Deutsch mit Alex: Deutsch-Lehrbücher mit Leseproben und Bestellung per WhatsApp',
      en: 'Deutsch mit Alex page: German textbooks with sample pages and ordering on WhatsApp'
    },
    alt2: {
      ru: 'Страница AC Cosmetics Academy: программа обучения, цены и запись на консультацию',
      de: 'Seite der AC Cosmetics Academy: Schulungsablauf, Preise und Anfrage für ein Beratungsgespräch',
      en: 'AC Cosmetics Academy page: course plan, prices and a consultation request'
    },
    alt3: {
      ru: 'Каталог кухонь «Ясень» с фильтрами и калькулятором цены',
      de: 'Küchenkatalog „Yasen“ mit Filtern und Preisrechner',
      en: 'Yasen kitchen catalog with filters and a price calculator'
    },
    alt4: {
      ru: 'Сайт MC Roofing Massive на двух языках с заявками в WhatsApp',
      de: 'Website von MC Roofing Massive in zwei Sprachen mit Anfragen per WhatsApp',
      en: 'MC Roofing Massive site in two languages with requests via WhatsApp'
    },
    alt5: {
      ru: 'Сайт FEG Construction: номер, кнопка сообщения и города работы на первом экране',
      de: 'Website von FEG Construction: Nummer, Nachrichten-Button und Einsatzorte auf dem ersten Bildschirm',
      en: 'FEG Construction site: number, text button and service areas on the first screen'
    },
    alt6: {
      ru: 'Сайт TWATI Construction на французском со звонком в одно нажатие',
      de: 'Website von TWATI Construction auf Französisch, Anruf mit einem Tippen',
      en: 'TWATI Construction site in French with a one-tap call'
    },
    alt7: {
      ru: 'Сайт Valmont Construction: готовые объекты и форма под проект',
      de: 'Website von Valmont Construction: fertige Objekte und Formular fürs Projekt',
      en: 'Valmont Construction site: finished projects and a project form'
    },
    alt8: {
      ru: 'Сайт Apex Roofing: срок осмотра и запись на бесплатный осмотр',
      de: 'Website von Apex Roofing: Termin der Besichtigung und Buchung einer kostenlosen Besichtigung',
      en: 'Apex Roofing site: inspection time and booking a free inspection'
    },
    alt9: {
      ru: 'Ханна, основательница sharpink',
      de: 'Hanna, Gründerin von sharpink',
      en: 'Hanna, founder of sharpink'
    }
  };

  /* ===== применение ====================================================== */

  function описание(текст) {
    var м = document.querySelector('meta[name="description"]');
    if (!м) {
      м = document.createElement('meta');
      м.setAttribute('name', 'description');
      document.head.appendChild(м);
    }
    м.setAttribute('content', текст);
  }

  function поставить(язык) {
    var узлы = document.querySelectorAll('[data-i]');
    for (var i = 0; i < узлы.length; i++) {
      var ключ = узлы[i].getAttribute('data-i');
      var строки = С[ключ];
      if (!строки) continue;
      var текст = строки[язык];
      if (текст == null) continue;
      узлы[i].innerHTML = текст;
    }
    var снимки = document.querySelectorAll('[data-alt]');
    for (var k = 0; k < снимки.length; k++) {
      var подпись = ПОДПИСИ[снимки[k].getAttribute('data-alt')];
      if (подпись && подпись[язык]) снимки[k].setAttribute('alt', подпись[язык]);
    }
    document.documentElement.setAttribute('lang', язык);
    if (С.title[язык]) document.title = С.title[язык];
    if (С.desc[язык]) описание(С.desc[язык]);
  }

  function отметить(язык) {
    var кнопки = document.querySelectorAll('.языки__кн');
    for (var i = 0; i < кнопки.length; i++) {
      var свой = (кнопки[i].getAttribute('data-язык') || '').toLowerCase();
      кнопки[i].classList.toggle('-есть', свой === язык);
      кнопки[i].setAttribute('aria-pressed', свой === язык ? 'true' : 'false');
    }
  }

  var сейчас = (document.documentElement.getAttribute('lang') || 'ru').slice(0, 2);

  function применить(язык, запомнить) {
    поставить(язык);
    отметить(язык);
    сейчас = язык;
    if (запомнить) {
      try { localStorage.setItem(ПАМЯТЬ, язык); } catch (e) {}
    }
    /* остальные скрипты сами решают, что им делать: шапка раскладывает
       слова на буквы заново, переносы ставятся только в русской версии */
    dispatchEvent(new CustomEvent('язык-сменился', { detail: язык }));
  }

  /* столько текст гаснет и столько же возвращается. То же число стоит
     в стилях у [data-i]; разъедутся — будет видно подмену */
  var ПЕРЕХОД = 240;
  var меняем = false;

  function сменить(язык, запомнить) {
    if (ЯЗЫКИ.indexOf(язык) < 0 || меняем) return;

    var тихо = window.matchMedia
      && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (тихо) { применить(язык, запомнить); return; }

    меняем = true;
    document.documentElement.classList.add('-язык-меняется');

    setTimeout(function () {
      применить(язык, запомнить);
      /* два кадра перед возвратом: в первом браузер раскладывает новый
         текст, и только со второго ему есть от чего вести переход.
         Снять класс сразу — и новый текст просто появится без плавности */
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          document.documentElement.classList.remove('-язык-меняется');
          меняем = false;
        });
      });
    }, ПЕРЕХОД);
  }

  /* выбор при загрузке: адрес сильнее памяти, память сильнее разметки.
     Язык браузера нарочно не читается: страница русская по умолчанию,
     и подмена языка без просьбы человека сбивает с толку */
  function выбрать() {
    var из = (location.search.match(/[?&]lang=([a-z]{2})/i) || [])[1];
    if (из && ЯЗЫКИ.indexOf(из.toLowerCase()) >= 0) return из.toLowerCase();
    try {
      var п = localStorage.getItem(ПАМЯТЬ);
      if (п && ЯЗЫКИ.indexOf(п) >= 0) return п;
    } catch (e) {}
    return сейчас;
  }

  function завести() {
    var кнопки = document.querySelectorAll('.языки__кн');
    for (var i = 0; i < кнопки.length; i++) {
      кнопки[i].addEventListener('click', function () {
        var язык = (this.getAttribute('data-язык') || '').toLowerCase();
        if (язык && язык !== сейчас) сменить(язык, true);
      });
    }

    var надо = выбрать();
    /* при загрузке подменяем сразу, без гашения: иначе человек успел бы
       увидеть русский текст и только потом его подмену.
       Если язык и так русский, не трогаем ничего: разметка уже русская,
       а лишняя подстановка стёрла бы разложенные на буквы слова */
    if (надо !== сейчас) применить(надо, false);
    else отметить(сейчас);
  }

  if (document.readyState === 'loading') {
    addEventListener('DOMContentLoaded', завести, { once: true });
  } else {
    завести();
  }
})();
