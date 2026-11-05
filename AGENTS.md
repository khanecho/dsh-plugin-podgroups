# AGENTS.md — `@khanecho/dsh-plugin-podgroups`

Один плагин DeepSeek Harness в отдельном репозитории.
Полное описание поведения — [`docs/manual.md`](docs/manual.md).

## Раскладка

| Путь | Что |
|---|---|
| `package.json` | манифест; имя пакета — `@khanecho/dsh-plugin-podgroups` |
| `lib/` | исходник. Сборки нет: `lib/*.js` — это и есть код |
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

## Установка в профиль

```sh
dsh plugin add github:khanecho/dsh-plugin-podgroups
```
