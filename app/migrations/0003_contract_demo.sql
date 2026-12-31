-- Данные для примера приводим к договору от 21.12.2026. Условие совпадает только со старым примером,
-- поэтому настоящие настройки и пустую боевую базу это не затронет.
UPDATE settings SET value = json_set(value, '$.extra_adult', 0, '$.extra_child', 0, '$.deposit', 0, '$.deposit_mode', 'none', '$.tax_adult', 0, '$.tax_mode', 'none')
  WHERE section = 'rates' AND json_extract(value, '$.extra_adult') = 1000 AND json_extract(value, '$.extra_child') = 500 AND json_extract(value, '$.deposit') = 10000 AND json_extract(value, '$.tax_adult') = 100;
UPDATE seasons SET date_from = '2027-03-15' WHERE date_from = '2027-03-01' AND date_to = '2027-05-31' AND min_nights = 2;
