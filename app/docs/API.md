# Что нужно дизайну

Дизайн заменяет файл `public/index.html`. Он один на все языки: сервер отдаёт его по адресам `/de/ /ru/ /uk/ /fr/`, сам ставит `lang`, заголовок и всё для поиска. Рабочий пример со всеми блоками и тремя окнами лежит в нынешнем `public/index.html`: разметку и стили меняй как хочешь, логику можно взять оттуда целиком.

```js
import * as api from '/lib/api.js';
import { words, formats, errorText } from '/lib/words.js';
const lang = document.documentElement.lang, w = words(lang), f = formats(lang);

w('book')                 // Buchen, Забронировать, Забронювати, Réserver
w('nights', { n: 3 })     // 3 Nächte, 3 ночи, 3 ночі, 3 nuits
f.money(8050)             // 80,50 €
f.day('2027-04-20')       // 20. April 2027
errorText(w, err)         // сообщение об ошибке на языке гостя
```

Все надписи страницы (кнопки, поля, календарь, расчёт, ошибки) лежат в `public/lib/words.js` на четырёх языках. Прямо в страницу слова не пиши: `npm test` проверяет, что каждое есть на всех четырёх и что страница не просит слов, которых нет. Немецкие слова длинные, оставляй запас по ширине. Своего украинского у формы карты Stripe нет, она откроется на языке браузера.

Подпись в словаре ставится на элемент, внутри которого больше ничего нет. У `label` для этого есть отдельный `span`: иначе надпись затрёт вложенное поле.

Готовые метки домиков приходят кодом (`dog`, `bbq`, …), подпись: `w('tag_' + код)`. Если такого слова нет, это своя метка хозяйки — показывай как есть.

Деньги всегда в центах, даты `ГГГГ-ММ-ДД`. Тексты из базы вставлять через `textContent`, не через `innerHTML`.

| Функция | Что даёт |
|---|---|
| `api.site(lang)` | тексты (время заезда и выезда: `texts['terms.checkin']`, `texts['terms.checkout']`), домики с фото, ценой «от» и сезонами, отзывы, контакты, документы. `booking.card`: работает ли карта |
| `api.calendar()` | `opens`, `ends` (null, если цен ещё нет), `taken: { id домика: [занятые ночи] }` |
| `api.quote({ house_id, from, to, adults, children })` | расчёт. Звать при каждом изменении дат и гостей |
| `api.book({...})` | бронь. Вернёт `mode: 'card'` или `'request'` |
| `api.openCard(элемент, бронь, { lang, appearance })` | форма карты внутри элемента. Вернёт `pay()` и `close()` |
| `api.release(token)` | гость нажал «назад» с формы карты |
| `api.pending()`, `api.finish(token)` | при загрузке страницы: гость вернулся со страницы банка |
| `api.waitlist({ house_id, from, to, contact, name, lang })` | лист ожидания |
| `api.track('visit' \| 'whatsapp' \| 'call' \| 'book_open', lang)` | статистика |

## Календарь

День выезда может совпасть с чужим заездом. Занята ночь, а не день: выезд на число `d` можно, если свободна ночь `d - 1`.

## Расчёт

```
free          свободны ли даты
alternatives  если заняты: [{ house_id, total }]
ok, problem   null | min_nights | closed_season | too_many_guests
min_nights
lines         [{ code, qty, unit, amount }]
on_arrival    платится на месте: [{ code, amount }]
included      уже в цене, например ['cleaning']
total, first, second, second_due
full_payment       true: до заезда меньше двух недель, вся сумма сразу (second = 0, second_due = null)
free_cancel_until  до какого дня включительно отмена бесплатная; null — срок не задан или прошёл
```

`code`: `night`, `extra_adult`, `extra_child`, `cleaning`, `deposit`, `tax`. Подписи: `w('line_' + code)`, для ночей `w('nights', { n: qty })`.

## Что ещё требует договор от страницы

- Правила проживания отдельной частью блока «Условия»: `texts['rules.kitchen' | 'rules.trash' | 'rules.smoking' | 'rules.parking' | 'rules.linen']`. Правила кемпинга `camp.*` показывать, только если заполнены.
- Строка о курортном сборе: `texts['terms.tax']`, если заполнена.
- Перед кнопкой оплаты: «бесплатная отмена до `free_cancel_until`» (если не null), `texts['terms.cancel']` и ссылка на `/cgv`.
- В расчёте по договору только ночи, уборка и итого. Залога, сбора и доплат за гостей нет, но если хозяйка их включит, они придут в `lines` и `on_arrival`.
- Лист ожидания: занятое число в календаре не нажать, поэтому форме нужны свои поля дат или отдельная кнопка «нужные даты заняты?». Пример в нынешнем `public/index.html`.
- Минимум ночей на выбранных датах: `min_nights` из расчёта.
- В подвале: `contact.site_author` и четыре ссылки из `legal`.
- О ключном боксе и кодах на странице не писать.

## Бронь

```js
const b = await api.book({ house_id, from, to, adults, children, name, phone, email, address, comment, lang,
                           expected_total: q.total });   // сумма, которую видел гость
if (b.mode === 'card') {
  const card = await api.openCard(box, b, { lang });
  const result = await card.pay();                       // result.status === 'confirmed'
}
```

Имя, телефон, почта и адрес обязательны.

## Ошибки

`err.code`: `busy` (заняли), `price_changed` (цена поменялась, свежий расчёт в `err.quote`), `min_nights`, `closed_season`, `too_many_guests`, `required` и `bad_email` (поле в `err.field`), `past_dates`, `too_many`. Русский текст в `err.message`, для других языков переводить по `code`.
