// Служебный кабинет: простой и без красоты, зато целиком рабочий.
import { admin, login } from '/lib/api.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = (c) => new Intl.NumberFormat('ru', { style: 'currency', currency: 'EUR' }).format(c / 100);
const day = (d) => new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const cents = (v) => Math.round(Number(String(v).replace(',', '.')) * 100);
const LANG = { de: 'Немецкий', ru: 'Русский', uk: 'Украинский', fr: 'Французский' };
const TABS = { bookings: 'Брони', calendar: 'Календарь', content: 'Содержимое', invoices: 'Счета', settings: 'Настройки' };
const ST = { hold: 'гость вводит карту', request: 'ждёт вашего решения', confirmed: 'подтверждена', declined: 'отклонена', cancelled: 'отменена' };
const LETTER = { confirmed: 'Подтверждение', remind_second: 'Напоминание о второй половине', arrival: 'Что взять и как доехать', code: 'Коды шлагбаума и ключного бокса', review: 'Просьба об отзыве' };
const MAILST = { sent: 'ушло', queued: 'в очереди', sending: 'уходит', failed: 'ошибка', not_sent: 'не ушло: почта не подключена' };
const HOW = { card: 'картой', transfer: 'переводом', cash: 'наличными' };
let me, C, tab = 'bookings', lang = 'ru', all = false, cal = null;

let timer;
function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(timer); timer = setTimeout(() => (e.hidden = true), 7000); }
const hn = (id) => { const t = C.texts[`house.${id}.name`]; return t?.ru || t?.de || `№ ${id}`; };
const houses = (sel) => C.houses.map((h) => `<option value="${h.id}" ${h.id === sel ? 'selected' : ''}>${esc(hn(h.id))}</option>`).join('');
const inp = (name, label, value = '', type = 'text', more = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${more}></label>`;
const langs = () => `<div class="bar">${Object.entries(LANG).map(([k, v]) => `<button data-do="lang" data-v="${k}" aria-pressed="${k === lang}">${v}</button>`).join('')}</div>`;

/* ---------- каркас ---------- */
async function start() {
  try { me = await admin('GET', 'me'); } catch (e) { if (e.status === 401) return loginPage(); throw e; }
  await draw();
}
function loginPage() {
  $('#app').innerHTML = `<form class="narrow" data-form="login"><h1>Вход в кабинет</h1><p>${inp('login', 'Логин', '', 'text', 'autocomplete="username" required')}</p><p>${inp('password', 'Пароль', '', 'password', 'autocomplete="current-password" required')}</p><button class="k">Войти</button></form>`;
}
async function draw(keep) {
  const y = keep ? scrollY : 0;
  C = await admin('GET', 'content');
  const html = await PAGES[tab]();
  const warn = [
    me.stripe === 'off' && 'Stripe не подключён: карты и счета не работают, с сайта приходят заявки без оплаты.',
    me.stripe !== 'off' && !me.webhook && 'Нет STRIPE_WEBHOOK_SECRET: оплата второй половины и возвраты не отметятся сами.',
    me.stripe === 'test' && 'Stripe в тестовом режиме: деньги ненастоящие.',
    me.mail === 'off' && 'Почта не подключена: письма никуда не уходят.',
    me.mail === 'test' && 'Почта в тестовом режиме: все письма идут на один адрес.',
    !C.settings.notify.owner_email && 'Не указана почта хозяйки (Настройки): напоминания не придут.',
  ].filter(Boolean);
  $('#app').innerHTML = `<div class="bar sp"><h1>Кабинет</h1><button data-do="logout">Выйти</button></div><nav class="bar">${Object.entries(TABS).map(([k, v]) => `<button data-do="tab" data-v="${k}" aria-pressed="${k === tab}">${v}</button>`).join('')}</nav>${warn.length ? `<div class="warn">${warn.join('<br>')}</div>` : ''}${html}`;
  scrollTo(0, y);
}

/* ---------- брони ---------- */
const payLine = (b) => ['first', 'second'].filter((p) => b[p] > 0).map((p) => `${!b.second ? 'Вся сумма' : p === 'first' ? 'Первая половина' : 'Вторая половина'} ${eur(b[p])}: ${b[`${p}_paid_at`] ? `оплачена ${HOW[b[`${p}_method`]]}` : p === 'second' && b.second_due ? `до ${day(b.second_due)}` : 'не оплачена'}`).join('<br>');
const btn = (act, b, text, cls = '') => `<button class="${cls}" data-do="${act}" data-id="${b.id}">${text}</button>`;
const card = (b) => `<div class="card ${b.status === 'request' ? 'new' : ''}"><b>${esc(b.name)}</b>, ${esc(hn(b.house_id))}<br>${day(b.from)} - ${day(b.to)}, ночей ${b.nights}. ${eur(b.total)}<br>
<span class="mut">${ST[b.status]}, ${b.source === 'site' ? 'с сайта' : 'заведена вручную'}. Взрослых ${b.adults}, детей ${b.children}</span><br>${payLine(b)}
${b.invoice?.number ? `<br>Счёт ${esc(b.invoice.number)}${b.invoice_sent ? ', отправлен' : ''}: <a href="${esc(b.invoice.pdf)}" target="_blank" rel="noopener">PDF</a>, <a href="${esc(b.invoice.url)}" target="_blank" rel="noopener">открыть</a>` : ''}
${b.refunded ? `<br>Возвращено картой: ${eur(b.refunded)}` : ''}${b.invoice_error ? `<p class="bad">Счёт не выписан: ${esc(b.invoice_error)}</p>` : ''}
<br>${[b.phone && `<a href="tel:${esc(b.phone.replace(/[^\d+]/g, ''))}">${esc(b.phone)}</a>`, b.email && `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>`, esc(b.address)].filter(Boolean).join(', ')}
${b.comment ? `<br>Комментарий: ${esc(b.comment)}` : ''}${b.owner_note ? `<br>Заметка: ${esc(b.owner_note)}` : ''}
${b.letters?.length ? `<details><summary>Письма гостю</summary>${b.letters.map((l) => `<div>${LETTER[l.kind]}: ${l.status === 'planned' ? `${day(l.date)}${l.time ? ` в ${l.time}` : ''}${l.kind === 'code' && (!C.settings.codes.gate_code || (!b.door_code && !C.houses.find((h) => h.id === b.house_id)?.door_code)) ? ', <b class="bad">не хватает кода, впишите в Настройках</b>' : ''}` : MAILST[l.status]}</div>`).join('')}</details>` : ''}
${['request', 'confirmed'].includes(b.status) ? `<form class="bar" data-form="code" data-id="${b.id}"><label>Свой код ключного бокса для этой брони<input name="door_code" value="${esc(b.door_code)}" placeholder="${esc(C.houses.find((h) => h.id === b.house_id)?.door_code || 'как у домика')}"></label><button>Сохранить код</button></form>` : ''}
<div class="bar">${b.status === 'request' ? btn('confirm', b, 'Подтвердить', 'k') + btn('decline', b, 'Отклонить') : ''}
${b.status === 'confirmed' && !b.first_paid_at && b.first ? btn('first', b, b.second ? 'Первая половина пришла' : 'Оплата пришла', 'k') : ''}${b.status === 'confirmed' && b.first_paid_at && !b.second_paid_at && b.second ? btn('second', b, 'Вторая половина пришла', 'k') : ''}
${b.status === 'confirmed' ? btn('cancel', b, 'Отменить бронь') : ''}${b.status === 'confirmed' && me.stripe !== 'off' && (!b.invoice?.number || b.invoice_error) ? btn('invoice', b, b.invoice_error ? 'Повторить счёт' : 'Выписать счёт') : ''}
${b.status === 'confirmed' && b.email ? btn('send', b, 'Отправить гостю ещё раз') : ''}</div></div>`;
const PAGES = {
  async bookings() {
    const [{ bookings }, { waitlist }] = await Promise.all([admin('GET', `bookings${all ? '?all=1' : ''}`), admin('GET', 'waitlist')]);
    return `<h2>${all ? 'Все брони' : 'Текущие и будущие'}</h2><button data-do="all">${all ? 'Только текущие' : 'Показать прошедшие и отменённые'}</button>${bookings.map(card).join('') || '<p>Пока пусто.</p>'}
<h2>Добавить бронь после звонка</h2><form data-form="new" class="grid"><label>Домик<select name="house_id">${houses()}</select></label>${inp('from', 'Заезд', '', 'date', 'required')}${inp('to', 'Выезд', '', 'date', 'required')}${inp('adults', 'Взрослые', 2, 'number', 'min="1"')}${inp('children', 'Дети', 0, 'number', 'min="0"')}
${inp('total', 'Сумма, €', '', 'text', 'inputmode="decimal" required')}${inp('name', 'Имя', '', 'text', 'required')}${inp('phone', 'Телефон', '', 'tel')}${inp('email', 'Почта (для счёта и писем)', '', 'email')}${inp('address', 'Адрес (для счёта)')}<label>Язык писем<select name="lang">${Object.entries(LANG).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>${inp('owner_note', 'Заметка для себя')}
<button type="button" data-do="calc">Посчитать сумму</button><button class="k">Добавить</button></form>
<h2>Лист ожидания</h2>${waitlist.map((w) => `<div class="card"><b>${esc(w.contact)}</b> ${esc(w.name)}<br>${esc(hn(w.house_id))}, ${day(w.date_from)} - ${day(w.date_to)}<br>${w.free ? '<b>Даты свободны, можно предложить</b>' : 'пока занято'}${w.status === 'offered' ? ', уже предлагали' : ''}<div class="bar">${w.status === 'waiting' ? `<button data-do="offered" data-id="${w.id}">Предложила</button>` : ''}<button data-do="waitdone" data-id="${w.id}">Убрать</button></div></div>`).join('') || '<p>Никого нет.</p>'}`;
  },

  /* ---------- календарь ---------- */
  async calendar() {
    const { nights } = await admin('GET', 'calendar');
    cal ||= { house: C.houses[0]?.id, month: (C.seasons.map((s) => s.date_from).sort()[0] || new Date().toISOString()).slice(0, 7), close: new Set(), open: new Set(), period: false, edge: null };
    const now = new Date().toISOString().slice(0, 7); if (cal.month < now) cal.month = now;
    cal.nights = new Map(nights.filter((n) => n.house_id === cal.house).map((n) => [n.night, n]));
    return `<h2>Закрыть или открыть даты</h2><div class="bar">${C.houses.map((h) => `<button data-do="chouse" data-v="${h.id}" aria-pressed="${h.id === cal.house}">${esc(hn(h.id))}</button>`).join('')}</div>
<p>Нажмите на число, чтобы закрыть или открыть его. Чёрное: закрыли вы. Голубое: бронь. Жёлтое: заявка или идёт оплата.</p><div id="cal">${calHtml()}</div>`;
  },

  /* ---------- содержимое ---------- */
  async content() {
    const t = (k) => esc(C.texts[k]?.[lang] || '');
    const area = (k, label) => `<label>${label}<textarea data-text="${k}">${t(k)}</textarea></label>`;
    const save = '<button class="k" data-do="texts">Сохранить тексты</button>';
    const pics = (list) => `<div class="pics">${list.map((p) => `<div><img src="/photo/${p.id}" alt=""><input data-text="photo.${p.id}" value="${t(`photo.${p.id}`)}" placeholder="Подпись" aria-label="Подпись"><button data-do="delphoto" data-v="${p.id}">Удалить</button></div>`).join('')}</div>`;
    const up = (kind, id = '') => `<label>Добавить фото<input type="file" accept="image/*" multiple data-up="${kind}" data-id="${id}"></label>`;
    return `<h2>Цены и сезоны</h2><p>Если строки перекрываются, действует более короткая: так задают цену на отдельные выходные.</p>
${C.houses.map((h) => `<h3>${esc(hn(h.id))}</h3>${C.seasons.filter((s) => s.house_id === h.id).map((s) => seasonForm(h.id, s)).join('')}${seasonForm(h.id)}`).join('')}
<h2>Тексты</h2><p>Правка меняет только выбранный язык.</p>${langs()}
${C.houses.map((h) => `<h3>${esc(hn(h.id))}</h3><div class="grid">${Object.entries(C.fields.house).map(([k, v]) => area(`house.${h.id}.${k}`, v)).join('')}</div>${pics(C.photos.filter((p) => p.house_id === h.id))}${up('house', h.id)}
<form class="grid" data-form="house" data-id="${h.id}">${inp('beds', 'Спальных мест', h.beds, 'number', 'min="1"')}${inp('area_m2', 'Площадь, м²', h.area_m2 || '', 'number')}${inp('tags', 'Метки через запятую', h.tags.join(', '))}${inp('position', 'Порядок', h.position, 'number')}<label><input type="checkbox" name="active" ${h.active ? 'checked' : ''}> Показывать на сайте</label><button>Сохранить домик</button></form>`).join('')}
<h3>Страница</h3><div class="grid">${Object.entries(C.fields.text).flatMap(([g, f]) => Object.entries(f).map(([k, v]) => area(`${g}.${k}`, v))).join('')}</div><div class="bar">${save}</div>
<h2>Фото места и скриншоты отзывов</h2>${pics(C.photos.filter((p) => p.kind === 'place'))}${up('place')}<h3>Отзывы</h3>${pics(C.photos.filter((p) => p.kind === 'review'))}${up('review')}
${C.reviews.map((r) => `<div class="card"><b>${esc(r.author)}</b><pre>${esc(r.body)}</pre><button data-do="delreview" data-id="${r.id}">Удалить</button></div>`).join('')}
<form class="grid" data-form="review">${inp('author', 'Кто написал', '', 'text', 'required')}<label>Отзыв<textarea name="body" required></textarea></label><button>Добавить отзыв</button></form>
${settingsForm('contact', 'Контакты на сайте')}${settingsForm('rates', 'Ставки и предоплата')}${settingsForm('terms', 'Сроки и время заезда')}
${me.dev || C.houses.length < 3 ? `<h2>Новый домик</h2><p>Название, описание и цены появятся выше после добавления.</p><form class="grid" data-form="house">${inp('beds', 'Спальных мест', 2, 'number', 'min="1"')}${inp('area_m2', 'Площадь, м²', '', 'number')}<button>Добавить</button></form>` : ''}`;
  },

  /* ---------- счета ---------- */
  async invoices() {
    const { bookings } = await admin('GET', 'bookings?all=1');
    const list = bookings.filter((b) => b.invoice || b.status === 'confirmed');
    const y = new Date().getFullYear();
    return `<h2>Для бухгалтера</h2><form data-form="export" class="grid">${inp('from', 'Заезды с', `${y}-01-01`, 'date', 'required')}${inp('to', 'по', `${y + 1}-12-31`, 'date', 'required')}<button class="k">Скачать таблицу Excel</button></form><h2>Счета</h2>${list.map(card).join('') || '<p>Счетов пока нет.</p>'}`;
  },

  /* ---------- настройки ---------- */
  async settings() {
    const [stats, { emails }] = await Promise.all([admin('GET', 'stats?days=30'), admin('GET', 'emails')]);
    const n = (e) => stats.events.find((x) => x.event === e)?.n || 0;
    return `<h2>Коды для гостей</h2><p>Уходят гостю в день заезда. На сайте не показываются. Без кода письмо не уйдёт, а вам придёт предупреждение.</p><form class="grid" data-form="codes">${inp('gate', 'Код шлагбаума', C.settings.codes.gate_code)}${C.houses.map((h) => inp(`box${h.id}`, `Ключный бокс: ${esc(hn(h.id))}`, h.door_code)).join('')}<button class="k">Сохранить коды</button></form>
${settingsForm('notify', 'Куда писать хозяйке')}${settingsForm('business', 'Реквизиты для счетов и документов')}
<h2>Тексты писем гостям</h2><p>Правьте прямо здесь. Чтобы вернуть стандартный текст, очистите поле и сохраните. В двойных скобках то, что подставится само: name имя, house домик, from и to даты, checkin и checkout время, gate код шлагбаума и box код ключного бокса (оба только в письме с кодами), bring что взять, address, car, train, phone.</p>${langs()}
${Object.entries(C.fields.mail).map(([k, title]) => `<details><summary>${title}</summary><label>Тема<input data-text="mail.${k}.subject" value="${esc(C.texts[`mail.${k}.subject`]?.[lang] || C.defaults.mail[k][lang][0])}"></label><label>Текст<textarea class="tall" data-text="mail.${k}.body">${esc(C.texts[`mail.${k}.body`]?.[lang] || C.defaults.mail[k][lang][1])}</textarea></label></details>`).join('')}<div class="bar"><button class="k" data-do="texts">Сохранить письма</button></div>
<h2>Статистика за 30 дней</h2><p>Заходов: ${n('visit')}. Нажали WhatsApp: ${n('whatsapp')}, позвонить: ${n('call')}, забронировать: ${n('book_open')}.</p><p>Откуда: ${stats.sources.map((s) => `${esc(s.source)} ${s.n}`).join(', ') || 'пока нет данных'}</p>
<h2>Последние письма</h2><div class="scroll"><table><tr><th>Кому</th><th>Письмо</th><th>Состояние</th></tr>${emails.map((m) => `<tr><td>${esc(m.recipient)}</td><td><details><summary>${esc(m.subject)}</summary><pre>${esc(m.body)}</pre></details></td><td>${{ sent: 'ушло', queued: 'в очереди', sending: 'уходит', failed: 'ошибка', not_sent: 'не отправлено' }[m.status]}${m.error ? `<br><span class="mut">${esc(m.error)}</span>` : ''}</td></tr>`).join('')}</table></div>
${me.dev ? `<h2>Проверка расписания (только при разработке)</h2><form data-form="tasks" class="grid">${inp('today', 'Сделать вид, что сегодня', '', 'date', 'required')}${inp('time', 'и время во Франции', '09:00', 'time', 'required')}<button>Прогнать напоминания</button></form>` : ''}`;
  },
};
const NAMES = { included_guests: 'Гостей входит в цену', extra_adult: 'Доплата за взрослого, ночь', extra_child: 'Доплата за ребёнка, ночь', child_max_age: 'Ребёнок до, лет', cleaning: 'Уборка', cleaning_mode: 'Уборка в расчёте', deposit: 'Залог', deposit_mode: 'Когда залог', tax_adult: 'Курортный сбор, взрослый, ночь', tax_mode: 'Кто берёт сбор', prepay_percent: 'Предоплата, %',
  full_days: 'Вся сумма сразу, если до заезда меньше, дней',
  hold_minutes: 'Держать даты на оплату картой, минут', first_reminder_days: 'Нет первой половины: письмо хозяйке через, дней', guest_reminder_days: 'и гостю через, дней', second_reminder_days: 'Напомнить о второй половине за, дней', second_due_days: 'Срок второй половины за, дней', checkin_time: 'Заезд с', checkout_time: 'Выезд до', info_days: 'Письмо «что взять и как доехать» за, дней', code_hours: 'Письмо с кодами за, часов до заезда',
  phone: 'Телефон', whatsapp: 'WhatsApp, только цифры', email: 'Почта, сюда придут ответы гостей', instagram: 'Instagram, ссылка', facebook: 'Facebook, ссылка', site_author: 'Кто сделал сайт', name: 'Имя и фамилия как в регистрации', address: 'Адрес предприятия', siret: 'SIRET', status: 'Статус', vat_note: 'Строка про НДС', holder: 'Получатель перевода', iban: 'IBAN', bic: 'BIC', hosting: 'Хостинг', mediator_name: 'Медиатор', mediator_url: 'Сайт медиатора', owner_email: 'Почта хозяйки' };
const CHOICE = { cleaning_mode: { extra: 'отдельной строкой', included: 'уже в цене' }, deposit_mode: { booking: 'вместе с бронью', arrival: 'на месте', none: 'без залога' }, tax_mode: { owner: 'хозяйка, в расчёте', camping: 'кемпинг на въезде', none: 'не показывать' } };
const MONEY = ['extra_adult', 'extra_child', 'cleaning', 'deposit', 'tax_adult'];
function settingsForm(sec, title) {
  return `<h2>${title}</h2><form data-form="settings" data-id="${sec}" class="grid">${Object.entries(C.settings[sec]).map(([k, v]) => {
      const label = NAMES[k] || k;
      if (C.choices[k]) return `<label>${label}<select name="${k}">${C.choices[k].map((c) => `<option value="${c}" ${c === v ? 'selected' : ''}>${CHOICE[k][c]}</option>`).join('')}</select></label>`;
      if (MONEY.includes(k)) return inp(k, `${label}, €`, (v / 100).toFixed(2), 'text', 'data-money inputmode="decimal"');
      return inp(k, label, v, k.endsWith('_time') ? 'time' : typeof v === 'number' ? 'number' : 'text');
    }).join('')}<button class="k">Сохранить</button></form>`;
}
const seasonForm = (house, s) => `<form class="grid card" data-form="season" data-id="${s?.id || ''}"><input type="hidden" name="house_id" value="${house}">${inp('from', 'С', s?.date_from, 'date', 'required')}${inp('to', 'По (последняя ночь)', s?.date_to, 'date', 'required')}${inp('price', 'За ночь, €', s ? (s.price_cents / 100).toFixed(2) : '', 'text', 'inputmode="decimal" required')}${inp('min_nights', 'Минимум ночей', s?.min_nights || 2, 'number', 'min="1"')}<div class="bar"><button>${s ? 'Сохранить' : 'Добавить строку'}</button>${s ? `<button type="button" data-do="delseason" data-id="${s.id}">Удалить</button>` : ''}</div></form>`;

function calHtml() {
  const first = cal.month + '-01', pad = (new Date(first).getUTCDay() + 6) % 7, today = new Date().toISOString().slice(0, 10);
  let html = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((d) => `<span>${d}</span>`).join('') + '<span></span>'.repeat(pad);
  for (let d = first; d.startsWith(cal.month); d = add(d, 1)) {
    const n = cal.nights.get(d), shut = cal.close.has(d) || (n && !n.booking_id && !cal.open.has(d));
    const cls = n?.booking_id ? (n.status === 'confirmed' ? 'book' : 'ask') : shut ? 'shut' : '';
    html += `<button data-do="day" data-v="${d}" class="${cls} ${cal.edge === d ? 'edge' : ''}" ${n?.booking_id || d < today ? 'disabled' : ''} title="${esc(n?.name || '')}" aria-label="${day(d)}${n?.booking_id ? ', бронь ' + esc(n.name) : shut ? ', закрыто' : ', свободно'}">${+d.slice(8)}</button>`;
  }
  const changes = cal.close.size + cal.open.size;
  return `<div class="bar"><button data-do="month" data-v="-1" aria-label="Назад">‹</button><b>${new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(first))}</b><button data-do="month" data-v="1" aria-label="Вперёд">›</button></div><div class="cal">${html}</div>
<div class="bar"><button data-do="period" aria-pressed="${cal.period}">Закрыть период</button><button class="k" data-do="savecal" ${changes ? '' : 'disabled'}>Сохранить${changes ? ` (${changes})` : ''}</button></div>${cal.period ? `<p>${cal.edge ? 'Теперь последнее число' : 'Отметьте первое число'}</p>` : ''}`;
}
function toggle(d, forceClose) {
  const n = cal.nights.get(d);
  if (n?.booking_id) return;
  if (n) { if (!forceClose && !cal.open.has(d)) cal.open.add(d); else cal.open.delete(d); }
  else if (!forceClose && cal.close.has(d)) cal.close.delete(d); else cal.close.add(d);
}

/* ---------- кнопки ---------- */
const go = (path, body, msg) => async () => { const r = await admin('POST', path, body || {}); toast(msg); await draw(true); return r; };
function after(r) {
  const w = (r.waitlist || []).filter((x) => x.free).map((x) => x.contact);
  const f = r.refund;
  const text = ['Даты снова открыты.', w.length && `Можно предложить: ${w.join(', ')}.`, f?.transfer && `Верните переводом ${eur(f.transfer)} по условиям отмены.`, f?.card && (f.fee === null ? `Картой оплачено ${eur(f.card)}. Возврат в Stripe, минус комиссия: её видно там у платежа.` : `Картой оплачено ${eur(f.card)}, комиссия Stripe ${eur(f.fee)}. Вернуть в Stripe: ${eur(f.card_refund)}, если по условиям отмены возврат полный.`)].filter(Boolean).join(' ');
  if (f?.stripe_url && confirm(`${text}\n\nОткрыть Stripe?`)) open(f.stripe_url, '_blank', 'noopener'); else toast(text);
}
const ACT = {
  tab: (d) => { tab = d.v; cal = null; return draw(); },
  all: () => { all = !all; return draw(true); },
  lang: (d) => { lang = d.v; return draw(true); },
  logout: async () => { await admin('POST', 'logout'); loginPage(); },
  confirm: (d) => go(`bookings/${d.id}/confirm`, null, 'Подтверждено. Счёт и письмо отправляются гостю')(),
  decline: async (d) => { if (!confirm('Отклонить заявку и открыть даты?')) return; const r = await admin('POST', `bookings/${d.id}/decline`, {}); await draw(true); after(r); },
  cancel: async (d) => { if (!confirm('Отменить бронь? Даты откроются, гость получит письмо, счёт закроется. Вернуть бронь обратно нельзя.')) return; const r = await admin('POST', `bookings/${d.id}/cancel`, {}); await draw(true); after(r); },
  first: (d) => paid(d.id, 'first'), second: (d) => paid(d.id, 'second'),
  invoice: async (d) => { const r = await admin('POST', `bookings/${d.id}/invoice`, {}); await draw(true); toast(r.booking.invoice_error ? 'Не получилось: ' + r.booking.invoice_error : 'Счёт выписан'); },
  send: (d) => go(`bookings/${d.id}/send`, null, 'Письмо отправляется')(),
  offered: async (d) => { await admin('PUT', `waitlist/${d.id}`, { status: 'offered' }); await draw(true); },
  waitdone: async (d) => { await admin('PUT', `waitlist/${d.id}`, { status: 'done' }); await draw(true); },
  calc: async (_, el) => {
    const f = Object.fromEntries(new FormData(el.form));
    const res = await fetch('/api/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ house_id: +f.house_id, from: f.from, to: f.to, adults: +f.adults, children: +f.children }) });
    const q = await res.json();
    if (!res.ok) return toast(q.error.message);
    if (q.total) el.form.total.value = (q.total / 100).toFixed(2);
    toast(!q.free ? 'Эти даты заняты' : q.total ? `По ценам сайта: ${eur(q.total)}` : 'На эти даты нет цен');
  },
  chouse: (d) => { const m = cal.month; cal = { house: +d.v, month: m, close: new Set(), open: new Set(), period: false, edge: null }; return draw(true); },
  month: (d) => { cal.month = (d.v === '1' ? add(cal.month + '-01', 32) : add(cal.month + '-01', -1)).slice(0, 7); $('#cal').innerHTML = calHtml(); },
  period: () => { cal.period = !cal.period; cal.edge = null; $('#cal').innerHTML = calHtml(); },
  day: (d) => {
    if (!cal.period) toggle(d.v);
    else if (!cal.edge) cal.edge = d.v;
    else { const [a, b] = [cal.edge, d.v].sort(); for (let x = a; x <= b; x = add(x, 1)) toggle(x, true); cal.edge = null; cal.period = false; }
    $('#cal').innerHTML = calHtml();
  },
  savecal: async () => { await admin('PUT', 'calendar', { house_id: cal.house, close: [...cal.close], open: [...cal.open] }); cal.close.clear(); cal.open.clear(); await draw(true); toast('Даты сохранены'); },
  texts: async () => {
    const changed = $$('[data-text]').filter((e) => e.value !== e.defaultValue);
    if (!changed.length) return toast('Ничего не изменилось');
    await admin('PUT', 'texts', { lang, texts: Object.fromEntries(changed.map((e) => [e.dataset.text, e.value])) });
    await draw(true); toast(`Сохранено: ${LANG[lang].toLowerCase()} язык`);
  },
  delseason: async (d) => { if (!confirm('Удалить строку? На её даты нельзя будет забронировать.')) return; await admin('DELETE', `seasons/${d.id}`); await draw(true); },
  delphoto: async (d) => { if (!confirm('Удалить фото?')) return; await admin('DELETE', `photos/${d.v}`); await draw(true); },
  delreview: async (d) => { if (!confirm('Удалить отзыв?')) return; await admin('DELETE', `reviews/${d.id}`); await draw(true); },
};
const paid = async (id, part) => { if (!confirm('Деньги точно пришли на счёт? Отметка попадёт в счёт гостя, снять её нельзя.')) return; await go(`bookings/${id}/paid`, { part, method: 'transfer' }, 'Оплата отмечена')(); };

const FORMS = {
  login: async (f) => { await login(f.login, f.password); await start(); },
  new: async (f) => { const total = cents(f.total); if (!Number.isFinite(total)) return toast('Проверьте сумму'); await admin('POST', 'bookings', { ...f, total }); await draw(true); toast('Бронь добавлена, даты заняты. Подтвердите её, чтобы гостю ушёл счёт'); },
  season: async (f, id) => { await admin(id ? 'PUT' : 'POST', `seasons${id ? '/' + id : ''}`, { ...f, price: cents(f.price) }); await draw(true); toast('Цены сохранены'); },
  house: async (f, id) => { await admin(id ? 'PUT' : 'POST', `houses${id ? '/' + id : ''}`, { beds: f.beds, area_m2: f.area_m2, position: f.position || 0, active: id ? f.active === 'on' : true, tags: (f.tags || '').split(',').map((x) => x.trim()).filter(Boolean) }); await draw(true); toast('Сохранено'); },
  codes: async (f) => { await admin('PUT', 'codes', { gate: f.gate, boxes: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith('box')).map(([k, v]) => [k.slice(3), v])) }); await draw(true); toast('Коды сохранены'); },
  code: async (f, id) => { await admin('PUT', `bookings/${id}`, f); await draw(true); toast('Код сохранён'); },
  review: async (f) => { await admin('POST', 'reviews', { ...f, lang }); await draw(true); },
  settings: async (f, id, el) => { $$('[data-money]', el).forEach((e) => { f[e.name] = cents(e.value); }); await admin('PUT', `settings/${id}`, f); await draw(true); toast('Сохранено'); },
  tasks: async (f) => { const r = await admin('POST', 'run-tasks', f); await draw(true); toast(`Готово. Ушло писем: ${r.sent}`); },
  export: async (f) => { location.href = `/api/admin/export?from=${f.from}&to=${f.to}`; },
};
async function safe(el, fn) {
  if (el) el.disabled = true;
  try { await fn(); } catch (e) { if (e.status === 401 && me) { me = null; loginPage(); } toast(e.message); }
  if (el) el.disabled = false;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) safe(['day', 'month', 'period'].includes(b.dataset.do) ? null : b, () => ACT[b.dataset.do](b.dataset, b)); });
document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; safe(e.submitter, () => FORMS[f.dataset.form](Object.fromEntries(new FormData(f)), f.dataset.id, f)); });

// Фото ужимаем прямо в телефоне: быстрее грузится и у хозяйки, и у гостей
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}
document.addEventListener('change', (e) => {
  const d = e.target.dataset;
  if (!d.up) return;
  safe(e.target, async () => {
    for (const file of e.target.files) {
      const res = await fetch(`/api/admin/photos?kind=${d.up}&house_id=${d.id}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: await shrink(file) });
      if (!res.ok) throw new Error((await res.json()).error.message);
    }
    await draw(true); toast('Фото добавлены');
  });
});
start().catch((e) => toast(e.message));
