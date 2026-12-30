#!/usr/bin/env bash
# Автокопия проекта на GitHub. Запускается сама, когда Claude Code заканчивает ответ
# (хук Stop в .claude/settings.json), и вручную: bash scripts/autocopy.sh
#
# Если в изменениях похоже на секретный ключ — копирование останавливается и говорит об этом.
# Коммиты «Автокопия …» не публикуют сайт на Netlify (правило ignore в netlify.toml).

set -uo pipefail
cd "$(dirname "$0")/.." || exit 0

BRANCH="claude/friendly-heisenberg-c1ctt8"

git rev-parse --git-dir >/dev/null 2>&1 || { echo "автокопия: это не репозиторий"; exit 0; }

# Нечего копировать — выходим тихо
[ -z "$(git status --porcelain)" ] && exit 0

git add -A

# ---------- проверка на ключи ----------
# Смотрим только то, что реально уходит в коммит.
# Длина важна: настоящие ключи длинные, а слова вроде whsec_test в текстах — нет.
PATTERNS='sk_(live|test)_[0-9A-Za-z]{16,}|pk_(live|test)_[0-9A-Za-z]{16,}|rk_live_[0-9A-Za-z]{16,}|whsec_[0-9A-Za-z]{16,}|re_[0-9A-Za-z_]{20,}|AKIA[0-9A-Z]{16}|ghp_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[baprs]-[0-9A-Za-z-]{20,}'
# Номера банковских счетов: IBAN из 4+ групп. Тестовые вроде FR00 0000 TEST под это не попадают.
PATTERNS="$PATTERNS"'|\b[A-Z]{2}[0-9]{2}( ?[0-9A-Z]{4}){3,}'

HITS=$(git diff --cached -U0 | grep -E '^\+' | grep -EIn "$PATTERNS" || true)

if [ -n "$HITS" ]; then
  echo "АВТОКОПИЯ ОСТАНОВЛЕНА: в изменениях похоже на секретный ключ."
  echo "Строки (значения не печатаются, только номер и начало):"
  echo "$HITS" | cut -c1-60
  echo
  echo "Ключам место в .dev.vars и в Environment variables на Netlify, а не в git."
  echo "Убери ключ, потом запусти: bash scripts/autocopy.sh"
  git reset >/dev/null
  exit 1
fi

# Файлы, которых в репозитории быть не должно, даже если кто-то их добавил
for f in .dev.vars .env .env.local .dostupy.local.md; do
  if git diff --cached --name-only | grep -qx "$f"; then
    echo "АВТОКОПИЯ ОСТАНОВЛЕНА: в коммит попал $f. Он в .gitignore и не должен уходить в GitHub."
    git reset >/dev/null
    exit 1
  fi
done

# ---------- коммит ----------
MSG="Автокопия $(date '+%d.%m.%Y %H:%M')"
git commit -q -m "$MSG" || { echo "автокопия: коммит не получился"; exit 0; }

# ---------- отправка ----------
for i in 1 2 3 4; do
  if git push -q -u origin "$BRANCH" 2>/dev/null; then
    echo "Автокопия ушла в GitHub: $MSG"
    exit 0
  fi
  sleep $((i * 5))
done

echo "Автокопия: коммит сделан, но отправить в GitHub не вышло (сеть?). Попробуй: git push -u origin $BRANCH"
exit 0
