# AGENTS.md — `@khanecho/dsh-plugin-podgroups`

Один плагин DeepSeek Harness в отдельном репозитории.
Полное описание поведения — [`docs/manual.md`](docs/manual.md).

## Раскладка

| Путь | Что |
|---|---|
| `package.json` | манифест; имя пакета — `@khanecho/dsh-plugin-podgroups` |
| `lib/` | исходник. Сборки нет: `lib/*.js` — это и есть код; `client.js` — браузерная половина, `index.js` + `store.js` — host-половина (документ состояния и маршруты), `route-guard.js` — та же проверка доступа, что у `/api` |
| `test/` | тесты, `node --test` |
| `docs/manual.md` | поведение, настройки, замеры — правится вместе с кодом |
| `cordis.patch.yml` | вставка в композицию профиля |

## Правила

1. **Имя пакета совпадает в четырёх местах**: `package.json` → `name`, `lib/client.js` →
   идентификатор загрузчика, ключ слота в `plugins.bundle.config`, `cordis.patch.yml` → `name:`
   вставки. Разъехалось имя — плагин молча не загрузится.
2. Тесты: `npm ci && npm test`. Внешние пакеты, которые импортируют код и тесты, объявлены в
   `devDependencies`; новый импорт — сначала туда.
3. Мануал и код живут вместе: правка поведения — правка `docs/manual.md` в том же коммите.
4. Публикация в npm и смена версии — решение владельца репозитория.
5. **Состояние живёт на хосте**, а не в браузере: `$DSH_HOME/plugin-data/podgroups/state.json`
   (`lib/store.js`), маршруты `GET /podgroups/state` и `POST /podgroups/save` (`lib/index.js`).
   `localStorage` — только кэш и запасной путь; `localStorage` привязан к origin, и это уже
   один раз стоило человеку всех групп. Меняешь формат состояния — правь обе половины и
   `docs/manual.md` §5d.

## Установка в профиль

```sh
dsh plugin add github:khanecho/dsh-plugin-podgroups
```
