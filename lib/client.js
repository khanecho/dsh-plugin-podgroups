/**
 * @khanecho/dsh-plugin-podgroups — браузерная половина: второй сайдбар «групп
 * воркспейса» (podgroups), который открывается ПОВЕРХ чата, и разделение
 * клика по строке воркспейса на две половины.
 *
 * Что видит человек:
 *  - ЛЕВАЯ половина строки воркспейса — штатное разворачивание/сворачивание
 *    списка сессий (ядро не тронуто: клик до него доходит как раньше);
 *  - ПРАВАЯ половина — открывает второй сайдбар. Он не отбирает место у окна
 *    чата, а рисуется поверх него (кадровый слой `shell.overlay`), прижат к
 *    правому краю первого сайдбара; повторный клик по той же половине,
 *    крестик, Esc или клик вне панели закрывают его;
 *  - в панели — лист групп ЭТОГО воркспейса: создание (название + цвет),
 *    переименование, удаление, цвет и перетаскивание за левый угол (грip);
 *    у группы с цветом слева идёт линия-граница, объединяющая саму группу и
 *    её сессии; сессии группы открываются кликом. Цвет меняется в любой
 *    момент, палитру открывает ОДНО место — кружок в шапке карточки (кнопка
 *    16×16, у группы без цвета пунктирный: видно, что цвет можно задать).
 *    Кнопка-капля в полосе действий рядом с переименованием убрана: она
 *    открывала ту же палитру, и два входа на одно действие путали — какой из
 *    них «правильный»;
 *  - название воркспейса в шапке панели — КНОПКА: клик раскрывает лист живых
 *    воркспейсов (открытый помечен галочкой, справа число групп в его
 *    podgroups), клик по строке переключает панель на podgroups другого
 *    воркспейса. Запись состояния у каждого воркспейса своя, поэтому
 *    переключение — это только новый id в `overlayStore`: панель монтируется
 *    заново (`key`), и черновики формы не уезжают в чужой воркспейс;
 *  - шестерёнка рядом с крестиком открывает НАСТРОЙКИ панели прямо в ней:
 *    ту же страницу (`SettingsPage`), что отдаёт карточка плагина в
 *    «Плагинах» — одни настройки, два входа; лист и настройки друг друга
 *    закрывают, клик мимо и Esc гасят только поповер, а не панель;
 *  - группа может держать подгруппы (вложенность один уровень): у подгруппы
 *    своё имя, цвет, порядок, счётчик и действия, свои сессии; счётчик группы
 *    складывает свои и подгрупп; кнопка «+ Подгруппа» внизу карточки, бросок
 *    строки принимает и карточка подгруппы. Подгруппа переставляется своим
 *    грipом — но только ВНУТРИ своей группы (`moveSubgroupIn`): карточки
 *    подгрупп не носят атрибута `data-pod-group`, по которому считаются
 *    середины карточек, поэтому перестановка групп вложенность не замечает и
 *    наоборот. Видимая ширина грipa подгруппы — 8px, а цель захвата шире:
 *    накладка `::before` тянется на 9px влево и вправо (≈26×16). Справа она
 *    налезает на кружок цвета, и там приоритет у кружка — `.pod-dot` поднят
 *    `z-index`, поэтому палитра открывается по всему кружку. Накладка — тот же
 *    элемент, поэтому `beginSubDrag` не меняется;
 *  - группу и подгруппу можно СВЕРНУТЬ: клик по названию — единственный вход
 *    (двойной клик по имени раньше начинал переименование, хотя для этого есть
 *    карандаш в полосе действий: две дороги к одному действию). Свёрнутая
 *    карточка оставляет шапку (грip, кружок, имя с шевроном, порядок, счётчик,
 *    действия) и прячет тело — сессии, подгруппы и «+ Подгруппа»; у подгруппы
 *    прячутся её сессии. Состояние — карта `collapsed` в состоянии плагина
 *    (ключ «воркспейс + узел», адресация как у карты порядков `sorts`), а не
 *    флаг узла: узлы пересобирают нормализация и объединение снимков, и флаг
 *    терялся бы при каждом слиянии вкладок. Шеврон — индикатор, а не вторая
 *    кнопка: он `aria-hidden`, а нажатие ловит само имя;
 *  - в строке КАЖДОЙ сессии обычного списка при наведении появляются две
 *    кнопки: звезда «в избранное» и папка «в группу» — поповер с fuzzy-фильтром
 *    по именам групп этого воркспейса; выбор отправляет сессию в группу и
 *    убирает её из обычного вида;
 *  - порядок в группе — её собственное свойство (не общая настройка): по дате
 *    изменения (по умолчанию), по дате создания или по имени; селектор стоит в
 *    шапке группы;
 *  - порядок САМИХ карточек — настройка воркспейса в полосе над списком:
 *    «Вручную» (по умолчанию, порядок массива и грip), «По изменению» и «По
 *    созданию». Даты узла выводятся из него самого (`createdAt`/`touchedAt`)
 *    и из его сессий с подгруппами; в двух датах грip погашен, чтобы
 *    сортировка и ручная перестановка не спорили за один и тот же индекс;
 *  - строка сессии в панели показывает то же, что строка ядра: точку статуса
 *    (`useSessionStatus`: работа, ожидание человека, «закончила, но не
 *    открыта») и счётчик «сколько прошло» с порогами `relativeTime` ядра; пока
 *    сессия ждёт человека, счётчик замещается короткой подписью ожидания — тот
 *    же приём, что у ядра (`trailingLabel`);
 *  - в строке есть архив/разархивация (`uiWorkspace.archiveSession`, при
 *    отказе «идёт работа» — вопрос «остановить и заархивировать?») и кнопка
 *    «ещё» — ШТАТНАЯ фабрика `contextMenu.button` для цели `session`, поэтому
 *    меню собирают все плагины (pin, переименование, форк, копирование id,
 *    «открыть в», перенос, архив). Меню рендерится порталом в body, поэтому
 *    клик мимо панели игнорирует `role="menu"`: иначе первый же пункт закрывал
 *    бы панель;
 *  - закреплённая сессия (pin) всегда стоит над своим списком, порядок внутри
 *    блока закреплённых — тот же выбранный. Pin привязан к группе: при
 *    переносе сессии в другую группу он снимается, чужой список не «держит»
 *    сессию сверху;
 *  - у сессии в группе может быть ЗАМЕТКА: кнопка с листком рядом с pin
 *    раскрывает поле ввода, Enter его убирает и оставляет обычный текст
 *    мельче названия сессии под строкой; клик по самому тексту снова открывает
 *    поле. Заметка живёт в записи воркспейса (`notes`), привязана к сессии и
 *    умирает вместе с её назначением: строка вернулась в обычный список —
 *    заметки к ней больше нет (в избранном кнопки заметки нет);
 *  - «Favorites» — виртуальная группа над всеми группами воркспейса: звезда в
 *    строке сессии уносит её туда. Избранное и группа взаимоисключающие —
 *    сессия живёт в одном месте, иначе она показывалась бы дважды;
 *  - сессию можно ПЕРЕТАЩИТЬ в группу: строка обычного списка — нативный
 *    `draggable`, поэтому панель принимает `dragover`/`drop` (сессия этого
 *    воркспейса уходит в карточку группы, на карточку избранного — в
 *    избранное). Ради этого панель НЕ закрывается на pointerdown по строке
 *    сессии: там начинается перетаскивание, и закрытая панель не оставила бы
 *    цели для броска (клик без перетаскивания строку закрывает, как раньше).
 *
 * Контракт с ядром (проверен вживую на 0.2.1-rc.2):
 *  - строка воркспейса — `[data-row-key="workspace:<workspaceId>"]` внутри
 *    `[role="tree"]`; ключ пустой у служебной корзины Ungrouped, для неё
 *    правая половина ничего не делает. Клик по строке — обычный React
 *    `onClick`, поэтому перехват ставится на `document` в capture-фазе: он
 *    выполняется РАНЬШЕ корневого делегирования React и гасит клик правой
 *    половины до ядра. Клики по кнопкам строки (меню, «новая сессия») и по
 *    нашему интерфейсу не перехватываются;
 *  - кнопка в строке сессии — запись списочного слота
 *    `sidebar.workspaces.session.row.action` (та же полоса, что у Archive и
 *    Pin; клики внутри полосы не открывают сессию — это делает ядро);
 *  - второй сайдбар — запись `shell.overlay`, кадровый слой над всеми
 *    колонками (`position:absolute; inset:0`), сам слой click-through;
 *  - «сессии группы исчезают из обычного вида» — правило в отдельном
 *    `<style>`, адресованное по `data-row-key`, а не по хешированным классам:
 *    ядро перерисовывает строки когда угодно, а селектор по ключу строки
 *    работает всегда. Тот же приём уже проверен в `hidden-agent`;
 *  - навигация — `ctx.get('uiWorkspace').openSession(id)`; чтение данных —
 *    `sessions.list` и `workspaces.list` (`getSnapshot`/`subscribe`);
 *  - статус и меню — стандартный набор пропсов записи слота (root-скоуп):
 *    `useSessionStatus` и `renderFactorySlot`. Оба необязательны: композиция
 *    без них рисует строки без точки и без «ещё», а не падает.
 *  - перетаскивание строки сессии ядром: `draggable` на строке,
 *    `dataTransfer.setData('text/plain', <sessionId>)` в `dragstart`. Свой
 *    id кладут и строки воркспейсов (ключ воркспейса), поэтому принятый
 *    payload проверяется по `sessions.list.byId` — чужой ключ отбрасывается.
 *    Пока идёт drag, ядро вешает на `document` `dragover`/`drop` с
 *    `preventDefault`, так что бросок мимо списка не считается «отказом».
 *
 * Состояние живёт на ХОСТЕ — в документе `$DSH_HOME/plugin-data/podgroups/
 * state.json` (host-половина этого же пакета), а не в браузере. Причина
 * простая и одна: `localStorage` привязан к origin, поэтому `127.0.0.1:3080`,
 * `localhost:3080` и tailnet-имя — три РАЗНЫХ хранилища, и группы, заведённые
 * в одном, в другом исчезали (сессии остаются, групп нет). Хост один на все
 * origin и на все браузеры, поэтому документ там — источник правды.
 *
 * Как это устроено:
 *  - `localStorage['dsh-podgroups.v1']` остаётся, но как КЭШ: страница
 *    рисуется сразу, не ожидая сеть, и живёт без хоста (старый процесс,
 *    приватный режим, упавший маршрут). Рядом лежит отметка времени снимка
 *    (`STORAGE_STAMP_KEY`) — по ней на старте выбирается, чей снимок новее;
 *  - при старте GET `/podgroups/state` и чистая `syncPlan`: хост пуст —
 *    миграция (браузерное состояние уезжает на хост); в браузере пусто или
 *    оно старее — принимаем документ хоста (это и есть новый origin);
 *    браузер новее (правка не успела уехать) — объединяем и отправляем;
 *  - каждая правка уходит на хост `POST /podgroups/save` с дебаунсом
 *    `PUSH_DELAY_MS` и ревизией (CAS): хост отвечает 409, если кто-то успел
 *    записать свою версию. Конфликт сводится `mergeStates` (объединение, а не
 *    «последний победил») и повторяется с ревизией хоста;
 *  - «сохранилось ли» человек видит в настройках панели: строка «Хранилище» —
 *    хост или только этот браузер (когда маршрут недоступен).
 *
 * Ключ localStorage не менялся при добавлении полей (favorites/pinned/seen):
 * старое состояние читается как есть, недостающее берётся по умолчанию, а при
 * первом ответе хоста оно же становится миграцией. Хранилище нормализуется при
 * чтении: битые записи и ссылки на удалённые группы отбрасываются, назначения
 * сессий, уехавших в другой воркспейс, снимаются автоматически.
 *
 * Дата создания: в строке списка сессий ядра её нет (`SessionSummary` знает
 * только `updatedAt`), а открывать каждую сессию ради заголовка — это запрос
 * на сессию. Поэтому плагин ведёт реестр `seen`: момент, когда сессия впервые
 * появилась в списке. Для сессий, созданных после установки, это и есть дата
 * создания (пустая сессия попадает в список сразу); для старых оценка — их
 * `updatedAt`, пока сессия не попадёт в список заново. Если ядро когда-нибудь
 * отдаст `createdAt`, `createdFor` возьмёт его первым.
 *
 * Ручная сборка в формате фабрики `__ModuleLoader__` (сборки нет). Из
 * платформенных модулей — только `react`, `react-dom`; иконки ui-primitives не
 * импортируются (переименование размерных вариантов в ядре иначе молча роняет
 * запись слота — у нас свои глифы).
 */

window.__ModuleLoader__.load({
  id: '@khanecho/dsh-plugin-podgroups',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports

    var react = require('react')
    var reactDom = require('react-dom')
    var h = react.createElement

    /** Namespace локали. */
    var NS = 'podgroups'

    /** Имя пакета — половина ключа карточки настроек. */
    var PACKAGE = '@khanecho/dsh-plugin-podgroups'

    /** id строки из `cordis.patch.yml` — вторая половина ключа. */
    var ROW_ID = 'podgroups'

    /** Точный ключ `plugins.row.config`, по которому менеджер плагинов ищет карточку. */
    var ROW_KEY = PACKAGE + '#' + ROW_ID

    /**
     * Ключ localStorage: КЭШ состояния. Источник правды — файл на хосте
     * (`$DSH_HOME/plugin-data/podgroups/state.json`), но кэш нужен, чтобы
     * панель открывалась сразу и работала без хоста. Версия в имени: смена
     * схемы не читает старое.
     */
    var STORAGE_KEY = 'dsh-podgroups.v1'

    /**
     * Отметка времени локального снимка. Отдельным ключом, а не полем
     * состояния: старые записи (без отметки) читаются как есть и получают 0 —
     * это и есть признак «снимок из мира до хоста».
     */
    var STORAGE_STAMP_KEY = 'dsh-podgroups.v1.saved-at'

    /** Маршруты host-половины: чтение документа и CAS-запись. */
    var HOST_STATE_PATH = '/podgroups/state'
    var HOST_SAVE_PATH = '/podgroups/save'

    /** Задержка перед отправкой: серия правок уезжает одним запросом. */
    var PUSH_DELAY_MS = 300

    /** Пауза между повторами, когда хост недоступен. */
    var PUSH_RETRY_MS = 3000

    /** Сколько раз повторять, прежде чем оставить снимок только в браузере. */
    var PUSH_MAX_RETRIES = 5

    /** Ширина второго сайдбара; CSS ограничивает её долей окна. */
    var PANEL_WIDTH = 336

    /** Границы непрозрачности второго сайдбара: ниже 30% текст уже не читается. */
    var OPACITY_MIN = 0.3
    var OPACITY_MAX = 1
    var OPACITY_STEP = 0.05

    /** Настройки по умолчанию — общий замороженный объект (стабильные ссылки). */
    var DEFAULT_SETTINGS = { sidebarOpacity: OPACITY_MAX }

    /**
     * Слои фона панели. `PANEL_FILL` — цвет сайдбара (тема отдаёт его
     * полупрозрачным), `PANEL_BASE` — опаковая подложка темы: только
     * `bg-layer-1` в теме сплошной (`bg-base` тоже rgba).
     */
    var PANEL_FILL = 'var(--dsw-specific-sidebar-fill,transparent)'
    var PANEL_BASE = 'var(--dsw-alias-bg-layer-1,#181e1f)'

    /** Псевдо-id виртуальной группы избранного (в `assignments` не попадает). */
    var FAV_KEY = 'favorites'

    /** Способы порядка внутри группы; первый — по умолчанию. */
    var SORT_MODES = ['updated', 'created', 'name']

    /**
     * Способы порядка САМИХ групп в панели; первый — по умолчанию. `manual` —
     * порядок массива `groups` (его меняет грip), `updated`/`created` — те же
     * две даты, что и у строк сессий, только считаются по карточке: последняя
     * активность её сессий и подгрупп либо момент создания узла.
     */
    var GROUP_SORT_MODES = ['manual', 'updated', 'created']

    /** Период обновления подписи «сколько прошло» у строк (одна минута). */
    var NOW_TICK_MS = 60 * 1000

    /** Активный компаратор имён: числа внутри строк упорядочиваются как числа. */
    var nameCollator = null

    /** Тег <style>, который прячет строки сессий, ушедших в группы. */
    var ROW_STYLE_ATTR = 'dsh-podgroups-rows'

    /** Тег <style> собственных стилей плагина. */
    var STYLE_TAG_ID = '@khanecho/dsh-plugin-podgroups/PodGroups'

    /** Палитра цветов группы. Цвет необязателен: `null` — без линии. */
    var COLORS = ['#e06666', '#e6a23c', '#e2c541', '#57b26a', '#4aa8c9', '#5b7cfa', '#a06bd6', '#d861a6']

    /** Пустая запись воркспейса — общий замороженный объект (стабильные ссылки). */
    var EMPTY_ENTRY = { groups: [], assignments: {}, favorites: [], pinned: {} }

    var hasOwn = function (object, key) {
      return Object.prototype.hasOwnProperty.call(object, key)
    }

    // ── Словари ──────────────────────────────────────────────────────────────

    /** Английский словарь. */
    var EN = {
      'panel.title': 'Groups',
      'panel.favorites': 'Favorites',
      'panel.subtitle': '{n} groups',
      'panel.close': 'Close',
      'panel.new': 'New group',
      'panel.empty': 'No groups in this workspace yet.',
      'panel.emptyHint': 'A group keeps its own sessions: they leave the normal workspace list and live here.',
      'panel.hint': 'The right half of a workspace row opens this panel.',
      'panel.dropHint': 'Drop the session onto a group.',
      'panel.workspaceFallback': 'Workspace',
      'panel.defaultWorkspace': 'Default workspace',
      'panel.missing': 'This workspace no longer exists.',
      'panel.switch': 'Switch workspace',
      'panel.switchList': 'Workspaces',
      'panel.settings': 'Panel settings',
      'create.name': 'Group name',
      'create.placeholder': 'e.g. Release 1.2',
      'create.color': 'Group color',
      'create.none': 'No color',
      'create.submit': 'Create',
      'create.cancel': 'Cancel',
      'group.handle': 'Drag to reorder',
      'group.rename': 'Rename group',
      'group.delete': 'Delete group',
      'group.deleteConfirm': 'Delete?',
      'group.color': 'Group color',
      'group.noSessions': 'No sessions yet',
      'node.collapse': 'Collapse',
      'node.expand': 'Expand',
      'subgroup.add': 'Subgroup',
      'subgroup.name': 'Subgroup name',
      'subgroup.placeholder': 'e.g. Backend',
      'subgroup.color': 'Subgroup color',
      'subgroup.rename': 'Rename subgroup',
      'subgroup.delete': 'Delete subgroup',
      'subgroup.handle': 'Drag to reorder subgroup or move it above the chats',
      'group.empty': 'Empty',
      'session.open': 'Open session',
      'session.remove': 'Remove from group',
      'session.favorite': 'Add to favorites',
      'session.unfavorite': 'Remove from favorites',
      'session.pin': 'Pin to top',
      'session.unpin': 'Unpin',
      'session.note': 'Add note',
      'session.noteEdit': 'Edit note',
      'note.placeholder': 'Note for this session…',
      'sort.label': 'Sort order',
      'sort.updated': 'Last modified',
      'sort.created': 'Created',
      'sort.name': 'Name',
      'sort.manual': 'Manual',
      'sort.groups': 'Group order',
      'sort.groupsHint': 'Switch to Manual to drag groups',
      'session.more': 'More actions',
      'session.archive': 'Archive session',
      'session.unarchive': 'Unarchive session',
      'session.archived': 'Archived: unarchive to open',
      'session.updated': 'Updated',
      'status.running': 'Running',
      'status.idle': 'Idle',
      'status.waitingApproval': 'Waiting for approval',
      'status.planReview': 'Plan awaiting review',
      'status.waitingAnswer': 'Waiting for answer',
      'status.completed': 'Completed',
      'status.compact.approval': 'Approval',
      'status.compact.planReview': 'Plan review',
      'status.compact.answer': 'Answer',
      'time.now': 'now',
      'time.minutes': '{n}min',
      'time.hours': '{n}h',
      'time.days': '{n}d',
      'time.months': '{n}mo',
      'time.years': '{n}y',
      'archive.ask': 'Stop and archive this session?',
      'archive.askHint': '“{name}” still has work in progress. Archiving stops it first; the session stays in the group and can be restored from the normal sidebar.',
      'archive.askAction': 'Stop and archive',
      'archive.askCancel': 'Cancel',
      'archive.failed': 'Archive failed: {message}',
      'picker.title': 'Send to group',
      'picker.filter': 'Filter groups…',
      'picker.empty': 'No group matches',
      'picker.noGroups': 'This workspace has no groups yet.',
      'picker.noGroupsHint': 'Open the workspace groups panel: the right half of the workspace row.',
      'picker.openPanel': 'Open groups panel',
      'picker.noWorkspace': 'This session is outside every workspace, so it has no groups.',
      'picker.count': '{n} sessions',
      'row.send': 'Send session to a group',
      'row.fav': 'Add session to favorites',
      'row.unfav': 'Remove session from favorites',
      'settings.title': 'Groups panel',
      'settings.summary': 'Sidebar opacity {n}%',
      'settings.opacity': 'Sidebar opacity',
      'settings.opacityHint': 'How solid the groups panel is over the chat. Text stays readable down to 30%.',
      'settings.opacityValue': '{n}%',
      'settings.reset': 'Reset',
      'settings.storage': 'Storage',
      'settings.storageHost': 'Host document',
      'settings.storageLocal': 'This browser only',
      'settings.storageHintHost': 'Groups, membership and notes live in the DSH profile, so every browser and every GUI address sees the same podgroups.',
      'settings.storageHintLocal': 'Host storage is unreachable right now: changes stay in this browser only.',
    }

    /** Русский словарь; набор ключей обязан совпадать с EN. */
    var RU = {
      'panel.title': 'Группы',
      'panel.favorites': 'Избранное',
      'panel.subtitle': 'Групп: {n}',
      'panel.close': 'Закрыть',
      'panel.new': 'Новая группа',
      'panel.empty': 'В этом воркспейсе пока нет групп.',
      'panel.emptyHint': 'Группа держит свои сессии: они уходят из обычного списка воркспейса и живут здесь.',
      'panel.hint': 'Правая половина строки воркспейса открывает эту панель.',
      'panel.dropHint': 'Отпустите сессию над группой.',
      'panel.workspaceFallback': 'Воркспейс',
      'panel.defaultWorkspace': 'Воркспейс по умолчанию',
      'panel.missing': 'Этого воркспейса больше нет.',
      'panel.switch': 'Переключить воркспейс',
      'panel.switchList': 'Воркспейсы',
      'panel.settings': 'Настройки панели',
      'create.name': 'Название группы',
      'create.placeholder': 'например, Релиз 1.2',
      'create.color': 'Цвет группы',
      'create.none': 'Без цвета',
      'create.submit': 'Создать',
      'create.cancel': 'Отмена',
      'group.handle': 'Перетащите, чтобы изменить порядок',
      'group.rename': 'Переименовать группу',
      'group.delete': 'Удалить группу',
      'group.deleteConfirm': 'Удалить?',
      'group.color': 'Цвет группы',
      'group.noSessions': 'Пока нет сессий',
      'node.collapse': 'Свернуть',
      'node.expand': 'Развернуть',
      'subgroup.add': 'Подгруппа',
      'subgroup.name': 'Название подгруппы',
      'subgroup.placeholder': 'например, Бэкенд',
      'subgroup.color': 'Цвет подгруппы',
      'subgroup.rename': 'Переименовать подгруппу',
      'subgroup.delete': 'Удалить подгруппу',
      'subgroup.handle': 'Перетащите: порядок подгруппы или перенос над чатами',
      'group.empty': 'Пусто',
      'session.open': 'Открыть сессию',
      'session.remove': 'Убрать из группы',
      'session.favorite': 'В избранное',
      'session.unfavorite': 'Убрать из избранного',
      'session.pin': 'Закрепить сверху',
      'session.unpin': 'Снять закрепление',
      'session.note': 'Добавить заметку',
      'session.noteEdit': 'Изменить заметку',
      'note.placeholder': 'Заметка к сессии…',
      'sort.label': 'Порядок',
      'sort.updated': 'По изменению',
      'sort.created': 'По созданию',
      'sort.name': 'По имени',
      'sort.manual': 'Вручную',
      'sort.groups': 'Порядок групп',
      'sort.groupsHint': 'Переключите на «Вручную», чтобы перетаскивать группы',
      'session.more': 'Ещё действия',
      'session.archive': 'Архивировать сессию',
      'session.unarchive': 'Разархивировать сессию',
      'session.archived': 'В архиве: чтобы открыть, разархивируйте',
      'session.updated': 'Изменена',
      'status.running': 'Идёт',
      'status.idle': 'Свободна',
      'status.waitingApproval': 'Ждёт подтверждения',
      'status.planReview': 'План ждёт разбора',
      'status.waitingAnswer': 'Ждёт ответа',
      'status.completed': 'Завершена',
      'status.compact.approval': 'Одобрение',
      'status.compact.planReview': 'Обзор плана',
      'status.compact.answer': 'Ответ',
      'time.now': 'сейчас',
      'time.minutes': '{n}мин',
      'time.hours': '{n}ч',
      'time.days': '{n}д',
      'time.months': '{n}мес',
      'time.years': '{n}г',
      'archive.ask': 'Остановить и заархивировать сессию?',
      'archive.askHint': 'У «{name}» ещё идёт работа. Архивирование сначала остановит её; сессия останется в группе, а вернуть её можно из обычного сайдбара.',
      'archive.askAction': 'Остановить и заархивировать',
      'archive.askCancel': 'Отмена',
      'archive.failed': 'Не удалось заархивировать: {message}',
      'picker.title': 'Отправить в группу',
      'picker.filter': 'Фильтр групп…',
      'picker.empty': 'Ни одна группа не подходит',
      'picker.noGroups': 'В этом воркспейсе ещё нет групп.',
      'picker.noGroupsHint': 'Откройте панель групп: правая половина строки воркспейса.',
      'picker.openPanel': 'Открыть панель групп',
      'picker.noWorkspace': 'Сессия вне воркспейса — групп у неё нет.',
      'picker.count': 'Сессий: {n}',
      'row.send': 'Отправить сессию в группу',
      'row.fav': 'Сессию в избранное',
      'row.unfav': 'Убрать сессию из избранного',
      'settings.title': 'Панель групп',
      'settings.summary': 'Непрозрачность сайдбара: {n}%',
      'settings.opacity': 'Непрозрачность сайдбара',
      'settings.opacityHint': 'Насколько плотно панель групп закрывает чат. Текст остаётся читаемым до 30%.',
      'settings.opacityValue': '{n}%',
      'settings.reset': 'Сбросить',
      'settings.storage': 'Хранилище',
      'settings.storageHost': 'Документ на хосте',
      'settings.storageLocal': 'Только этот браузер',
      'settings.storageHintHost': 'Группы, членство и заметки лежат в профиле DSH, поэтому любой браузер и любой адрес GUI видят одни и те же podgroups.',
      'settings.storageHintLocal': 'Хранилище хоста сейчас недоступно: правки остаются только в этом браузере.',
    }

    // ── Помощники ────────────────────────────────────────────────────────────

    /**
     * Крошечный snapshot-store: подписка + `useSyncExternalStore`.
     * @param {object} initial - начальное состояние.
     * @returns {{get: Function, set: Function, subscribe: Function}}
     */
    function createStore(initial) {
      var state = initial
      var listeners = new Set()
      return {
        get: function () { return state },
        set: function (next) {
          state = typeof next === 'function' ? next(state) : next
          listeners.forEach(function (listener) { listener() })
        },
        subscribe: function (listener) {
          listeners.add(listener)
          return function () { listeners.delete(listener) }
        },
      }
    }

    /**
     * Подписка на snapshot-стор компонента (вызывается как хук).
     * @param {object} store - `{subscribe, get}`.
     * @returns {any}
     */
    function useStore(store) {
      return react.useSyncExternalStore(store.subscribe, store.get, store.get)
    }

    /** Заглушка стора сервиса, который ещё не подключён. */
    var NOOP_STORE = {
      subscribe: function () { return function () {} },
      getSnapshot: function () { return null },
    }

    /**
     * Snapshot списка сервиса (`sessions.list` / `workspaces.list`) как хук.
     * Хуки вызываются всегда: заглушка держит порядок хуков, когда сервис
     * появляется позже (ctx.inject асинхронен).
     * @param {object|undefined} service
     * @returns {object|null}
     */
    function useServiceSnapshot(service) {
      var list = service !== null && service !== undefined ? service.list : undefined
      var store = list !== null && list !== undefined && typeof list.subscribe === 'function' ? list : NOOP_STORE
      var subscribe = react.useCallback(function (notify) {
        return store.subscribe(notify)
      }, [store])
      var get = react.useCallback(function () {
        return store.getSnapshot()
      }, [store])
      return react.useSyncExternalStore(subscribe, get, get)
    }

    /** Ограничить число диапазоном. */
    function clamp(value, min, max) {
      return value < min ? min : value > max ? max : value
    }

    /**
     * Fuzzy-оценка: subsequence-совпадение подстроки в имени группы.
     * @param {string} query - введённый фильтр.
     * @param {string} text - имя группы.
     * @returns {number} 0 — не совпало, больше — лучше.
     */
    function fuzzyScore(query, text) {
      var q = String(query === undefined || query === null ? '' : query).trim().toLowerCase()
      var s = String(text === undefined || text === null ? '' : text).toLowerCase()
      if (q === '') return 1
      if (s === '') return 0
      var qi = 0
      var score = 0
      var last = -2
      for (var i = 0; i < s.length && qi < q.length; i += 1) {
        if (s.charAt(i) !== q.charAt(qi)) continue
        score += i === last + 1 ? 3 : 1
        if (i === 0) score += 2
        last = i
        qi += 1
      }
      if (qi < q.length) return 0
      return score + Math.max(0, 4 - Math.max(0, s.length - q.length) * 0.15)
    }

    /**
     * Отфильтровать группы по fuzzy-фильтру.
     * @param {Array<object>} groups
     * @param {string} query
     * @returns {Array<object>}
     */
    function filterGroups(groups, query) {
      var q = String(query === undefined || query === null ? '' : query).trim()
      if (q === '') return groups.slice()
      var scored = []
      for (var i = 0; i < groups.length; i += 1) {
        var score = fuzzyScore(q, groups[i].name)
        if (score > 0) scored.push({ group: groups[i], score: score, index: i })
      }
      scored.sort(function (left, right) {
        if (right.score !== left.score) return right.score - left.score
        return left.index - right.index
      })
      return scored.map(function (row) { return row.group })
    }

    // ── Состояние ────────────────────────────────────────────────────────────

    /** Пустое состояние. */
    function emptyState() {
      return {
        v: 1,
        workspaces: {},
        settings: { sidebarOpacity: OPACITY_MAX },
        seen: {},
        sorts: {},
        groupSorts: {},
        collapsed: {},
      }
    }

    /**
     * Привести настройки к допустимому виду: неизвестное и мусор — к дефолту.
     * @param {any} raw
     * @returns {{sidebarOpacity: number}}
     */
    function normalizeSettings(raw) {
      var source = raw !== null && raw !== undefined && typeof raw === 'object' ? raw : {}
      var opacity = Number(source.sidebarOpacity)
      if (!Number.isFinite(opacity)) opacity = OPACITY_MAX
      return { sidebarOpacity: clamp(opacity, OPACITY_MIN, OPACITY_MAX) }
    }

    /** Валидный ли цвет. */
    function isColor(value) {
      return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    }

    /** Известный ли способ порядка. */
    function isSort(value) {
      return SORT_MODES.indexOf(value) >= 0
    }

    /** Известный ли способ порядка самих групп (`manual` в их числе). */
    function isGroupSort(value) {
      return GROUP_SORT_MODES.indexOf(value) >= 0
    }

    /** Валидная ли группа. */
    function validGroup(group) {
      return group !== null && typeof group === 'object' && typeof group.id === 'string' && group.id !== ''
    }

    /** Метка времени узла в хранимом виде: положительное число или `0`. */
    function stampOf(value) {
      var stamp = Number(value)
      return Number.isFinite(stamp) && stamp > 0 ? stamp : 0
    }

    /**
     * Узел с датами, пережившими нормализацию.
     *
     * `createdAt` — когда человек создал группу; `touchedAt` — когда он её
     * последний раз менял сам (имя, цвет, членство). Обе даты нужны порядку
     * «по созданию» и «по изменению»: без них сортировка групп опиралась бы
     * только на активность сессий, и переименование не поднимало бы карточку
     * наверх. Нули не пишутся: у групп, созданных до появления поля, даты нет,
     * и пустой ключ в документе — шум.
     * @param {object} node - собранный узел
     * @param {object} raw - исходная запись документа
     * @returns {object}
     */
    function nodeWithStamps(node, raw) {
      var createdAt = stampOf(raw !== null && raw !== undefined ? raw.createdAt : 0)
      var touchedAt = stampOf(raw !== null && raw !== undefined ? raw.touchedAt : 0)
      if (createdAt > 0) node.createdAt = createdAt
      if (touchedAt > 0) node.touchedAt = touchedAt
      return node
    }

    /**
     * Подгруппы группы. Вложенность ровно один уровень: у подгруппы своих
     * подгрупп нет — модель остаётся плоской по id, а панель читаемой.
     * @param {{children?: Array}|null|undefined} group
     * @returns {Array<object>}
     */
    function childrenOf(group) {
      if (group === null || group === undefined) return []
      return Array.isArray(group.children) ? group.children : []
    }

    /**
     * Сколько подгрупп группы стоит ВЫШЕ блока её чатов — граница разреза
     * `children`: первые `chatsAt` подгрупп рисуются над сессиями, остальные
     * под ними. `0` — прежний вид (чаты над всеми подгруппами), значение,
     * равное длине списка, — все подгруппы над чатами. Одно число вместо флага
     * на узле: граница одновременно задаёт и порядок, и «где чаты», поэтому
     * перестановка и перенос через чаты — одна и та же операция.
     * @param {{children?: Array, chatsAt?: any}|null|undefined} group
     * @returns {number} 0..количество подгрупп
     */
    function chatsAtOf(group) {
      var children = childrenOf(group)
      var value = group === null || group === undefined ? 0 : Number(group.chatsAt)
      if (!Number.isFinite(value)) return 0
      return clamp(Math.floor(value), 0, children.length)
    }

    /**
     * Все узлы записи в порядке отображения: группа, затем её подгруппы.
     * @param {object|null|undefined} entry
     * @param {number} [depth] - 0 — только группы, 1 — вместе с подгруппами
     * @returns {Array<{node: object, parent: object|null, depth: number}>}
     */
    function flattenNodes(entry, depth) {
      var out = []
      var groups = entry !== null && entry !== undefined && Array.isArray(entry.groups) ? entry.groups : []
      var keep = depth === 0 ? 0 : 1
      for (var i = 0; i < groups.length; i += 1) {
        out.push({ node: groups[i], parent: null, depth: 0 })
        if (keep === 0) continue
        var children = childrenOf(groups[i])
        for (var j = 0; j < children.length; j += 1) {
          out.push({ node: children[j], parent: groups[i], depth: 1 })
        }
      }
      return out
    }

    /**
     * Запись воркспейса одной формы — её собирают все операции, поэтому
     * favorites, pinned и notes не теряются по дороге. Заметки — пятое поле,
     * и его ОБЯЗАН передать каждый, кто собирает запись (иначе `entryOf`
     * молча положит пустую карту и правка имени группы сотрёт заметки).
     * @param {Array} groups
     * @param {object} assignments
     * @param {Array<string>} favorites
     * @param {object} pinned
     * @param {object} [notes] - заметки сессий: `{sessionId: text}`
     * @returns {{groups: Array, assignments: object, favorites: Array, pinned: object, notes: object}}
     */
    function entryOf(groups, assignments, favorites, pinned, notes) {
      return {
        groups: groups,
        assignments: assignments,
        favorites: favorites,
        pinned: pinned,
        notes: notes !== null && typeof notes === 'object' ? notes : {},
      }
    }

    /**
     * Уникальные непустые строки в порядке появления.
     * @param {any} list
     * @returns {Array<string>}
     */
    function uniqueIds(list) {
      var out = []
      if (!Array.isArray(list)) return out
      for (var i = 0; i < list.length; i += 1) {
        var id = list[i]
        if (typeof id !== 'string' || id === '') continue
        if (out.indexOf(id) < 0) out.push(id)
      }
      return out
    }

    /**
     * Реестр первого появления сессий: только положительные числа.
     * @param {any} raw
     * @returns {object}
     */
    function normalizeSeen(raw) {
      var out = {}
      var source = raw !== null && raw !== undefined && typeof raw === 'object' ? raw : {}
      Object.keys(source).forEach(function (sessionId) {
        if (sessionId === '') return
        var stamp = Number(source[sessionId])
        if (!Number.isFinite(stamp) || stamp <= 0) return
        out[sessionId] = stamp
      })
      return out
    }

    /**
     * Карта порядков: только существующие воркспейсы, группы и избранное.
     * @param {any} raw
     * @param {object} workspaces - уже нормализованные записи
     * @returns {object}
     */
    function normalizeSorts(raw, workspaces) {
      var out = {}
      if (raw === null || raw === undefined || typeof raw !== 'object') return out
      Object.keys(raw).forEach(function (key) {
        var mode = raw[key]
        if (!isSort(mode)) return
        var cut = key.indexOf('\u0000')
        if (cut <= 0) return
        var workspaceId = key.slice(0, cut)
        var groupId = key.slice(cut + 1)
        var entry = workspaces[workspaceId]
        if (entry === undefined) return
        if (groupId !== FAV_KEY && findNode(entry, groupId) === null) return
        out[key] = mode
      })
      return out
    }

    /**
     * Карта порядка САМИХ групп: ключ — воркспейс, значение — режим. Запись
     * чужого (уже удалённого) воркспейса — запись без адресата, поэтому она
     * отбрасывается, как и в картах порядков и свёрнутости.
     * @param {any} raw
     * @param {object} workspaces - уже нормализованные записи
     * @returns {object}
     */
    function normalizeGroupSorts(raw, workspaces) {
      var out = {}
      if (raw === null || raw === undefined || typeof raw !== 'object') return out
      Object.keys(raw).forEach(function (workspaceId) {
        if (workspaceId === '') return
        if (!hasOwn(workspaces, workspaceId)) return
        var mode = raw[workspaceId]
        if (!isGroupSort(mode) || mode === GROUP_SORT_MODES[0]) return
        out[workspaceId] = mode
      })
      return out
    }

    /**
     * Карта свёрнутости: ключ — «воркспейс + узел» (группа, подгруппа или
     * {@link FAV_KEY}), значение — `true`. Адресация та же, что у карты
     * порядков, поэтому неизвестное и мусор отбрасываются так же: свёрнутость
     * удалённого узла — это запись без адресата.
     * @param {any} raw
     * @param {object} workspaces - уже нормализованные записи
     * @returns {object}
     */
    function normalizeCollapsed(raw, workspaces) {
      var out = {}
      if (raw === null || raw === undefined || typeof raw !== 'object') return out
      Object.keys(raw).forEach(function (key) {
        // Только `true`: `false` — это «развёрнута», то есть отсутствие ключа.
        if (raw[key] !== true) return
        var cut = key.indexOf('\u0000')
        if (cut <= 0) return
        var workspaceId = key.slice(0, cut)
        var nodeId = key.slice(cut + 1)
        var entry = workspaces[workspaceId]
        if (entry === undefined) return
        if (nodeId !== FAV_KEY && findNode(entry, nodeId) === null) return
        out[key] = true
      })
      return out
    }

    /**
     * Закрепления: ключ — группа или избранное, значение — её участники.
     * Чужие и несуществующие ссылки отбрасываются.
     * @returns {object}
     */
    function normalizePinned(raw, groups, assignments, favorites) {
      var out = {}
      if (raw === null || raw === undefined || typeof raw !== 'object') return out
      var known = new Set()
      for (var g = 0; g < groups.length; g += 1) {
        known.add(groups[g].id)
        var children = childrenOf(groups[g])
        for (var c = 0; c < children.length; c += 1) known.add(children[c].id)
      }
      Object.keys(raw).forEach(function (key) {
        if (key !== FAV_KEY && !known.has(key)) return
        var kept = uniqueIds(raw[key]).filter(function (sessionId) {
          return key === FAV_KEY ? favorites.indexOf(sessionId) >= 0 : assignments[sessionId] === key
        })
        if (kept.length > 0) out[key] = kept
      })
      return out
    }

    /**
     * Текст заметки в хранимом виде: строка без крайних пробелов, `''` —
     * заметки нет. Внутренние переводы строк сохраняются: вставленный
     * многострочный текст не должен схлопываться в одну строку.
     * @param {any} raw
     * @returns {string}
     */
    function normalizeNoteText(raw) {
      if (typeof raw !== 'string') return ''
      return raw.replace(/\r\n?/g, '\n').trim()
    }

    /**
     * Заметки сессий: ключ — сессия, значение — текст. Живой является только
     * заметка сессии, назначенной узлу: вне группы и в избранном её негде
     * показать и нечем удалить, поэтому такие записи отбрасываются.
     * @param {any} raw
     * @param {object} assignments
     * @returns {object}
     */
    function normalizeNotes(raw, assignments) {
      var out = {}
      if (raw === null || raw === undefined || typeof raw !== 'object') return out
      Object.keys(raw).forEach(function (sessionId) {
        if (sessionId === '' || !hasOwn(assignments, sessionId)) return
        var text = normalizeNoteText(raw[sessionId])
        if (text === '') return
        out[sessionId] = text
      })
      return out
    }

    /**
     * Нормализовать прочитанное состояние: отбросить битое, ссылки на
     * несуществующие группы и мусор в назначениях.
     * @param {any} raw
     * @returns {{v: number, workspaces: object, settings: {sidebarOpacity: number}, seen: object}}
     */
    function normalizeState(raw) {
      var out = emptyState()
      if (raw === null || raw === undefined || typeof raw !== 'object') return out
      out.settings = normalizeSettings(raw.settings)
      out.seen = normalizeSeen(raw.seen)
      var workspaces = raw.workspaces
      if (workspaces === null || workspaces === undefined || typeof workspaces !== 'object') return out
      Object.keys(workspaces).forEach(function (workspaceId) {
        if (workspaceId === '') return
        var entry = workspaces[workspaceId]
        if (entry === null || entry === undefined || typeof entry !== 'object') return
        var groups = []
        var seen = new Set()
        var list = Array.isArray(entry.groups) ? entry.groups : []
        for (var i = 0; i < list.length; i += 1) {
          var group = list[i]
          if (!validGroup(group) || seen.has(group.id)) continue
          seen.add(group.id)
          var name = typeof group.name === 'string' ? group.name.trim() : ''
          var children = []
          var rawChildren = Array.isArray(group.children) ? group.children : []
          for (var c = 0; c < rawChildren.length; c += 1) {
            var child = rawChildren[c]
            if (!validGroup(child) || seen.has(child.id)) continue
            seen.add(child.id)
            var childName = typeof child.name === 'string' ? child.name.trim() : ''
            children.push(nodeWithStamps({
              id: child.id,
              name: childName === '' ? 'Subgroup' : childName,
              color: isColor(child.color) ? child.color : null,
            }, child))
          }
          groups.push(nodeWithStamps({
            id: group.id,
            name: name === '' ? 'Group' : name,
            color: isColor(group.color) ? group.color : null,
            children: children,
            // Старый документ границы не знает — `0` воспроизводит прежний
            // вид: чаты над всеми подгруппами.
            chatsAt: chatsAtOf({ children: children, chatsAt: group.chatsAt }),
          }, group))
        }
        var assignments = {}
        var rawAssignments = entry.assignments
        if (rawAssignments !== null && rawAssignments !== undefined && typeof rawAssignments === 'object') {
          Object.keys(rawAssignments).forEach(function (sessionId) {
            var groupId = rawAssignments[sessionId]
            if (sessionId === '' || typeof groupId !== 'string' || !seen.has(groupId)) return
            assignments[sessionId] = groupId
          })
        }
        // Избранное и группа — взаимоисключающие: назначение сильнее.
        var favorites = uniqueIds(entry.favorites).filter(function (sessionId) {
          return !hasOwn(assignments, sessionId)
        })
        out.workspaces[workspaceId] = entryOf(groups, assignments, favorites, normalizePinned(entry.pinned, groups, assignments, favorites), normalizeNotes(entry.notes, assignments))
      })
      out.sorts = normalizeSorts(raw.sorts, out.workspaces)
      out.groupSorts = normalizeGroupSorts(raw.groupSorts, out.workspaces)
      out.collapsed = normalizeCollapsed(raw.collapsed, out.workspaces)
      return out
    }

    /**
     * Копия состояния с заменёнными полями верхнего уровня.
     *
     * Собирать состояние литералом `{ v: 1, workspaces, settings, seen, sorts }`
     * значит терять любое поле, которое появится позже: операция, правящая
     * одно, обнуляет остальные (это уже случалось с заметками, а затем с
     * картой свёрнутости). Поэтому копия делается от ТЕКУЩЕГО состояния, а
     * перечисляются только те поля, которые операция действительно меняет.
     * @param {object} state
     * @param {object} patch - поля верхнего уровня, которые меняются
     * @returns {object}
     */
    function withState(state, patch) {
      return Object.assign({}, state, { seen: state.seen || {}, sorts: state.sorts || {}, groupSorts: state.groupSorts || {}, collapsed: state.collapsed || {} }, patch, { v: 1 })
    }

    /**
     * Скопировать состояние с изменённой записью одного воркспейса.
     * @param {object} state
     * @param {string} workspaceId
     * @param {Function} update - (entry) => entry
     * @returns {object}
     */
    function withWorkspace(state, workspaceId, update) {
      var current = state.workspaces[workspaceId]
      if (current === null || current === undefined) current = EMPTY_ENTRY
      var base = entryOf(
        Array.isArray(current.groups) ? current.groups : [],
        current.assignments !== null && typeof current.assignments === 'object' ? current.assignments : {},
        Array.isArray(current.favorites) ? current.favorites : [],
        current.pinned !== null && typeof current.pinned === 'object' ? current.pinned : {},
        current.notes !== null && typeof current.notes === 'object' ? current.notes : {},
      )
      var next = update(base)
      if (next === base) return state
      var workspaces = Object.assign({}, state.workspaces)
      workspaces[workspaceId] = next
      return withState(state, { workspaces: workspaces })
    }

    /**
     * Найти узел по id: группу (`parent === null`) или подгруппу.
     * @param {object} entry
     * @param {string} nodeId
     * @returns {{node: object, parent: (object|null)}|null}
     */
    function findNode(entry, nodeId) {
      if (entry === null || entry === undefined || typeof nodeId !== 'string' || nodeId === '') return null
      for (var i = 0; i < entry.groups.length; i += 1) {
        var group = entry.groups[i]
        if (group.id === nodeId) return { node: group, parent: null }
        var children = childrenOf(group)
        for (var j = 0; j < children.length; j += 1) {
          if (children[j].id === nodeId) return { node: children[j], parent: group }
        }
      }
      return null
    }

    /** Найти группу (не подгруппу) по id. */
    function findGroup(entry, groupId) {
      if (entry === null || entry === undefined || typeof groupId !== 'string' || groupId === '') return null
      for (var i = 0; i < entry.groups.length; i += 1) {
        if (entry.groups[i].id === groupId) return entry.groups[i]
      }
      return null
    }

    /**
     * Снять id из всех списков закреплений.
     * @param {object} pinned
     * @param {string} sessionId
     * @returns {object} тот же объект, если снимать нечего
     */
    function withoutPinned(pinned, sessionId) {
      var changed = false
      var out = {}
      Object.keys(pinned).forEach(function (key) {
        var list = Array.isArray(pinned[key]) ? pinned[key] : []
        var kept = list.filter(function (id) { return id !== sessionId })
        if (kept.length !== list.length) changed = true
        if (kept.length > 0) out[key] = kept
      })
      return changed ? out : pinned
    }

    /**
     * Убрать id из избранного.
     * @param {Array<string>} favorites
     * @param {string} sessionId
     * @returns {Array<string>} тот же массив, если id там нет
     */
    function withoutFavorite(favorites, sessionId) {
      if (favorites.indexOf(sessionId) < 0) return favorites
      return favorites.filter(function (id) { return id !== sessionId })
    }

    /**
     * Снять заметку сессии.
     * @param {object} notes
     * @param {string} sessionId
     * @returns {object} та же карта, если заметки нет
     */
    function withoutNote(notes, sessionId) {
      if (notes === null || notes === undefined || typeof notes !== 'object') return notes
      if (!hasOwn(notes, sessionId)) return notes
      var next = Object.assign({}, notes)
      delete next[sessionId]
      return next
    }

    /**
     * Добавить группу в конец списка.
     * @param {object} state
     * @param {string} workspaceId
     * @param {{id: string, name: string, color?: (string|null)}} group
     * @returns {object}
     */
    function addGroup(state, workspaceId, group) {
      return withWorkspace(state, workspaceId, function (entry) {
        var now = Date.now()
        return entryOf(entry.groups.concat([{
          id: group.id,
          name: group.name,
          color: isColor(group.color) ? group.color : null,
          children: [],
          chatsAt: 0,
          createdAt: now,
          touchedAt: now,
        }]), entry.assignments, entry.favorites, entry.pinned, entry.notes)
      })
    }

    /**
     * Добавить подгруппу в НАЧАЛО списка подгрупп группы (вложенность один
     * уровень). Имя обязательно, цвет — нет. Новое принято ставить наверх: у
     * только что созданной подгруппы есть имя и больше ничего, а искать её
     * внизу длинной карточки — работа без пользы. Граница чатов сдвигается
     * вместе с подгруппой, поэтому новая карточка оказывается выше чатов, а
     * уже стоявшие над чатами подгруппы остаются над ними.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} groupId - родительская группа
     * @param {{id: string, name: string, color?: (string|null)}} child
     * @returns {object}
     */
    function addSubgroupIn(state, workspaceId, groupId, child) {
      return withWorkspace(state, workspaceId, function (entry) {
        if (findNode(entry, child.id) !== null) return entry
        var group = findGroup(entry, groupId)
        if (group === null) return entry
        var now = Date.now()
        var groups = entry.groups.map(function (item) {
          if (item.id !== groupId) return item
          var children = childrenOf(item)
          return Object.assign({}, item, {
            children: [{
              id: child.id,
              name: child.name,
              color: isColor(child.color) ? child.color : null,
              createdAt: now,
              touchedAt: now,
            }].concat(children),
            chatsAt: chatsAtOf(item) + 1,
            touchedAt: now,
          })
        })
        return entryOf(groups, entry.assignments, entry.favorites, entry.pinned, entry.notes)
      })
    }

    /**
     * Назначить сессию группе (только существующей). Избранное и закрепления
     * снимаются: сессия живёт в одном месте и выше своего списка.
     * @returns {object}
     */
    function assignToGroup(state, workspaceId, sessionId, groupId) {
      return withWorkspace(state, workspaceId, function (entry) {
        if (findNode(entry, groupId) === null) return entry
        var same = entry.assignments[sessionId] === groupId
        var assignments = entry.assignments
        if (!same) {
          assignments = Object.assign({}, entry.assignments)
          assignments[sessionId] = groupId
        }
        var favorites = withoutFavorite(entry.favorites, sessionId)
        var pinned = withoutPinned(entry.pinned, sessionId)
        if (same && favorites === entry.favorites && pinned === entry.pinned) return entry
        // Карточка-получатель меняется: «по изменению» она встаёт наверх.
        var touched = entryWithTouchedNode(entry, groupId)
        return entryOf(touched.groups, assignments, favorites, pinned, entry.notes)
      })
    }

    /**
     * Снять назначение сессии. Заметка уходит вместе с ним: вне группы её не
     * показать и нечем удалить.
     * @returns {object}
     */
    function clearAssignment(state, workspaceId, sessionId) {
      return withWorkspace(state, workspaceId, function (entry) {
        if (!hasOwn(entry.assignments, sessionId)) return entry
        var assignments = Object.assign({}, entry.assignments)
        delete assignments[sessionId]
        return entryOf(entry.groups, assignments, entry.favorites, withoutPinned(entry.pinned, sessionId), withoutNote(entry.notes, sessionId))
      })
    }

    /**
     * Заметка сессии (пустая строка, если её нет).
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} sessionId
     * @returns {string}
     */
    function noteOf(state, workspaceId, sessionId) {
      var entry = state !== null && state !== undefined && state.workspaces ? state.workspaces[workspaceId] : undefined
      if (entry === undefined || entry === null) return ''
      var notes = entry.notes
      if (notes === null || typeof notes !== 'object') return ''
      return typeof notes[sessionId] === 'string' ? notes[sessionId] : ''
    }

    /**
     * Записать заметку сессии в группе. Пустой текст (или одни пробелы) снимает
     * заметку. Сессии вне группы заметку не получают: показать её негде.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} sessionId
     * @param {any} text
     * @returns {object} тот же state, если менять нечего
     */
    function setNoteIn(state, workspaceId, sessionId, text) {
      return withWorkspace(state, workspaceId, function (entry) {
        if (typeof sessionId !== 'string' || sessionId === '') return entry
        if (!hasOwn(entry.assignments, sessionId)) return entry
        var normalized = normalizeNoteText(text)
        var notes = entry.notes !== null && typeof entry.notes === 'object' ? entry.notes : {}
        var had = typeof notes[sessionId] === 'string' ? notes[sessionId] : ''
        if (normalized === had) return entry
        var next = Object.assign({}, notes)
        if (normalized === '') delete next[sessionId]
        else next[sessionId] = normalized
        return entryOf(entry.groups, entry.assignments, entry.favorites, entry.pinned, next)
      })
    }

    /**
     * Поставить/снять звезду избранного. Звезда снимает назначение группе:
     * одно место на сессию, иначе она показывалась бы дважды.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} sessionId
     * @param {boolean} on
     * @returns {object}
     */
    function setFavoriteIn(state, workspaceId, sessionId, on) {
      return withWorkspace(state, workspaceId, function (entry) {
        var wanted = on === true
        var isFavorite = entry.favorites.indexOf(sessionId) >= 0
        var pinned = withoutPinned(entry.pinned, sessionId)
        if (wanted === isFavorite) {
          if (pinned === entry.pinned) return entry
          return entryOf(entry.groups, entry.assignments, entry.favorites, pinned, entry.notes)
        }
        if (wanted) {
          var assignments = Object.assign({}, entry.assignments)
          delete assignments[sessionId]
          return entryOf(entry.groups, assignments, entry.favorites.concat([sessionId]), pinned, withoutNote(entry.notes, sessionId))
        }
        return entryOf(entry.groups, entry.assignments, withoutFavorite(entry.favorites, sessionId), pinned, entry.notes)
      })
    }

    /**
     * Переключить закрепление сессии внутри группы (или избранного). Закрепить
     * можно только участника: pin — свойство группы, а не сессии.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} groupKey - id группы или {@link FAV_KEY}
     * @param {string} sessionId
     * @returns {object}
     */
    function togglePinIn(state, workspaceId, groupKey, sessionId) {
      return withWorkspace(state, workspaceId, function (entry) {
        var member = groupKey === FAV_KEY
          ? entry.favorites.indexOf(sessionId) >= 0
          : entry.assignments[sessionId] === groupKey
        if (!member) return entry
        var current = Array.isArray(entry.pinned[groupKey]) ? entry.pinned[groupKey] : []
        var pinned = Object.assign({}, entry.pinned)
        var index = current.indexOf(sessionId)
        if (index >= 0) {
          var kept = current.slice(0, index).concat(current.slice(index + 1))
          if (kept.length > 0) pinned[groupKey] = kept
          else delete pinned[groupKey]
        } else {
          pinned[groupKey] = current.concat([sessionId])
        }
        return entryOf(entry.groups, entry.assignments, entry.favorites, pinned, entry.notes)
      })
    }

    /** Переименовать группу. */
    function renameGroupIn(state, workspaceId, groupId, name) {
      return renameNodeIn(state, workspaceId, groupId, name)
    }

    /** Задать цвет группы (`null` — снять). */
    function setGroupColorIn(state, workspaceId, groupId, color) {
      return setNodeColorIn(state, workspaceId, groupId, color)
    }

    /**
     * Переименовать узел — группу или подгруппу. Одна функция на оба вида:
     * у id узлов общее пространство имён, и панель не должна знать, что
     * именно она переименовывает.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} nodeId
     * @param {string} name
     * @returns {object}
     */
    function renameNodeIn(state, workspaceId, nodeId, name) {
      return withWorkspace(state, workspaceId, function (entry) {
        var patched = patchNode(entry.groups, nodeId, function (node) {
          return touchedNode(Object.assign({}, node, { name: name }))
        })
        if (patched === null) return entry
        return entryOf(patched, entry.assignments, entry.favorites, entry.pinned, entry.notes)
      })
    }

    /**
     * Задать (или снять, `null`) цвет узла — группы или подгруппы.
     * @returns {object}
     */
    function setNodeColorIn(state, workspaceId, nodeId, color) {
      return withWorkspace(state, workspaceId, function (entry) {
        var value = isColor(color) ? color : null
        var patched = patchNode(entry.groups, nodeId, function (node) {
          return touchedNode(Object.assign({}, node, { color: value }))
        })
        if (patched === null) return entry
        return entryOf(patched, entry.assignments, entry.favorites, entry.pinned, entry.notes)
      })
    }

    /**
     * Заменить узел по id, сохранив структуру: `groups` пересобирается и при
     * правке подгруппы (запись воркспейса собирают все операции, поэтому
     * мутировать объект на месте нельзя).
     * @param {Array<object>} groups
     * @param {string} nodeId
     * @param {Function} mapper - (node) => node
     * @returns {Array<object>|null} новые группы или `null`, если узла нет
     */
    function patchNode(groups, nodeId, mapper) {
      var found = false
      var next = groups.map(function (group) {
        if (group.id === nodeId) {
          found = true
          return mapper(group)
        }
        var children = childrenOf(group)
        var changed = false
        var patchedChildren = children.map(function (child) {
          if (child.id !== nodeId) return child
          changed = true
          return mapper(child)
        })
        return changed ? Object.assign({}, group, { children: patchedChildren }) : group
      })
      return found || next.some(function (group, index) { return group !== groups[index] }) ? next : null
    }

    /**
     * Пометить узел изменённым: `touchedAt` — момент последней правки самой
     * карточки (имя, цвет, членство). Без этой метки порядок «по изменению»
     * видел бы только активность сессий, и переименование группы не поднимало
     * бы её наверх.
     * @param {object} node
     * @returns {object}
     */
    function touchedNode(node) {
      return Object.assign({}, node, { touchedAt: Date.now() })
    }

    /**
     * Запись воркспейса с помеченным узлом (группой или подгруппой). Узел не
     * найден — запись возвращается как есть.
     * @param {object} entry
     * @param {string} nodeId
     * @returns {object}
     */
    function entryWithTouchedNode(entry, nodeId) {
      var patched = patchNode(entry.groups, nodeId, touchedNode)
      if (patched === null) return entry
      return entryOf(patched, entry.assignments, entry.favorites, entry.pinned, entry.notes)
    }

    /**
     * Ключ узла в картах состояния верхнего уровня: воркспейс + узел (группа,
     * подгруппа или {@link FAV_KEY}). Один ключ на обе карты — порядков и
     * свёрнутости: адрес узла не должен зависеть от того, что по нему хранят.
     */
    function nodeKey(workspaceId, nodeId) {
      return workspaceId + '\u0000' + nodeId
    }

    /**
     * Порядок группы (или избранного). Карта живёт в состоянии целиком, а не в
     * записи воркспейса: её нельзя потерять, пересобирая запись любой операцией.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} groupId
     * @returns {string}
     */
    function sortOf(state, workspaceId, groupId) {
      var sorts = state !== null && state !== undefined && state.sorts !== null && typeof state.sorts === 'object' ? state.sorts : {}
      var mode = sorts[nodeKey(workspaceId, groupId)]
      return isSort(mode) ? mode : SORT_MODES[0]
    }

    /** Задать порядок группы: свой у каждой группы, а не общая настройка. */
    function setGroupSortIn(state, workspaceId, groupId, sort) {
      if (!isSort(sort)) return state
      var key = nodeKey(workspaceId, groupId)
      var sorts = state.sorts !== null && state.sorts !== undefined && typeof state.sorts === 'object' ? state.sorts : {}
      if (sorts[key] === sort) return state
      var next = Object.assign({}, sorts)
      next[key] = sort
      return withState(state, { sorts: next })
    }

    /**
     * Порядок самих карточек групп в панели. Живёт в карте верхнего уровня по
     * воркспейсу: панель показывает один воркспейс, но его режим не должен
     * переезжать в другой при переключении.
     * @param {object} state
     * @param {string} workspaceId
     * @returns {string} `manual` | `updated` | `created`
     */
    function groupSortOf(state, workspaceId) {
      var map = state !== null && state !== undefined && state.groupSorts !== null && typeof state.groupSorts === 'object' ? state.groupSorts : {}
      var mode = map[workspaceId]
      return isGroupSort(mode) ? mode : GROUP_SORT_MODES[0]
    }

    /**
     * Задать порядок карточек групп. `manual` — режим по умолчанию, поэтому он
     * не пишется: отсутствие ключа и означает ручной порядок массива.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} mode
     * @returns {object}
     */
    function setWorkspaceGroupSortIn(state, workspaceId, mode) {
      if (!isGroupSort(mode)) return state
      if (groupSortOf(state, workspaceId) === mode) return state
      var map = state.groupSorts !== null && state.groupSorts !== undefined && typeof state.groupSorts === 'object' ? state.groupSorts : {}
      var next = Object.assign({}, map)
      if (mode === GROUP_SORT_MODES[0]) delete next[workspaceId]
      else next[workspaceId] = mode
      return withState(state, { groupSorts: next })
    }

    /**
     * Свёрнут ли узел в этом воркспейсе. Свёрнутость — не свойство узла, а
     * карта состояния: узлы пересобирают нормализация и объединение снимков,
     * и флаг на узле терялся бы при каждом слиянии вкладок.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} nodeId - группа, подгруппа или {@link FAV_KEY}
     * @returns {boolean}
     */
    function isCollapsed(state, workspaceId, nodeId) {
      if (state === null || state === undefined) return false
      var collapsed = state.collapsed
      if (collapsed === null || collapsed === undefined || typeof collapsed !== 'object') return false
      return collapsed[nodeKey(workspaceId, nodeId)] === true
    }

    /**
     * Свернуть/развернуть узел. Неизвестный узел (и выдуманный воркспейс) —
     * no-op: свёрнутость без адресата не нужна ни панели, ни документу.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} nodeId
     * @returns {object}
     */
    function toggleCollapsedIn(state, workspaceId, nodeId) {
      if (typeof nodeId !== 'string' || nodeId === '') return state
      var entry = state.workspaces !== null && typeof state.workspaces === 'object' ? state.workspaces[workspaceId] : undefined
      if (entry === undefined || entry === null) return state
      if (nodeId !== FAV_KEY && findNode(entry, nodeId) === null) return state
      var key = nodeKey(workspaceId, nodeId)
      var collapsed = state.collapsed !== null && state.collapsed !== undefined && typeof state.collapsed === 'object' ? state.collapsed : {}
      var next = Object.assign({}, collapsed)
      if (next[key] === true) delete next[key]
      else next[key] = true
      return withState(state, { collapsed: next })
    }

    /** Удалить группу; её сессии возвращаются в обычный вид. */
    function removeGroupIn(state, workspaceId, groupId) {
      return removeNodeIn(state, workspaceId, groupId)
    }

    /**
     * Удалить узел: группу вместе с её подгруппами или одну подгруппу. Сессии
     * удалённых узлов возвращаются в обычный вид (назначение снимается), их
     * закрепления и порядки уходят вместе с узлами.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} nodeId
     * @returns {object}
     */
    function removeNodeIn(state, workspaceId, nodeId) {
      var next = withWorkspace(state, workspaceId, function (entry) {
        var found = findNode(entry, nodeId)
        if (found === null) return entry
        var gone = [nodeId]
        var groups
        if (found.parent === null) {
          var children = childrenOf(found.node)
          for (var i = 0; i < children.length; i += 1) gone.push(children[i].id)
          groups = entry.groups.filter(function (group) { return group.id !== nodeId })
        } else {
          groups = entry.groups.map(function (group) {
            if (group.id !== found.parent.id) return group
            var children = childrenOf(group)
            var removedAt = -1
            for (var c = 0; c < children.length; c += 1) {
              if (children[c].id === nodeId) { removedAt = c; break }
            }
            var chatsAt = chatsAtOf(group)
            return Object.assign({}, group, {
              children: children.filter(function (child) { return child.id !== nodeId }),
              // Удалённая подгруппа стояла над чатами — граница сдвигается
              // вместе с её местом, иначе чаты «перепрыгнули» бы подгруппу.
              chatsAt: removedAt >= 0 && removedAt < chatsAt ? chatsAt - 1 : chatsAt,
            })
          })
        }
        var assignments = {}
        Object.keys(entry.assignments).forEach(function (sessionId) {
          if (gone.indexOf(entry.assignments[sessionId]) < 0) assignments[sessionId] = entry.assignments[sessionId]
        })
        var pinned = Object.assign({}, entry.pinned)
        for (var g = 0; g < gone.length; g += 1) delete pinned[gone[g]]
        // Заметки сессий, вернувшихся в обычный список, уходят вместе с
        // назначением: показывать их больше негде.
        var notes = {}
        Object.keys(entry.notes).forEach(function (sessionId) {
          if (hasOwn(assignments, sessionId)) notes[sessionId] = entry.notes[sessionId]
        })
        return entryOf(groups, assignments, entry.favorites, pinned, notes)
      })
      return withoutNodeKeys(next, workspaceId, goneIdsOf(state, workspaceId, nodeId))
    }

    /**
     * Id узлов, которые исчезнут вместе с удаляемым: сама группа и её
     * подгруппы (у подгруппы — только она).
     * @returns {Array<string>}
     */
    function goneIdsOf(state, workspaceId, nodeId) {
      var entry = state.workspaces[workspaceId]
      var found = entry === undefined || entry === null ? null : findNode(entry, nodeId)
      if (found === null) return []
      if (found.parent === null) {
        return [nodeId].concat(childrenOf(found.node).map(function (child) { return child.id }))
      }
      return [nodeId]
    }

    /**
     * Убрать следы удалённых узлов из карт состояния верхнего уровня: порядки
     * и свёрнутость. Обе карты адресуются одним ключом «воркспейс + узел»,
     * поэтому и убираются вместе — иначе состояние копило бы записи без
     * адресата, а `normalizeState` выбрасывал бы их только при следующей
     * загрузке.
     * @returns {object} тот же state, если убирать нечего
     */
    function withoutNodeKeys(state, workspaceId, nodeIds) {
      var patch = {}
      var sorts = dropNodeKeys(state.sorts, workspaceId, nodeIds)
      if (sorts !== null) patch.sorts = sorts
      var collapsed = dropNodeKeys(state.collapsed, workspaceId, nodeIds)
      if (collapsed !== null) patch.collapsed = collapsed
      if (Object.keys(patch).length === 0) return state
      return withState(state, patch)
    }

    /**
     * Копия карты без ключей перечисленных узлов.
     * @param {any} map - карта вида `{workspaceId + '\u0000' + nodeId: ...}`
     * @param {string} workspaceId
     * @param {Array<string>} nodeIds
     * @returns {object|null} null, если убирать нечего
     */
    function dropNodeKeys(map, workspaceId, nodeIds) {
      var source = map !== null && map !== undefined && typeof map === 'object' ? map : {}
      var next = null
      for (var i = 0; i < nodeIds.length; i += 1) {
        var key = nodeKey(workspaceId, nodeIds[i])
        if (!hasOwn(source, key)) continue
        if (next === null) next = Object.assign({}, source)
        delete next[key]
      }
      return next
    }

    /**
     * Переставить группу по индексу списка.
     * @returns {object}
     */
    function moveGroupIn(state, workspaceId, groupId, toIndex) {
      return withWorkspace(state, workspaceId, function (entry) {
        var from = -1
        for (var i = 0; i < entry.groups.length; i += 1) {
          if (entry.groups[i].id === groupId) { from = i; break }
        }
        if (from < 0) return entry
        var target = clamp(Number(toIndex) || 0, 0, entry.groups.length)
        if (target > from) target -= 1
        if (target === from) return entry
        var next = entry.groups.slice()
        var moved = next.splice(from, 1)[0]
        next.splice(target, 0, moved)
        return entryOf(next, entry.assignments, entry.favorites, entry.pinned, entry.notes)
      })
    }

    /**
     * Переставить подгруппу внутри её группы. Подгруппа меняет только порядок
     * массива `children` своего родителя: уехать в чужую группу перестановкой
     * нельзя (вложенность один уровень, и это решает `assignToGroup`, а не
     * drag), поэтому `groupId` — обязательный аргумент, а не поиск по всем
     * группам.
     *
     * Второе, что меняет операция, — граница чатов (`chatsAt`): `side`
     * говорит, по какую сторону блока сессий бросили подгруппу. `'above'` —
     * подгруппа встаёт над чатами (и остаётся над ними), `'below'` — под
     * ними; без `side` подгруппа остаётся в своей прежней половине. Так
     * перестановка внутри зоны и перенос через чаты — один вызов, а не два
     * разных пути с разной арифметикой.
     * @param {object} state
     * @param {string} workspaceId
     * @param {string} groupId
     * @param {string} childId
     * @param {number} toIndex - индекс в списке подгрупп группы (как раньше)
     * @param {'above'|'below'} [side] - сторона блока чатов для броска
     * @returns {object} тот же state, если переставлять нечего
     */
    function moveSubgroupIn(state, workspaceId, groupId, childId, toIndex, side) {
      return withWorkspace(state, workspaceId, function (entry) {
        var parent = findGroup(entry, groupId)
        if (parent === null) return entry
        var children = childrenOf(parent)
        var from = -1
        for (var i = 0; i < children.length; i += 1) {
          if (children[i].id === childId) { from = i; break }
        }
        if (from < 0) return entry
        var target = clamp(Number(toIndex) || 0, 0, children.length)
        if (target > from) target -= 1
        var chatsAt = chatsAtOf(parent)
        // Сколько подгрупп останется над чатами после изъятия переставляемой.
        var base = chatsAt - (from < chatsAt ? 1 : 0)
        var place = side === 'above' || side === 'below' ? side : (from < chatsAt ? 'above' : 'below')
        var nextChatsAt = place === 'above' ? base + 1 : base
        if (target === from && nextChatsAt === chatsAt) return entry
        var next = children.slice()
        var moved = next.splice(from, 1)[0]
        next.splice(target, 0, moved)
        var groups = entry.groups.map(function (group) {
          if (group.id !== groupId) return group
          return Object.assign({}, group, { children: next, chatsAt: nextChatsAt })
        })
        return entryOf(groups, entry.assignments, entry.favorites, entry.pinned, entry.notes)
      })
    }

    /**
     * Снять назначения сессий, уехавших в ДРУГОЙ воркспейс, чтобы сессия не
     * осталась невидимой без единого способа вернуть её (её группы живут в
     * старом воркспейсе).
     * @param {object} state
     * @param {Array<object>|null|undefined} workspaceItems - `workspaces.list.items`
     * @returns {object} тот же объект, если менять нечего
     */
    function pruneMoved(state, workspaceItems) {
      if (!Array.isArray(workspaceItems)) return state
      var owner = new Map()
      for (var i = 0; i < workspaceItems.length; i += 1) {
        var ids = Array.isArray(workspaceItems[i].sessionIds) ? workspaceItems[i].sessionIds : []
        for (var j = 0; j < ids.length; j += 1) owner.set(ids[j], workspaceItems[i].workspaceId)
      }
      var changed = false
      var workspaces = {}
      Object.keys(state.workspaces).forEach(function (workspaceId) {
        var entry = state.workspaces[workspaceId]
        function moved(sessionId) {
          return owner.has(sessionId) && owner.get(sessionId) !== workspaceId
        }
        var assignments = {}
        Object.keys(entry.assignments).forEach(function (sessionId) {
          if (moved(sessionId)) { changed = true; return }
          assignments[sessionId] = entry.assignments[sessionId]
        })
        var favorites = []
        var favoriteIds = Array.isArray(entry.favorites) ? entry.favorites : []
        for (var k = 0; k < favoriteIds.length; k += 1) {
          if (moved(favoriteIds[k])) { changed = true; continue }
          favorites.push(favoriteIds[k])
        }
        var pinned = {}
        var rawPinned = entry.pinned !== null && typeof entry.pinned === 'object' ? entry.pinned : {}
        Object.keys(rawPinned).forEach(function (key) {
          var list = Array.isArray(rawPinned[key]) ? rawPinned[key] : []
          var kept = []
          for (var n = 0; n < list.length; n += 1) {
            if (moved(list[n])) { changed = true; continue }
            kept.push(list[n])
          }
          if (kept.length > 0) pinned[key] = kept
        })
        var notes = {}
        Object.keys(entry.notes !== null && typeof entry.notes === 'object' ? entry.notes : {}).forEach(function (sessionId) {
          if (moved(sessionId)) { changed = true; return }
          notes[sessionId] = entry.notes[sessionId]
        })
        workspaces[workspaceId] = entryOf(entry.groups, assignments, favorites, pinned, notes)
      })
      if (!changed) return state
      return withState(state, { workspaces: workspaces })
    }

    /**
     * Id сессий, которые надо спрятать из обычного списка: назначены группе
     * или лежат в избранном, всё ещё принадлежат тому же воркспейсу и не
     * являются пустой болванкой «New session» (иначе её не вернуть).
     * @param {object} state
     * @param {Array<object>|null|undefined} workspaceItems
     * @param {Set<string>|Array<string>|null|undefined} blankIds
     * @returns {Array<string>}
     */
    function hiddenSessionIds(state, workspaceItems, blankIds) {
      var owner = new Map()
      if (Array.isArray(workspaceItems)) {
        for (var i = 0; i < workspaceItems.length; i += 1) {
          var ids = Array.isArray(workspaceItems[i].sessionIds) ? workspaceItems[i].sessionIds : []
          for (var j = 0; j < ids.length; j += 1) owner.set(ids[j], workspaceItems[i].workspaceId)
        }
      }
      var blank = blankIds instanceof Set ? blankIds : new Set(Array.isArray(blankIds) ? blankIds : [])
      var out = []
      Object.keys(state.workspaces).forEach(function (workspaceId) {
        var entry = state.workspaces[workspaceId]
        function keep(sessionId) {
          if (blank.has(sessionId)) return
          if (owner.size > 0 && owner.get(sessionId) !== workspaceId) return
          if (out.indexOf(sessionId) < 0) out.push(sessionId)
        }
        Object.keys(entry.assignments).forEach(function (sessionId) {
          if (findNode(entry, entry.assignments[sessionId]) === null) return
          keep(sessionId)
        })
        var favorites = Array.isArray(entry.favorites) ? entry.favorites : []
        for (var k = 0; k < favorites.length; k += 1) keep(favorites[k])
      })
      return out
    }

    /** CSS-правила, прячущие строки назначенных сессий. */
    function hiddenCss(sessionIds) {
      return sessionIds.map(function (sessionId) {
        return '[role="treeitem"][data-row-key="session:' + sessionId + '"]{display:none!important}'
      }).join('\n')
    }

    /**
     * Выделен ли сейчас текст в документе.
     *
     * Нужно имени карточки: оно и кнопка (клик сворачивает), и обычный текст
     * (его выделяют мышью). Жест выделения начинается с того же `mousedown`, а
     * `click` приходит после `mouseup` — без проверки выделение ещё и
     * переключало бы карточку. Пустое выделение и среда без `window` — `false`.
     * @returns {boolean}
     */
    function hasTextSelection() {
      if (typeof window === 'undefined' || window === null) return false
      if (typeof window.getSelection !== 'function') return false
      var selection = window.getSelection()
      if (selection === null || selection === undefined) return false
      // Выделенные одни пробелы (перетаскивание по пустому месту) — не повод
      // считать это копированием названия.
      return String(selection.toString()).trim() !== ''
    }

    // ── Транслятор ──────────────────────────────────────────────────────────

    /**
     * Переводчик с фолбэком на английский.
     * @param {object} ctx
     * @returns {Function}
     */
    function makeTranslator(ctx) {
      var locale = null
      try {
        locale = typeof ctx.get === 'function' ? ctx.get('locale') : ctx.locale
      } catch (error) {
        locale = null
      }
      if (locale !== null && locale !== undefined && typeof locale.register === 'function') {
        try {
          var dispose = locale.register(NS, { en: EN, ru: RU })
          if (typeof dispose === 'function' && typeof ctx.effect === 'function') {
            ctx.effect(function () { return dispose }, 'podgroups: dictionaries')
          }
          if (typeof locale.bind === 'function') return locale.bind(NS)
        } catch (error) {
          /* без локали интерфейс остаётся на английском */
        }
      }
      return function (key, params) {
        var text = EN[key] || key
        if (!params) return text
        return text.replace(/\{(\w+)\}/g, function (match, name) {
          return hasOwn(params, name) ? String(params[name]) : match
        })
      }
    }

    // ── Стили ────────────────────────────────────────────────────────────────

    var CSS = [
      '.pod-rowbtn-wrap{display:inline-flex;align-items:center}',
      '.pod-rowbtn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:16px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;flex:none}',
      '.pod-rowbtn:hover{color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-rowbtn[data-assigned="true"]{color:var(--dsw-alias-state-business-primary,#6b8afd)}',
      '.pod-rowbtn[data-favorite="true"]{color:var(--dsw-alias-state-warning-primary,#e2c541)}',
      '.pod-rowbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '[data-row-key^="workspace:"]{position:relative}',
      '[data-row-key^="workspace:"]::after{content:"";position:absolute;top:8px;bottom:8px;left:50%;border-left:1px dashed var(--dsw-alias-border-l3,rgba(127,127,127,.28));opacity:0;pointer-events:none;transition:opacity .12s var(--ds-ease-in-out,ease)}',
      '[data-row-key^="workspace:"]:hover::after{opacity:.75}',
      '.pod-host{position:absolute;top:0;bottom:0;box-sizing:border-box;display:flex;flex-direction:column;min-width:0;max-width:42vw;background:linear-gradient(var(--dsw-specific-sidebar-fill,transparent),var(--dsw-specific-sidebar-fill,transparent)),var(--dsw-alias-bg-layer-1,#181e1f);border-right:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.24));box-shadow:14px 0 34px rgba(0,0,0,.22);z-index:1;animation:pod-slide-in .16s var(--ds-ease-in-out,ease)}',
      '.pod-host[data-translucent="true"]{backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1)}',
      '@keyframes pod-slide-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}',
      '.pod-head{position:relative;z-index:2;display:flex;align-items:flex-start;gap:8px;padding:14px 10px 8px 14px}',
      '.pod-head-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
      '.pod-head-title{font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#e6e8ec);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pod-head-sub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9aa1ab)}',
      '.pod-ws-wrap{position:relative;display:flex;min-width:0}',
      '.pod-ws-switch{display:flex;align-items:center;gap:3px;box-sizing:border-box;min-width:0;max-width:100%;margin-left:-4px;padding:0 4px;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:14px;font-weight:600;line-height:20px;text-align:left;cursor:pointer}',
      '.pod-ws-switch:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-ws-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-ws-name{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pod-ws-caret{display:inline-flex;align-items:center;flex:none;color:var(--dsw-alias-label-tertiary,#9aa1ab);transition:transform .12s var(--ds-ease-in-out,ease)}',
      '.pod-ws-switch[aria-expanded="true"] .pod-ws-caret{transform:rotate(180deg)}',
      '.pod-ws-menu{position:absolute;top:calc(100% + 5px);left:0;right:0;z-index:7;box-sizing:border-box;display:flex;flex-direction:column;gap:1px;max-height:min(320px,50vh);overflow-y:auto;padding:5px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.26));border-radius:var(--dsw-radius-lg,10px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#1f2228));box-shadow:0 10px 28px rgba(0,0,0,.32);animation:pod-pop-in .12s var(--ds-ease-in-out,ease)}',
      '.pod-ws-menu-lab{flex:none;padding:2px 6px 3px 6px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-ws-item{display:flex;align-items:center;gap:6px;box-sizing:border-box;width:100%;height:26px;padding:0 6px;border:none;border-radius:var(--dsw-radius-sm,4px);background:transparent;color:var(--dsw-alias-label-secondary,#c4c9d1);font-family:inherit;font-size:12px;line-height:16px;text-align:left;cursor:pointer}',
      '.pod-ws-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-ws-item:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:-1px}',
      '.pod-ws-item[data-current="true"]{color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-ws-check{display:inline-flex;align-items:center;justify-content:center;width:10px;height:10px;flex:none;color:var(--dsw-alias-state-business-primary,#6b8afd)}',
      '.pod-ws-item-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pod-ws-count{flex:none;font-size:10px;line-height:14px;color:var(--dsw-alias-label-caption,#7c828c);font-variant-numeric:tabular-nums}',
      '.pod-head-actions{display:flex;align-items:center;gap:2px;flex:none}',
      '.pod-set-wrap{position:relative;display:flex;flex:none}',
      '.pod-set-pop{position:absolute;top:calc(100% + 5px);right:0;z-index:8;box-sizing:border-box;width:272px;max-width:calc(100vw - 24px);padding:12px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.26));border-radius:var(--dsw-radius-lg,10px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#1f2228));box-shadow:0 10px 28px rgba(0,0,0,.32);animation:pod-pop-in .12s var(--ds-ease-in-out,ease)}',
      '.pod-set-pop-title{margin:0 0 8px 0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-set-pop .pod-set-row{flex-wrap:wrap;gap:6px 10px}',
      '.pod-set-pop .pod-set-range{order:3;width:100%}',
      '.pod-set-pop .pod-set-val{margin-left:auto}',
      '.pod-iconbtn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:24px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-secondary,#c4c9d1);cursor:pointer;flex:none}',
      '.pod-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-iconbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-toolbar{display:flex;align-items:center;gap:8px;padding:0 12px 8px 12px}',
      '.pod-newbtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ec);font-size:12px;line-height:16px;cursor:pointer}',
      '.pod-newbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-newbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-toolbar .pod-newbtn{flex:1;justify-content:center}',
      '.pod-gsort{box-sizing:border-box;flex:none;max-width:112px;height:28px;padding:0 2px;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);font-family:inherit;font-size:10px;line-height:14px;cursor:pointer}',
      '.pod-gsort:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-gsort:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-create{display:flex;flex-direction:column;gap:8px;margin:0 12px 10px 12px;padding:10px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-base,#16181c))}',
      '.pod-field-label{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9aa1ab)}',
      '.pod-input{box-sizing:border-box;width:100%;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-sm,4px);background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-2,transparent));color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:12px;line-height:16px;outline:none}',
      '.pod-input:focus{border-color:var(--dsw-alias-brand-primary,#6b8afd)}',
      '.pod-input::placeholder{color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-swatches{display:flex;align-items:center;flex-wrap:wrap;gap:6px}',
      '.pod-swatch{box-sizing:border-box;width:18px;height:18px;padding:0;margin:0;border:1px solid transparent;border-radius:50%;cursor:pointer;background:var(--pod-swatch,#888)}',
      '.pod-swatch[data-selected="true"]{outline:2px solid var(--dsw-alias-label-primary,#e6e8ec);outline-offset:1px}',
      '.pod-swatch[data-none="true"]{display:inline-flex;align-items:center;justify-content:center;background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);border-color:var(--dsw-alias-border-l3,rgba(127,127,127,.28))}',
      '.pod-form-actions{display:flex;gap:8px}',
      '.pod-btn{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 12px;box-sizing:border-box;border:none;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-state-business-primary,#5b7cfa));color:var(--dsw-alias-label-primary-foreground,#fff);font-size:12px;line-height:16px;cursor:pointer}',
      '.pod-btn[disabled]{opacity:.5;cursor:default}',
      '.pod-btn.ghost{background:transparent;color:var(--dsw-alias-label-secondary,#c4c9d1);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24))}',
      '.pod-btn.ghost:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-list{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:2px 12px 18px 12px}',
      '.pod-list::-webkit-scrollbar{width:8px}',
      '.pod-list::-webkit-scrollbar-thumb{background:var(--dsw-alias-scrollbar-hover-l2,rgba(127,127,127,.32));border-radius:8px}',
      '.pod-empty{margin:6px 0 0 0;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary,#9aa1ab)}',
      '.pod-empty-hint{margin:4px 0 0 0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-foot{padding:8px 14px 12px 14px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-caption,#7c828c);border-top:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.18))}',
      '.pod-group{position:relative;box-sizing:border-box;display:flex;flex-direction:column;gap:2px;padding:5px 6px 6px 8px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.2));border-left:3px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-base,#16181c))}',
      '.pod-group[data-colored="true"]{border-left-color:var(--pod-color,#888)}',
      '.pod-group[data-dragging="true"]{opacity:.55}',
      '.pod-group[data-drop="before"]::before,.pod-group[data-drop="after"]::after{content:"";position:absolute;left:4px;right:4px;height:2px;border-radius:2px;background:var(--dsw-alias-state-business-primary,#5b7cfa);pointer-events:none}',
      '.pod-group[data-drop="before"]::before{top:-5px}',
      '.pod-group[data-drop="after"]::after{bottom:-5px}',
      '.pod-list[data-session-drag="true"] .pod-group{outline:1px dashed var(--dsw-alias-state-business-primary,#5b7cfa);outline-offset:1px}',
      '.pod-list .pod-group[data-drop-session="true"]{outline:2px solid var(--dsw-alias-state-business-primary,#5b7cfa);outline-offset:1px}',
      // Блок чатов внутри карточки — не только список сессий, но и граница
      // между «верхними» и «нижними» подгруппами: линия броска рисуется на
      // нём самом (верх или низ), а не на соседней карточке.
      '.pod-chats{position:relative;display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.pod-chats[data-sub-drop="above"]::before,.pod-chats[data-sub-drop="below"]::after{content:"";position:absolute;left:2px;right:2px;height:2px;border-radius:2px;background:var(--dsw-alias-state-business-primary,#5b7cfa);pointer-events:none}',
      '.pod-chats[data-sub-drop="above"]::before{top:-3px}',
      '.pod-chats[data-sub-drop="below"]::after{bottom:-3px}',
      '.pod-subgroups{display:flex;flex-direction:column;gap:5px;margin:2px 0 0 14px}',
      '.pod-subgroup{padding:4px 5px 4px 7px;background:transparent}',
      '.pod-subgroup .pod-sessions,.pod-subgroup .pod-palette{padding-left:0}',
      '.pod-subgroup .pod-session-empty{padding-left:0}',
      '.pod-subgroup[data-dragging="true"]{opacity:.55}',
      '.pod-subgroup[data-sub-drop="before"]::before,.pod-subgroup[data-sub-drop="after"]::after{content:"";position:absolute;left:2px;right:2px;height:2px;border-radius:2px;background:var(--dsw-alias-state-business-primary,#5b7cfa);pointer-events:none}',
      '.pod-subgroup[data-sub-drop="before"]::before{top:-4px}',
      '.pod-subgroup[data-sub-drop="after"]::after{bottom:-4px}',
      '.pod-subadd{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;height:18px;margin:3px 0 0 14px;padding:0 3px;box-sizing:border-box;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);font-family:inherit;font-size:11px;line-height:15px;cursor:pointer}',
      '.pod-subadd:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-subadd:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-subcreate{gap:6px;margin:4px 0 2px 14px}',
      '.pod-group-head{display:flex;align-items:center;gap:5px;min-height:24px}',
      '.pod-grip{display:inline-flex;align-items:center;justify-content:center;width:10px;height:20px;flex:none;cursor:grab;touch-action:none;color:var(--dsw-alias-label-caption,#7c828c);opacity:.6;background-repeat:repeat-y;background-position:center;background-size:10px 4px;background-image:radial-gradient(circle,currentColor 1px,transparent 1.2px)}',
      '.pod-grip:hover,.pod-grip[data-active="true"]{opacity:1}',
      '.pod-grip:active{cursor:grabbing}',
      '.pod-grip-sub{position:relative;width:8px;height:16px;background-size:8px 4px}',
      '.pod-grip-sub::before{content:"";position:absolute;top:0;bottom:0;left:-9px;right:-9px}',
      '.pod-group-head .pod-dot{position:relative;z-index:1}',
      '.pod-grip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px;border-radius:2px}',
      '.pod-dot{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;padding:0;margin:0 0 0 -1px;flex:none;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;cursor:pointer}',
      '.pod-dot:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-dot:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-dot-face{box-sizing:border-box;width:10px;height:10px;border-radius:50%;border:1px solid var(--dsw-alias-border-l4,rgba(127,127,127,.4));background:var(--pod-color,transparent)}',
      '.pod-dot[data-empty="true"] .pod-dot-face{background:transparent;border-style:dashed;border-color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-mark{box-sizing:border-box;width:9px;height:9px;flex:none;border-radius:50%;border:1px solid var(--dsw-alias-border-l4,rgba(127,127,127,.4));background:var(--pod-color,transparent)}',
      '.pod-mark[data-empty="true"]{background:transparent;border-style:dashed;border-color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-name{display:flex;align-items:center;gap:3px;flex:1;min-width:0;font-size:13px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary,#e6e8ec);cursor:pointer}',
      '.pod-name-text{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pod-caret{display:inline-flex;align-items:center;flex:none;color:var(--dsw-alias-label-caption,#7c828c);transition:transform .12s var(--ds-ease-in-out,ease)}',
      '.pod-name:hover .pod-caret{color:var(--dsw-alias-label-secondary,#c4c9d1)}',
      '.pod-name[aria-expanded="false"] .pod-caret{transform:rotate(-90deg)}',
      '.pod-name:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px;border-radius:var(--dsw-radius-xs,4px)}',
      '.pod-count{flex:none;font-size:10px;line-height:14px;color:var(--dsw-alias-label-caption,#7c828c);font-variant-numeric:tabular-nums}',
      '.pod-acts{display:none;align-items:center;gap:2px;flex:none}',
      '.pod-group:hover .pod-acts,.pod-group[data-menu="true"] .pod-acts{display:inline-flex}',
      '.pod-mini{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;font-size:11px;line-height:1}',
      '.pod-mini:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-mini.danger:hover{color:var(--dsw-alias-state-error-primary,#e06666)}',
      '.pod-mini[data-armed="true"]{width:auto;padding:0 5px;color:var(--dsw-alias-state-error-primary,#e06666);font-size:10px}',
      '.pod-rename{box-sizing:border-box;flex:1;min-width:0;height:22px;padding:0 6px;border:1px solid var(--dsw-alias-brand-primary,#6b8afd);border-radius:var(--dsw-radius-xs,4px);background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-2,transparent));color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:13px;line-height:18px;outline:none}',
      '.pod-palette{display:flex;align-items:center;flex-wrap:wrap;gap:5px;padding:6px 0 2px 15px}',
      '.pod-palette-lab{flex:none;font-size:10px;line-height:14px;color:var(--dsw-alias-label-caption,#7c828c);white-space:nowrap}',
      '.pod-sessions{list-style:none;margin:0;padding:0 0 0 15px;display:flex;flex-direction:column;gap:1px}',
      '.pod-session{display:flex;flex-direction:column;min-width:0;border-radius:var(--dsw-radius-sm,4px)}',
      '.pod-session-line{display:flex;align-items:center;gap:4px;min-width:0}',
      '.pod-session:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-session-open{display:flex;align-items:center;gap:6px;flex:1;min-width:0;height:24px;padding:0 4px;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#c4c9d1);font-family:inherit;font-size:12px;line-height:16px;text-align:left;cursor:pointer;border-radius:var(--dsw-radius-sm,4px)}',
      '.pod-session-title{min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pod-session-remove{display:none;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;flex:none;margin-right:2px}',
      '.pod-session:hover .pod-session-remove{display:inline-flex}',
      '.pod-session-remove:hover{color:var(--dsw-alias-state-error-primary,#e06666);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-session-pin{display:none;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;flex:none}',
      '.pod-session:hover .pod-session-pin,.pod-session-pin[data-pinned="true"]{display:inline-flex}',
      '.pod-session-pin[data-pinned="true"]{color:var(--dsw-alias-state-business-primary,#6b8afd)}',
      '.pod-session-pin:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-session-note{display:none;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;flex:none}',
      '.pod-session:hover .pod-session-note,.pod-session-note[data-has-note="true"]{display:inline-flex}',
      '.pod-session-note[data-has-note="true"]{color:var(--dsw-alias-label-secondary,#c4c9d1)}',
      '.pod-session-note:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-grip[data-locked="true"]{cursor:default;opacity:.35}',
      '.pod-grip[data-locked="true"]:hover{opacity:.35}',
      '.pod-state{display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;flex:none}',
      '.pod-state-dot{display:inline-block;flex:none;box-sizing:border-box;border-radius:50%;background:currentColor}',
      '.pod-state-dot[data-state="done"]{color:var(--dsw-alias-state-success-primary,#57b26a)}',
      '.pod-state-dot[data-state="warning"]{color:var(--dsw-alias-state-warn-primary,#e2c541)}',
      '.pod-state-dot[data-state="idle"]{color:var(--dsw-alias-state-idle-primary,#7c828c)}',
      '.pod-state-spin{display:block;flex:none;color:var(--dsw-alias-label-tertiary,#9aa1ab)}',
      '.pod-state-spin-motion{transform-origin:center;animation:pod-state-spin 1.5s linear infinite}',
      '.pod-state-spin-track,.pod-state-spin-arc{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}',
      '.pod-state-spin-track{opacity:.25}',
      '.pod-state-spin-arc{stroke-dasharray:12 150;animation:pod-state-dash 1.5s ease-in-out infinite}',
      '@keyframes pod-state-spin{to{transform:rotate(360deg)}}',
      '@keyframes pod-state-dash{0%{stroke-dasharray:12 150;stroke-dashoffset:0}50%{stroke-dasharray:24 150;stroke-dashoffset:-6}to{stroke-dasharray:12 150;stroke-dashoffset:0}}',
      '@media (prefers-reduced-motion: reduce){.pod-state-spin-motion,.pod-state-spin-arc{animation:none}.pod-state-spin-arc{stroke-dasharray:18 150;stroke-dashoffset:-3}}',
      '.pod-session-time{flex:none;font-size:10px;line-height:14px;color:var(--dsw-alias-label-caption,#7c828c);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.pod-session-arch{display:none;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;flex:none}',
      '.pod-session:hover .pod-session-arch{display:inline-flex}',
      '.pod-session-arch:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-session-more{display:none;align-items:center;justify-content:center;box-sizing:border-box;width:18px;height:18px;padding:0;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);cursor:pointer;flex:none}',
      '.pod-session:hover .pod-session-more{display:inline-flex}',
      '.pod-session-more:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-session-more[aria-expanded="true"]{display:inline-flex;color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-session-arch:focus-visible,.pod-session-more:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-session[data-archived="true"] .pod-session-open{color:var(--dsw-alias-label-tertiary,#9aa1ab)}',
      '.pod-session[data-archived="true"] .pod-session-time{opacity:.6}',
      '.pod-ask{display:flex;flex-direction:column;gap:6px;margin:0 12px 8px 12px;padding:8px 9px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.26));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08))}',
      '.pod-ask-title{font-size:12px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-ask-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#c4c9d1)}',
      '.pod-ask-actions{display:flex;align-items:center;gap:6px;justify-content:flex-end}',
      '.pod-ask-btn{height:24px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-sm,4px);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:11px;line-height:15px;cursor:pointer}',
      '.pod-ask-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-ask-btn.danger{color:var(--dsw-alias-state-error-primary,#e06666)}',
      '.pod-ask-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-notice{margin:0 12px 8px 12px;padding:6px 8px;border-radius:var(--dsw-radius-sm,4px);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));color:var(--dsw-alias-label-secondary,#c4c9d1);font-size:11px;line-height:15px}',
      '.pod-note{display:block;box-sizing:border-box;width:100%;margin:0;padding:0 4px 2px 4px;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);font-family:inherit;font-size:11px;line-height:15px;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;cursor:pointer}',
      '.pod-note:hover{color:var(--dsw-alias-label-secondary,#c4c9d1)}',
      '.pod-note:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:-1px}',
      '.pod-note-edit{box-sizing:border-box;width:100%;height:21px;margin:0 0 2px 0;padding:0 3px;border:1px solid var(--dsw-alias-brand-primary,#6b8afd);border-radius:var(--dsw-radius-xs,4px);background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-2,transparent));color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:11px;line-height:15px;outline:none}',
      '.pod-sort{box-sizing:border-box;flex:none;max-width:98px;height:20px;padding:0 2px;margin:0;border:none;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9aa1ab);font-family:inherit;font-size:10px;line-height:14px;cursor:pointer}',
      '.pod-sort:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#e6e8ec)}',
      '.pod-sort:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
      '.pod-fav-mark{display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;flex:none;color:var(--dsw-alias-state-warning-primary,#e2c541)}',
      '.pod-group[data-fav="true"]{border-left-color:var(--dsw-alias-state-warning-primary,#e2c541)}',
      '.pod-session-empty{padding:2px 4px 3px 6px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-caption,#7c828c)}',
      '.pod-pick{position:fixed;z-index:2147483000;box-sizing:border-box;display:flex;flex-direction:column;gap:4px;padding:6px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.26));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#1f2228));box-shadow:0 10px 28px rgba(0,0,0,.32);animation:pod-pop-in .12s var(--ds-ease-in-out,ease);overflow:hidden}',
      '@keyframes pod-pop-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}',
      '.pod-pick-title{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9aa1ab);padding:0 4px}',
      '.pod-pick-list{display:flex;flex-direction:column;gap:1px;flex:1 1 auto;min-height:0;max-height:236px;overflow-y:auto}',
      '.pod-pick-item{display:flex;align-items:center;gap:7px;min-width:0;height:27px;padding:0 7px;border:none;border-radius:var(--dsw-radius-sm,4px);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:12px;line-height:16px;text-align:left;cursor:pointer}',
      '.pod-pick-item:hover,.pod-pick-item[data-active="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-pick-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pod-pick-item[data-depth="1"]{padding-left:18px}',
      '.pod-pick-item[data-depth="1"] .pod-pick-name{color:var(--dsw-alias-label-secondary,#c4c9d1)}',
      '.pod-pick-count{flex:none;font-size:10px;color:var(--dsw-alias-label-caption,#7c828c);font-variant-numeric:tabular-nums}',
      '.pod-pick-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9aa1ab);padding:2px 4px 4px 4px}',
      '.pod-set{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;color:var(--dsw-alias-label-primary,#e6e8ec);font-size:13px;line-height:18px}',
      '.pod-set-sum{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;color:var(--dsw-alias-label-secondary,#c4c9d1);font-size:12px;line-height:17px}',
      '.pod-set-sum b{color:var(--dsw-alias-label-primary,#e6e8ec);font-weight:600}',
      '.pod-set-row{display:flex;align-items:center;gap:10px}',
      '.pod-set-lab{flex:1;min-width:0;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,#c4c9d1)}',
      '.pod-set-range{box-sizing:border-box;flex:none;width:150px;margin:0;accent-color:var(--dsw-alias-brand-primary,#6b8afd);cursor:pointer}',
      '.pod-set-range:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:2px}',
      '.pod-set-val{flex:none;min-width:40px;text-align:right;font-size:12px;line-height:17px;color:var(--dsw-alias-label-primary,#e6e8ec);font-variant-numeric:tabular-nums}',
      '.pod-set-hint{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9aa1ab)}',
      '.pod-set-btn{align-self:flex-start;box-sizing:border-box;height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ec);font-family:inherit;font-size:12px;line-height:16px;cursor:pointer}',
      '.pod-set-btn:hover:enabled{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
      '.pod-set-btn:disabled{opacity:.5;cursor:default}',
      '.pod-set-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6b8afd);outline-offset:1px}',
    ].join('\n')

    /**
     * Поставить таблицу стилей плагина — один раз на страницу.
     * @returns {Element|null}
     */
    function installStyles() {
      if (typeof document === 'undefined') return null
      var existing = document.querySelector('style[data-plugin-css="' + STYLE_TAG_ID + '"]')
      if (existing !== null) return existing
      var tag = document.createElement('style')
      tag.dataset.plugin = '@khanecho/dsh-plugin-podgroups'
      tag.dataset.pluginCss = STYLE_TAG_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
      return tag
    }

    // ── Глифы ────────────────────────────────────────────────────────────────

    /**
     * Глиф группы: папка со знаком «плюс» — «отправить в группу».
     * @param {object} props - size
     * @returns {object}
     */
    function GroupGlyph(props) {
      var size = props && props.size ? props.size : 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', {
          d: 'M1.8 4.2c0-.6.5-1.1 1.1-1.1h3l1.3 1.4h5.9c.6 0 1.1.5 1.1 1.1v6.6c0 .6-.5 1.1-1.1 1.1H2.9c-.6 0-1.1-.5-1.1-1.1V4.2Z',
          stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round',
        }),
        h('path', { d: 'M8 6.6v4M6 8.6h4', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
    }

    /**
     * Крестик.
     * @param {object} props - size
     * @returns {object}
     */
    function CloseGlyph(props) {
      var size = props && props.size ? props.size : 12
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }))
    }

    /**
     * Шестерёнка (настройки панели): зубчатый контур с отверстием. Рисуется
     * своим путём, а не иконкой `ui-primitives`: ядро переименовывает размерные
     * варианты, и `undefined` в позиции элемента роняет всю запись слота.
     * @param {object} props - size
     * @returns {object}
     */
    function GearGlyph(props) {
      var size = props && props.size ? props.size : 12
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', {
          d: 'M6.9 1.8h2.2l.3 1.5c.5.2 1 .4 1.4.8l1.5-.5 1.1 1.9-1.2 1c.1.5.1 1.1 0 1.6l1.2 1-1.1 1.9-1.5-.5c-.4.3-.9.6-1.4.8l-.3 1.5H6.9l-.3-1.5c-.5-.2-1-.4-1.4-.8l-1.5.5-1.1-1.9 1.2-1c-.1-.5-.1-1.1 0-1.6l-1.2-1 1.1-1.9 1.5.5c.4-.3.9-.6 1.4-.8l.3-1.5Z',
          stroke: 'currentColor', strokeWidth: '1.1', strokeLinejoin: 'round',
        }),
        h('circle', { cx: '8', cy: '8', r: '2.1', stroke: 'currentColor', strokeWidth: '1.1' }))
    }

    /**
     * Карандаш (переименование).
     * @param {object} props - size
     * @returns {object}
     */
    function PencilGlyph(props) {
      var size = props && props.size ? props.size : 12
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', {
        d: 'M10.6 2.9l2.5 2.5-7.3 7.3-3.1.6.6-3.1 7.3-7.3Z',
        stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round',
      }))
    }

    /**
     * Корзина (удаление).
     * @param {object} props - size
     * @returns {object}
     */
    function TrashGlyph(props) {
      var size = props && props.size ? props.size : 12
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', { d: 'M3 4.5h10M6.4 4.5V3.2c0-.4.3-.7.7-.7h1.8c.4 0 .7.3.7.7v1.3', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }),
        h('path', { d: 'M4.2 4.5l.7 8c0 .5.4.9.9.9h4.4c.5 0 .9-.4.9-.9l.7-8', stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round' }))
    }

    /**
     * Плюс.
     * @param {object} props - size
     * @returns {object}
     */
    function PlusGlyph(props) {
      var size = props && props.size ? props.size : 12
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', { d: 'M8 3.2v9.6M3.2 8h9.6', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }))
    }

    /**
     * Звезда избранного: контуром или залитой (`filled`).
     * @param {object} props - size, filled
     * @returns {object}
     */
    function StarGlyph(props) {
      var size = props && props.size ? props.size : 14
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false',
        fill: props && props.filled ? 'currentColor' : 'none',
      }, h('path', {
        d: 'M8 2.1l1.9 3.9 4.2.6-3 3 .7 4.2L8 11.8l-3.8 2-.7-4.2-3-3 4.2-.6L8 2.1Z',
        stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round',
      }))
    }

    /**
     * Канцелярская кнопка (закрепление). Залитая — сессия закреплена.
     * @param {object} props - size, filled
     * @returns {object}
     */
    function PinGlyph(props) {
      var size = props && props.size ? props.size : 12
      var filled = props && props.filled
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', {
          d: 'M5.9 2.4h4.2l-.6 3.3 2 2H4.5l2-2-.6-3.3Z',
          fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round',
        }),
        h('path', { d: 'M8 7.7v5.9', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
    }

    /**
     * Листок с двумя строками — заметка к сессии.
     * @param {object} props - size
     * @returns {object}
     */
    function NoteGlyph(props) {
      var size = props && props.size ? props.size : 12
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', {
          d: 'M3.4 2.6h9.2c.4 0 .7.3.7.7v9.4c0 .4-.3.7-.7.7H3.4c-.4 0-.7-.3-.7-.7V3.3c0-.4.3-.7.7-.7Z',
          stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round',
        }),
        h('path', { d: 'M5.6 6.3h4.8M5.6 9.4h3.2', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
    }

    /**
     * Архивный ящик с крышкой — кнопка «архивировать» строки сессии.
     * `open` рисует тот же ящик со стрелкой вверх: разархивировать.
     * @param {object} props - size, open
     * @returns {object}
     */
    function ArchiveGlyph(props) {
      var size = props && props.size ? props.size : 12
      var open = props && props.open
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
        h('path', {
          d: 'M2.4 5.5h11.2v8.1c0 .4-.3.7-.7.7H3.1c-.4 0-.7-.3-.7-.7V5.5Z',
          stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round',
        }),
        h('path', { d: 'M2.1 2.2h11.8v3.3H2.1z', stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round' }),
        open
          ? h('path', { d: 'M8 13.1V8.6m0 0L5.9 10.7M8 8.6l2.1 2.1', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round', strokeLinejoin: 'round' })
          : h('path', { d: 'M5.9 9.1h4.2', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
    }

    /**
     * Шеврон вниз — у названия воркспейса «есть лист», у имени карточки
     * «есть тело». Поворот делает CSS по `aria-expanded` (лист — 180°,
     * свёрнутая карточка — −90°), поэтому сам глиф всегда смотрит вниз.
     * @param {object} props - size
     * @returns {object}
     */
    function ChevronGlyph(props) {
      var size = props && props.size ? props.size : 10
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', { d: 'M4 6.4 8 10.4 12 6.4', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    /**
     * Галочка — «этот воркспейс открыт» в листе переключения.
     * @param {object} props - size
     * @returns {object}
     */
    function CheckGlyph(props) {
      var size = props && props.size ? props.size : 10
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', { d: 'M3.2 8.4 6.4 11.6 12.8 4.4', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    /**
     * Живой UI-сервис воркспейсов ядра (`uiWorkspace`): навигация, архив,
     * закрепление. Может отсутствовать (старый процесс, узкая композиция),
     * поэтому каждый вызов проверяет метод, а панель просто ничего не делает.
     * @returns {object|null}
     */
    function workspaceUi() {
      var ctx = services.ctx
      if (ctx === undefined || ctx === null || typeof ctx.get !== 'function') return null
      try {
        var nav = ctx.get('uiWorkspace')
        return nav === null || nav === undefined ? null : nav
      } catch (error) {
        return null
      }
    }

    /**
     * Причина отказа «у сессии идёт работа» или `null`.
     *
     * Ядро отвечает `WorkspaceArchiveError` с `rpcError.code ===
     * 'workspace/session-active'` и списком работы в `details.activity` — это
     * не ошибка, а вопрос. Всё остальное (сеть, права) — ошибка, о ней
     * сообщает уведомление.
     * @param {any} reason
     * @returns {Array<object>|null} работа, которую остановит архивация
     */
    function archiveActivityOf(reason) {
      if (!(reason instanceof Error) || reason.name !== 'WorkspaceArchiveError') return null
      var rpc = reason.rpcError
      if (rpc === null || rpc === undefined || rpc.code !== 'workspace/session-active') return null
      var details = rpc.details
      var activity = details !== null && details !== undefined && Array.isArray(details.activity) ? details.activity : []
      return activity
    }

    /**
     * Архивные сессии воркспейса как множество: строка группы должна знать,
     * архивирована ли она (иначе кнопка «архивировать» на архивной строке
     * врала бы, а клик по ней открывал закрытую сессию).
     * @param {object|null|undefined} snapshot - `workspaces.list.getSnapshot()`
     * @returns {Set<string>}
     */
    function archivedSetOf(snapshot) {
      var ids = snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.archivedSessionIds) ? snapshot.archivedSessionIds : []
      return new Set(ids)
    }

    /**
     * Хук: «сейчас» с шагом в минуту. Счётчик «сколько прошло» — функция от
     * времени, но панель перерисовывается только на событиях; без тика
     * подпись «3min» оставалась бы «3min» и через час.
     * @returns {number}
     */
    function useNowTick() {
      var pair = react.useState(function () { return Date.now() })
      var setNow = pair[1]
      react.useEffect(function () {
        var timer = setInterval(function () { setNow(Date.now()) }, NOW_TICK_MS)
        return function () { clearInterval(timer) }
      }, [])
      return pair[0]
    }

    /** Пустая карта статусов — общий объект для панели без хука статусов. */
    var NO_STATUSES = new Map()

    /** Тождественный селектор: хук статусов отдаёт карту целиком. */
    function statusesSelector(snapshot) {
      return snapshot
    }

    /** Хук-заглушка: композиция без `useSessionStatus` рисует строки без точек. */
    function useNoStatuses() {
      return NO_STATUSES
    }

    /**
     * Точка статуса сессии — та же геометрия и те же токены, что у `StateDot`
     * ядра: спиннер у идущей работы (`ongoing`), круг у `done`/`warning`/
     * `idle`. Своя, а не импортированная: иконки и компоненты ui-primitives не
     * импортируются (см. шапку — переименование размерных вариантов в ядре
     * молча роняет запись слота).
     * @param {object} props - state, size
     * @returns {object}
     */
    function StatusDot(props) {
      var state = props && props.state ? props.state : 'idle'
      if (state === 'ongoing') {
        return h('svg', {
          className: 'pod-state-spin',
          width: 12,
          height: 12,
          viewBox: '0 0 24 24',
          'aria-hidden': 'true',
          focusable: 'false',
        }, h('g', { className: 'pod-state-spin-motion' },
          h('circle', { className: 'pod-state-spin-track', cx: '12', cy: '12', r: '9.5' }),
          h('circle', { className: 'pod-state-spin-arc', cx: '12', cy: '12', r: '9.5' })))
      }
      var size = props && props.size ? props.size : 8
      return h('span', {
        className: 'pod-state-dot',
        'data-state': state,
        style: { width: size + 'px', height: size + 'px' },
        'aria-hidden': 'true',
      })
    }

    // ── Состояние плагина: кэш в браузере ───────────────────────────────────

    /**
     * Прочитать кэш состояния из localStorage. Любая ошибка — пустое
     * состояние: приватный режим и мусор в ключе не должны ломать сайдбар.
     * Это только кэш: первый ответ хоста может заменить снимок документом
     * хоста (см. `syncPlan`), и это нормально.
     * @returns {object}
     */
    function loadState() {
      if (typeof localStorage === 'undefined') return emptyState()
      try {
        var raw = localStorage.getItem(STORAGE_KEY)
        if (raw === null || raw === '') return emptyState()
        return normalizeState(JSON.parse(raw))
      } catch (error) {
        return emptyState()
      }
    }

    /**
     * Записать кэш и отметить время снимка.
     * @param {object} state
     */
    function saveState(state) {
      saveCached(state, Date.now())
    }

    /**
     * Записать кэш с явной отметкой времени. Отметка нужна, чтобы при старте
     * понять, чей снимок новее: правка, не успевшая уехать на хост (закрыли
     * вкладку в окне дебаунса), не должна проиграть старому документу.
     * @param {object} state
     * @param {number} savedAt - epoch ms
     */
    function saveCached(state, savedAt) {
      if (typeof localStorage === 'undefined') return
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
        localStorage.setItem(STORAGE_STAMP_KEY, String(savedAt))
      } catch (error) {
        /* квота или приватный режим — молча */
      }
    }

    /**
     * Обновить только отметку снимка. Нужно после успешной отправки: снимок
     * и документ хоста теперь одно и то же, и следующий старт не должен
     * решать, что браузер новее.
     * @param {number} savedAt - epoch ms
     */
    function stampLocal(savedAt) {
      if (typeof localStorage === 'undefined') return
      try {
        localStorage.setItem(STORAGE_STAMP_KEY, String(savedAt))
      } catch (error) {
        /* молча */
      }
    }

    /**
     * Время локального снимка (0 — снимка нет или он из мира до хоста).
     * @returns {number}
     */
    function localSavedAt() {
      if (typeof localStorage === 'undefined') return 0
      try {
        var stamp = Number(localStorage.getItem(STORAGE_STAMP_KEY))
        return Number.isFinite(stamp) && stamp > 0 ? stamp : 0
      } catch (error) {
        return 0
      }
    }

    /** Группы и членство: источник правды — хост, здесь кэш. */
    var groupsStore = createStore(loadState())

    // ── Канал к хост-половине ───────────────────────────────────────────────

    /**
     * Состояние канала. Правки идут в localStorage всегда, а на хост — с
     * задержкой и повторами: сеть (или упавший маршрут) не должна блокировать
     * ни один клик и не должна терять правку — она уже в кэше.
     */
    var sync = {
      enabled: false,
      /** false — маршрута нет (старый хост): живём как раньше, в браузере. */
      supported: true,
      /** Ревизия документа, на которой стоит наш снимок (CAS). */
      rev: 0,
      /** Правки до первого ответа хоста: он не может их перетереть. */
      pending: 0,
      timer: null,
      inflight: false,
      dirty: false,
      retries: 0,
    }

    /** Статус канала для строки настроек: `host` — документ общий. */
    var syncStore = createStore({ mode: 'local' })

    /**
     * Есть ли в снимке что терять. Пустой снимок не создаёт файл на хосте:
     * первый осмысленный клик сделает это сам.
     * @param {object|null|undefined} state
     * @returns {boolean}
     */
    function hasData(state) {
      if (state === null || state === undefined || typeof state !== 'object') return false
      var workspaces = state.workspaces
      if (workspaces !== null && typeof workspaces === 'object') {
        var ids = Object.keys(workspaces)
        for (var i = 0; i < ids.length; i += 1) {
          var entry = workspaces[ids[i]]
          if (entry === null || typeof entry !== 'object') continue
          if (Array.isArray(entry.groups) && entry.groups.length > 0) return true
          if (entry.assignments !== null && typeof entry.assignments === 'object' && Object.keys(entry.assignments).length > 0) return true
          if (Array.isArray(entry.favorites) && entry.favorites.length > 0) return true
          if (entry.pinned !== null && typeof entry.pinned === 'object' && Object.keys(entry.pinned).length > 0) return true
          if (entry.notes !== null && typeof entry.notes === 'object' && Object.keys(entry.notes).length > 0) return true
        }
      }
      return state.seen !== null && typeof state.seen === 'object' && Object.keys(state.seen).length > 0
    }

    /**
     * Что делать со снимком при первом ответе хоста. Чистая функция: решение
     * проверяется тестом, не поднимая ни браузера, ни хоста.
     *
     *  - `push` — на хосте документа нет, а в браузере есть что переносить:
     *    это МИГРАЦИЯ состояния, которое до сих пор жило только в браузере;
     *  - `adopt` — документ хоста новее (или браузер пуст): новый origin и
     *    другой браузер видят то же, что и все остальные;
     *  - `merge` — снимок браузера новее или правки были до ответа хоста
     *    (вкладку закрыли, сеть подвисла): объединяем, ничего не выбрасывая;
     *  - `idle` — ни там, ни там нет данных.
     *
     * Снимок без отметки (`localSavedAt === 0`) при живом хосте — это состояние
     * «до хоста»: его тоже сводим объединением, иначе первый же браузер с
     * миграцией стёр бы группы второго.
     * @param {{exists: boolean, hostSavedAt: number, localSavedAt: number, localHasData: boolean, localEdited: boolean}} input
     * @returns {'idle'|'push'|'adopt'|'merge'}
     */
    function syncPlan(input) {
      if (input === null || input === undefined) return 'idle'
      if (input.exists !== true) return input.localHasData === true ? 'push' : 'idle'
      if (input.localEdited === true) return 'merge'
      if (input.localHasData !== true) return 'adopt'
      if (!(Number(input.localSavedAt) > 0)) return 'merge'
      if (Number(input.hostSavedAt) > Number(input.localSavedAt)) return 'adopt'
      if (Number(input.localSavedAt) > Number(input.hostSavedAt)) return 'merge'
      return 'adopt'
    }

    /**
     * Карта по ключу: локальное значение сильнее, чужие ключи добавляются.
     * @returns {object}
     */
    function mergeMaps(local, remote) {
      var out = {}
      var source = local !== null && typeof local === 'object' ? local : {}
      var other = remote !== null && typeof remote === 'object' ? remote : {}
      Object.keys(source).forEach(function (key) { out[key] = source[key] })
      Object.keys(other).forEach(function (key) {
        if (!hasOwn(out, key)) out[key] = other[key]
      })
      return out
    }

    /**
     * Ключи двух карт: сначала свои, потом чужие.
     * @returns {Array<string>}
     */
    function unionKeys(local, remote) {
      var out = []
      var seen = new Set()
      ;[local, remote].forEach(function (map) {
        Object.keys(map !== null && typeof map === 'object' ? map : {}).forEach(function (key) {
          if (seen.has(key)) return
          seen.add(key)
          out.push(key)
        })
      })
      return out
    }

    /**
     * Карты закреплений: по ключу объединяются списки, локальный порядок
     * остаётся первым.
     * @returns {object}
     */
    function mergePinned(local, remote) {
      var out = {}
      var source = local !== null && typeof local === 'object' ? local : {}
      var other = remote !== null && typeof remote === 'object' ? remote : {}
      unionKeys(source, other).forEach(function (key) {
        out[key] = uniqueIds(
          (Array.isArray(source[key]) ? source[key] : []).concat(Array.isArray(other[key]) ? other[key] : []),
        )
      })
      return out
    }

    /**
     * Узлы (группы и подгруппы) объединением по id: порядок локальный, поля
     * локальные (правка человека), недостающие чужие узлы добавляются в конец,
     * дети сводятся тем же правилом. Имя и цвет — свойства узла, поэтому
     * «локальный сильнее» без вариантов.
     * @param {Array|undefined} localNodes
     * @param {Array|undefined} remoteNodes
     * @returns {Array<object>}
     */
    function mergeNodes(localNodes, remoteNodes) {
      var local = Array.isArray(localNodes) ? localNodes : []
      var remote = Array.isArray(remoteNodes) ? remoteNodes : []
      var remoteById = new Map()
      var localById = new Set()
      var i
      for (i = 0; i < remote.length; i += 1) remoteById.set(remote[i].id, remote[i])
      for (i = 0; i < local.length; i += 1) localById.add(local[i].id)
      var out = []
      for (i = 0; i < local.length; i += 1) {
        var node = local[i]
        var twin = remoteById.get(node.id)
        if (twin === undefined) {
          out.push(node)
          continue
        }
        var merged = {
          id: node.id,
          name: node.name,
          color: isColor(node.color) ? node.color : twin.color,
          children: mergeNodes(childrenOf(node), childrenOf(twin)),
        }
        // Граница чатов — локальная: это место, которое человек сам
        // перетащил. Чужие подгруппы добавляются в конец, то есть уже под
        // чатами, и локальную границу не сдвигают. У подгруппы своей границы
        // нет — поле добавляется только тому узлу, у которого оно было.
        if (hasOwn(node, 'chatsAt')) merged.chatsAt = chatsAtOf(node)
        out.push(merged)
      }
      for (i = 0; i < remote.length; i += 1) {
        if (!localById.has(remote[i].id)) out.push(remote[i])
      }
      return out
    }

    /**
     * Запись воркспейса объединением: назначения, заметки и порядки — по
     * ключу (локальное сильнее), избранное — объединение списков.
     * @returns {object}
     */
    function mergeEntry(local, remote) {
      var assignments = mergeMaps(local.assignments, remote.assignments)
      var favorites = uniqueIds(
        (Array.isArray(local.favorites) ? local.favorites : []).concat(Array.isArray(remote.favorites) ? remote.favorites : []),
      ).filter(function (sessionId) { return !hasOwn(assignments, sessionId) })
      return entryOf(
        mergeNodes(local.groups, remote.groups),
        assignments,
        favorites,
        mergePinned(local.pinned, remote.pinned),
        mergeMaps(local.notes, remote.notes),
      )
    }

    /**
     * Свести два снимка объединением. Нужно в двух случаях: (1) правки этого
     * браузера старше хостового документа (вкладку закрыли до отправки);
     * (2) хост ответил 409 — пока мы не видели, кто-то записал свою версию.
     *
     * Правило одно: НИЧЕГО НЕ ТЕРЯТЬ. Цена — удаление, сделанное в другой
     * вкладке/браузере, может вернуться при объединении; это лучше, чем молча
     * потерять созданную группу. Сводится только то, что переживает
     * нормализацию: ссылки на удалённые группы отбрасываются, а
     * назначение сильнее избранного.
     * @param {object|null|undefined} mine
     * @param {object|null|undefined} theirs
     * @returns {object}
     */
    function mergeStates(mine, theirs) {
      var local = normalizeState(mine)
      var remote = normalizeState(theirs)
      var out = emptyState()
      out.settings = normalizeSettings(local.settings)
      out.seen = mergeMaps(local.seen, remote.seen)
      out.sorts = mergeMaps(local.sorts, remote.sorts)
      out.groupSorts = mergeMaps(local.groupSorts, remote.groupSorts)
      out.collapsed = mergeMaps(local.collapsed, remote.collapsed)
      unionKeys(local.workspaces, remote.workspaces).forEach(function (workspaceId) {
        var left = local.workspaces[workspaceId]
        var right = remote.workspaces[workspaceId]
        if (left === undefined) {
          out.workspaces[workspaceId] = right
          return
        }
        if (right === undefined) {
          out.workspaces[workspaceId] = left
          return
        }
        out.workspaces[workspaceId] = mergeEntry(left, right)
      })
      return normalizeState(out)
    }

    /**
     * Запрос к маршрутам хост-половины. Ошибка приходит объектом с `status`,
     * `code` и — для 409 — `rev`/`state`: без них конфликт не свести.
     * @param {string} method
     * @param {string} path
     * @param {object} [body]
     * @returns {Promise<object>}
     */
    function requestJson(method, path, body) {
      var init = { method: method, credentials: 'same-origin', headers: { accept: 'application/json' } }
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      return fetch(path, init).then(function (response) {
        return response.json().catch(function () { return null }).then(function (payload) {
          if (response.ok === true && payload !== null && payload !== undefined && payload.ok === true) return payload
          var failure = new Error(
            payload !== null && payload !== undefined && payload.error !== null && payload.error !== undefined
              ? String(payload.error.message)
              : 'HTTP ' + response.status,
          )
          failure.status = response.status
          if (payload !== null && payload !== undefined) {
            if (payload.error !== null && payload.error !== undefined) failure.code = payload.error.code
            if (typeof payload.rev === 'number') failure.rev = payload.rev
            if (payload.state !== undefined) failure.state = payload.state
          }
          throw failure
        })
      })
    }

    /**
     * Записать статус канала. Строка «Хранилище» в настройках — единственное
     * место, где человек видит, общий документ или только этот браузер.
     * @param {'host'|'local'} mode
     */
    function setSyncMode(mode) {
      if (syncStore.get().mode === mode) return
      syncStore.set({ mode: mode })
    }

    /**
     * Принять документ хоста как есть (нормализованным). Кэш получает ТУ ЖЕ
     * отметку времени, что и хост: иначе следующий старт решил бы, что
     * браузер новее, и отправил бы документ обратно.
     * @param {object|null|undefined} state
     * @param {number} savedAt
     */
    function adoptHostState(state, savedAt) {
      var next = normalizeState(state)
      groupsStore.set(next)
      var stamp = Number(savedAt) > 0 ? Number(savedAt) : Date.now()
      saveCached(next, stamp)
      applyRowRules()
      setSyncMode('host')
      reconcileWorkspaces(workspacesSnapshot(), stamp)
    }

    /**
     * Отложить отправку. Повторный вызов переносит таймер: серия правок
     * (переименование, цвет, заметка) уезжает одним запросом.
     * @param {number} delay - мс
     */
    function schedulePush(delay) {
      if (!sync.enabled || !sync.supported) return
      if (sync.timer !== null) clearTimeout(sync.timer)
      sync.timer = setTimeout(function () {
        sync.timer = null
        pushNow()
      }, delay)
    }

    /**
     * Отправить снимок сейчас. Второй вызов во время запроса не плодит
     * параллельных записей: он только помечает, что после ответа нужен ещё
     * один (сервер всё равно сериализует записи, но ревизия должна совпадать).
     * @returns {Promise<object|undefined>}
     */
    function pushNow() {
      if (!sync.enabled || !sync.supported) return Promise.resolve(undefined)
      if (sync.inflight) {
        sync.dirty = true
        return Promise.resolve(undefined)
      }
      sync.dirty = false
      sync.inflight = true
      return sendState().then(function (result) {
        sync.inflight = false
        if (sync.dirty === true) schedulePush(0)
        return result
      })
    }

    /**
     * Один запрос записи. Успех — ревизия хоста и отметка; 409 — объединение
     * с документом хоста и повторная отправка; сеть/500 — повтор по таймеру,
     * снимок уже в кэше, так что закрытая вкладка правку не потеряет.
     * @returns {Promise<object|undefined>}
     */
    function sendState() {
      var state = groupsStore.get()
      return requestJson('POST', HOST_SAVE_PATH, { rev: sync.rev, state: state }).then(function (payload) {
        if (Number(payload.rev) > 0) sync.rev = Number(payload.rev)
        sync.retries = 0
        sync.supported = true
        setSyncMode('host')
        if (Number(payload.savedAt) > 0) stampLocal(Number(payload.savedAt))
        return payload
      }, function (error) {
        if (error.status === 404 || error.status === 405) {
          sync.supported = false
          setSyncMode('local')
          return undefined
        }
        if (error.code === 'conflict') {
          sync.rev = Number(error.rev) > 0 ? Number(error.rev) : 0
          var merged = mergeStates(groupsStore.get(), error.state)
          groupsStore.set(merged)
          saveState(merged)
          applyRowRules()
          sync.dirty = true
          setSyncMode('host')
          return undefined
        }
        sync.retries += 1
        setSyncMode('local')
        if (sync.retries <= PUSH_MAX_RETRIES) {
          sync.dirty = true
          schedulePush(PUSH_RETRY_MS)
        }
        return undefined
      })
    }

    /**
     * Первый разговор с хостом: выбрать план по `syncPlan` и выполнить его.
     * Ошибка сети — не беда: снимок остаётся в кэше, а первая же отправка
     * (она пойдёт с ревизией 0) получит 409 и сведётся объединением.
     * @returns {Promise<undefined>}
     */
    function bootstrapSync() {
      if (sync.enabled !== true) return Promise.resolve(undefined)
      return requestJson('GET', HOST_STATE_PATH).then(function (payload) {
        sync.supported = true
        sync.rev = Number(payload.rev) > 0 ? Number(payload.rev) : 0
        var exists = payload.exists === true
        var hostSavedAt = Number(payload.savedAt) > 0 ? Number(payload.savedAt) : 0
        var plan = syncPlan({
          exists: exists,
          hostSavedAt: hostSavedAt,
          localSavedAt: localSavedAt(),
          localHasData: hasData(groupsStore.get()),
          localEdited: sync.pending > 0,
        })
        if (plan === 'adopt') {
          adoptHostState(exists ? payload.state : null, hostSavedAt)
          return undefined
        }
        if (plan === 'merge') {
          var merged = mergeStates(groupsStore.get(), exists ? payload.state : null)
          groupsStore.set(merged)
          saveState(merged)
          applyRowRules()
          schedulePush(0)
          return undefined
        }
        if (plan === 'push') {
          schedulePush(0)
          return undefined
        }
        setSyncMode('host')
        return undefined
      }, function (error) {
        if (error.status === 404 || error.status === 405) sync.supported = false
        setSyncMode('local')
        return undefined
      })
    }

    /**
     * Поднять канал к хосту. Включается только в браузере: у node-теста нет
     * `window.location`, поэтому там плагин работает на одном localStorage, как
     * раньше, — и это не ошибка, а честный запасной путь.
     * @returns {Function} уборка таймера
     */
    function installHostSync() {
      sync.enabled = typeof fetch === 'function' && typeof window !== 'undefined' && window !== null &&
        typeof window.location === 'object' && window.location !== null
      sync.pending = 0
      if (sync.enabled !== true) {
        setSyncMode('local')
        return function () {}
      }
      bootstrapSync()
      return function () {
        if (sync.timer !== null) {
          clearTimeout(sync.timer)
          sync.timer = null
        }
      }
    }


    /** Открытая панель: `{workspaceId}` или `{workspaceId: null}`. */
    var overlayStore = createStore({ workspaceId: null })

    /** Пустое перетаскивание — общий объект (стабильные ссылки). */
    var NO_DRAG = { sessionId: null }

    /**
     * Сессия, которую сейчас тащат из обычного списка: `{sessionId}`.
     * Нужен панели, чтобы знать, можно ли принимать бросок: данные
     * `dataTransfer` до `drop` браузер не отдаёт, а подсветку карточек надо
     * рисовать уже на `dragover`. Воркспейс сессии панель считает по свежему
     * snapshot — он мог обновиться за время перетаскивания.
     */
    var dragSessionStore = createStore(NO_DRAG)

    /** Сервисы, добытые лениво. */
    var services = { ctx: undefined, sessions: undefined, workspaces: undefined }

    /**
     * Изменить состояние плагина и сохранить его.
     * @param {Function} recipe - (state) => state
     * @returns {object} итоговое состояние
     */
    function updateGroups(recipe) {
      var before = groupsStore.get()
      var next = recipe(before)
      if (next === before) return next
      groupsStore.set(next)
      saveState(next)
      // Правка сначала в кэш (выше), потом на хост: отправка не должна стоять
      // на пути клика, а закрытая вкладка правку уже не потеряет.
      sync.pending += 1
      schedulePush(PUSH_DELAY_MS)
      return next
    }

    /** Новый id группы. */
    function newGroupId() {
      return 'pg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    }

    /**
     * Создать группу.
     * @param {string} workspaceId
     * @param {string} name
     * @param {string|null} color
     * @returns {string} id группы
     */
    function createGroup(workspaceId, name, color) {
      var id = newGroupId()
      updateGroups(function (state) {
        return addGroup(state, workspaceId, {
          id: id,
          name: name,
          color: isColor(color) ? color : null,
        })
      })
      return id
    }

    /** Назначить сессию группе. */
    function assignSession(workspaceId, sessionId, groupId) {
      updateGroups(function (state) { return assignToGroup(state, workspaceId, sessionId, groupId) })
    }

    /** Снять сессию с группы. */
    function unassignSession(workspaceId, sessionId) {
      updateGroups(function (state) { return clearAssignment(state, workspaceId, sessionId) })
    }

    /**
     * Создать подгруппу в группе.
     * @param {string} workspaceId
     * @param {string} groupId
     * @param {string} name
     * @param {string|null} color
     * @returns {string} id подгруппы
     */
    function createSubgroup(workspaceId, groupId, name, color) {
      var id = newGroupId()
      updateGroups(function (state) {
        return addSubgroupIn(state, workspaceId, groupId, { id: id, name: name, color: color })
      })
      return id
    }

    /** Переименовать узел (группу или подгруппу). */
    function renameNode(workspaceId, nodeId, name) {
      var trimmed = String(name === undefined || name === null ? '' : name).trim()
      if (trimmed === '') return
      updateGroups(function (state) { return renameNodeIn(state, workspaceId, nodeId, trimmed) })
    }

    /** Задать цвет узла (группы или подгруппы). */
    function paintNode(workspaceId, nodeId, color) {
      updateGroups(function (state) { return setNodeColorIn(state, workspaceId, nodeId, color) })
    }

    /** Удалить узел: группу со всеми подгруппами или одну подгруппу. */
    function deleteNode(workspaceId, nodeId) {
      updateGroups(function (state) { return removeNodeIn(state, workspaceId, nodeId) })
    }

    /** Переставить группу. */
    function moveGroup(workspaceId, groupId, toIndex) {
      updateGroups(function (state) { return moveGroupIn(state, workspaceId, groupId, toIndex) })
    }

    /**
     * Переставить подгруппу внутри её группы.
     * @param {'above'|'below'} [side] - по какую сторону блока чатов бросили
     */
    function moveSubgroup(workspaceId, groupId, childId, toIndex, side) {
      updateGroups(function (state) { return moveSubgroupIn(state, workspaceId, groupId, childId, toIndex, side) })
    }

    /** Задать порядок группы. */
    function setGroupSort(workspaceId, groupId, sort) {
      updateGroups(function (state) { return setGroupSortIn(state, workspaceId, groupId, sort) })
    }

    /** Задать порядок самих карточек групп в этом воркспейсе. */
    function setWorkspaceGroupSort(workspaceId, mode) {
      updateGroups(function (state) { return setWorkspaceGroupSortIn(state, workspaceId, mode) })
    }

    /** Свернуть/развернуть узел (группу, подгруппу или избранное). */
    function toggleCollapsed(workspaceId, nodeId) {
      updateGroups(function (state) { return toggleCollapsedIn(state, workspaceId, nodeId) })
    }

    /** Поставить или снять звезду избранного. */
    function setFavorite(workspaceId, sessionId, on) {
      updateGroups(function (state) { return setFavoriteIn(state, workspaceId, sessionId, on) })
    }

    /** Переключить закрепление сессии в группе (или в избранном). */
    function togglePin(workspaceId, groupId, sessionId) {
      updateGroups(function (state) { return togglePinIn(state, workspaceId, groupId, sessionId) })
    }

    /**
     * Записать заметку сессии в группе (пустой текст снимает её).
     * @param {string} workspaceId
     * @param {string} sessionId
     * @param {string} text
     */
    function setNote(workspaceId, sessionId, text) {
      updateGroups(function (state) { return setNoteIn(state, workspaceId, sessionId, text) })
    }

    /**
     * Дописать реестр первого появления по свежему snapshot сессий.
     * @param {object|null} snapshot
     */
    function rememberSessions(snapshot) {
      updateGroups(function (state) { return rememberSeen(state, snapshot, pageStartedAt) })
    }

    /**
     * Настройки из состояния (всегда нормализованные).
     * @param {object} state
     * @returns {{sidebarOpacity: number}}
     */
    function settingsOf(state) {
      return normalizeSettings(state === null || state === undefined ? undefined : state.settings)
    }

    /**
     * Задать непрозрачность второго сайдбара.
     * @param {number} value - 0.3…1; остальное прижимается к границам.
     */
    function setSidebarOpacity(value) {
      var numeric = Number(value)
      if (!Number.isFinite(numeric)) return
      var next = clamp(numeric, OPACITY_MIN, OPACITY_MAX)
      updateGroups(function (state) {
        if (settingsOf(state).sidebarOpacity === next) return state
        return withState(state, { settings: { sidebarOpacity: next } })
      })
    }

    /**
     * Фон панели при заданной непрозрачности.
     *
     * Токены темы полупрозрачные: `--dsw-specific-sidebar-fill` — это
     * `rgba(13,18,19,.28)`, а `--dsw-alias-bg-base` — `rgba(15,20,21,.62)`.
     * Поэтому «сплошной токен темы» на деле просвечивал: при 100% панель
     * показывала ~28% фона, и текст чата читался сквозь неё. Опаковый в теме —
     * `--dsw-alias-bg-layer-1`, поверх него и лежит тот же fill, что у
     * настоящего сайдбара: цвет остаётся темы, а панель становится плотной.
     *
     * Процент считается для ОБОИХ слоёв сразу, иначе слайдер был бы почти
     * бинарным: 100% — сплошная панель, 95% — те же 27% прозрачности, что
     * раньше. Браузер без `color-mix` оставит CSS-фон `.pod-host` (он собран
     * из этих же двух слоёв, то есть сплошной).
     * @param {number} opacity
     * @returns {string}
     */
    function panelBackground(opacity) {
      var percent = opacityPercent(opacity)
      if (percent >= 100) {
        return 'linear-gradient(' + PANEL_FILL + ',' + PANEL_FILL + '),' + PANEL_BASE
      }
      var fill = 'color-mix(in srgb, ' + PANEL_FILL + ' ' + percent + '%, transparent)'
      return 'linear-gradient(' + fill + ',' + fill + '), color-mix(in srgb, ' + PANEL_BASE + ' ' + percent + '%, transparent)'
    }

    /**
     * Непрозрачность в процентах для подписи.
     * @param {number} opacity
     * @returns {number}
     */
    function opacityPercent(opacity) {
      return Math.round(clamp(opacity, OPACITY_MIN, OPACITY_MAX) * 100)
    }

    /**
     * Текущий snapshot списка воркспейсов (или null).
     * @returns {object|null}
     */
    function workspacesSnapshot() {
      var workspaces = services.workspaces
      if (workspaces === null || workspaces === undefined) return null
      var list = workspaces.list
      if (list === null || list === undefined || typeof list.getSnapshot !== 'function') return null
      try {
        return list.getSnapshot()
      } catch (error) {
        return null
      }
    }

    /** Массив воркспейсов из snapshot. */
    function workspaceItems(snapshot) {
      if (snapshot === null || snapshot === undefined || !Array.isArray(snapshot.items)) return []
      return snapshot.items
    }

    /**
     * Текущий snapshot списка сессий (или null).
     * @returns {object|null}
     */
    function sessionsSnapshot() {
      var sessions = services.sessions
      if (sessions === null || sessions === undefined) return null
      var list = sessions.list
      if (list === null || list === undefined || typeof list.getSnapshot !== 'function') return null
      try {
        return list.getSnapshot()
      } catch (error) {
        return null
      }
    }

    /**
     * Id пустых сессий («New session»): их нельзя прятать из обычного списка,
     * иначе черновик пропадёт без единого способа его вернуть.
     * @returns {Set<string>}
     */
    function blankSessionIds() {
      var snapshot = sessionsSnapshot()
      var out = new Set()
      if (snapshot === null || snapshot === undefined || snapshot.byId === null || typeof snapshot.byId !== 'object') return out
      Object.keys(snapshot.byId).forEach(function (id) {
        if (snapshot.byId[id] !== null && snapshot.byId[id].blank === true) out.add(id)
      })
      return out
    }

    /** Момент запуска страницы: всё, что старше, — сессии «до плагина». */
    var pageStartedAt = Date.now()

    /** Окно, в котором появление сессии считается её созданием. */
    var SEEN_WINDOW = 60000

    /**
     * Запомнить момент появления в списке НОВЫХ сессий: в списке ядра даты
     * создания нет, а сессия, созданная при открытой странице, появляется в
     * нём сразу (пустой) — её updatedAt и есть дата создания. Старые сессии не
     * записываются вовсе: их создание неизвестно, оценкой остаётся updatedAt
     * (см. `createdFor`), а «по созданию» не должно превращаться в копию «по
     * изменению» и раздувать localStorage на сотни записей.
     * @param {object} state
     * @param {object|null|undefined} snapshot - `sessions.list.getSnapshot()`
     * @param {number} [since] - граница «новой» сессии (по умолчанию — старт страницы)
     * @returns {object} тот же объект, если записывать нечего
     */
    function rememberSeen(state, snapshot, since) {
      if (snapshot === null || snapshot === undefined || snapshot.byId === null || typeof snapshot.byId !== 'object') return state
      var byId = snapshot.byId
      var ids = Object.keys(byId)
      if (ids.length === 0) return state
      var seen = state.seen !== null && state.seen !== undefined && typeof state.seen === 'object' ? state.seen : {}
      var border = Number.isFinite(Number(since)) && since !== undefined && since !== null ? Number(since) : pageStartedAt
      var next = null
      for (var i = 0; i < ids.length; i += 1) {
        var id = ids[i]
        if (hasOwn(seen, id)) continue
        var stamp = createdFor(byId[id], id, null)
        if (!(stamp > 0) || stamp < border - SEEN_WINDOW) continue
        if (next === null) next = Object.assign({}, seen)
        next[id] = stamp
      }
      var changed = next !== null
      if (next === null) next = seen
      var pruned = {}
      var prunedChanged = false
      Object.keys(next).forEach(function (id) {
        if (hasOwn(byId, id)) { pruned[id] = next[id]; return }
        prunedChanged = true
      })
      if (!changed && !prunedChanged) return state
      return withState(state, { seen: pruned })
    }

    /**
     * Workspace id, которому принадлежит сессия.
     * @param {object|null} snapshot
     * @param {string} sessionId
     * @returns {string|null}
     */
    function workspaceOf(snapshot, sessionId) {
      var items = workspaceItems(snapshot)
      for (var i = 0; i < items.length; i += 1) {
        var ids = Array.isArray(items[i].sessionIds) ? items[i].sessionIds : []
        if (ids.indexOf(sessionId) >= 0) return items[i].workspaceId
      }
      return null
    }

    /**
     * id сессии из `data-row-key` строки списка ядра. Ключи воркспейсов
     * (`workspace:`) и пустой хвост — не сессия.
     * @param {string|null|undefined} key
     * @returns {string|null}
     */
    function sessionIdOfRowKey(key) {
      var prefix = 'session:'
      if (typeof key !== 'string' || key.slice(0, prefix.length) !== prefix) return null
      var id = key.slice(prefix.length)
      return id === '' ? null : id
    }

    /**
     * Проверить payload нативного перетаскивания: это id живой непустой сессии.
     *
     * `text/plain` кладут и строки воркспейсов (там ключ воркспейса), поэтому
     * доверять строке нельзя — id ищется в `sessions.list.byId`, а пустая
     * сессия-черновик («New session») отбрасывается: в группе её нечем
     * показать.
     * @param {string} payload - `dataTransfer.getData('text/plain')`
     * @param {object|null|undefined} byId - `sessions.list.byId`
     * @returns {string|null}
     */
    function droppableSessionId(payload, byId) {
      if (typeof payload !== 'string' || payload === '') return null
      if (byId === null || byId === undefined || typeof byId !== 'object') return null
      if (!hasOwn(byId, payload)) return null
      var row = byId[payload]
      if (row !== null && row !== undefined && row.blank === true) return null
      return payload
    }

    /**
     * Заголовок воркспейса для шапки панели.
     * @param {object|null} snapshot
     * @param {string} workspaceId
     * @param {Function} t
     * @returns {string|null}
     */
    function workspaceTitle(snapshot, workspaceId, t) {
      if (snapshot === null || snapshot === undefined) return t('panel.workspaceFallback')
      var items = workspaceItems(snapshot)
      for (var i = 0; i < items.length; i += 1) {
        if (items[i].workspaceId !== workspaceId) continue
        var title = typeof items[i].title === 'string' ? items[i].title.trim() : ''
        if (title === '' || title === 'default-workspace') return t('panel.defaultWorkspace')
        return title
      }
      return null
    }

    /**
     * Строки листа переключения воркспейсов: все живые воркспейсы в порядке
     * сайдбара, у каждого — сколько групп заведено в его podgroups и признак
     * «тот, что сейчас открыт».
     *
     * Источник правды о воркспейсах — `workspaces.list`, а не состояние
     * плагина: удалённый воркспейс из листа пропадает, даже если его запись
     * в localStorage ещё лежит. Записи состояния, которых нет в списке, лист
     * не показывает вовсе — открыть их некуда.
     * @param {object|null} snapshot - `workspaces.list.getSnapshot()`
     * @param {object} state - состояние плагина
     * @param {string} currentId - открытый сейчас воркспейс
     * @param {Function} t
     * @returns {Array<{id: string, title: string, groups: number, current: boolean}>}
     */
    function workspaceChoices(snapshot, state, currentId, t) {
      var items = workspaceItems(snapshot)
      var workspaces = state !== null && state !== undefined && state.workspaces !== null &&
        state.workspaces !== undefined && typeof state.workspaces === 'object' ? state.workspaces : {}
      var out = []
      for (var i = 0; i < items.length; i += 1) {
        var id = items[i].workspaceId
        if (typeof id !== 'string' || id === '') continue
        var title = workspaceTitle(snapshot, id, t)
        var entry = hasOwn(workspaces, id) ? workspaces[id] : null
        out.push({
          id: id,
          title: typeof title === 'string' && title !== '' ? title : id.slice(0, 8),
          groups: entry !== null && entry !== undefined && Array.isArray(entry.groups) ? entry.groups.length : 0,
          current: id === currentId,
        })
      }
      return out
    }

    /**
     * Заголовок сессии: пустая сессия — это черновик «New session», её в
     * группах показывать нечем, поэтому вызывающий её отфильтровывает.
     * @param {object|undefined} row - строка из `sessions.list.byId`
     * @param {string} sessionId
     * @returns {string}
     */
    function sessionTitle(row, sessionId) {
      var title = row !== null && row !== undefined && typeof row.title === 'string' ? row.title.trim() : ''
      if (title === '' && row !== null && row !== undefined && typeof row.displayTitle === 'string') title = row.displayTitle.trim()
      return title === '' ? sessionId.slice(0, 8) : title
    }

    /**
     * Сравнить два заголовка по-человечески: регистр и числа не мешают
     * («Сессия 10» после «Сессия 9»).
     * @param {string} left
     * @param {string} right
     * @returns {number}
     */
    function compareNames(left, right) {
      var a = String(left === undefined || left === null ? '' : left)
      var b = String(right === undefined || right === null ? '' : right)
      if (nameCollator === null && typeof Intl !== 'undefined' && typeof Intl.Collator === 'function') {
        nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
      }
      if (nameCollator !== null) return nameCollator.compare(a, b)
      var lowerA = a.toLowerCase()
      var lowerB = b.toLowerCase()
      return lowerA < lowerB ? -1 : lowerA > lowerB ? 1 : 0
    }

    /**
     * Дата создания сессии, насколько она известна браузеру: поле ядра (если
     * появится), реестр первого появления, затем дата изменения как оценка.
     * @param {object|undefined} row - строка `sessions.list.byId`
     * @param {string} sessionId
     * @param {object|undefined} seen - `state.seen`
     * @returns {number}
     */
    function createdFor(row, sessionId, seen) {
      var direct = row !== null && row !== undefined ? Number(row.createdAt) : NaN
      if (Number.isFinite(direct) && direct > 0) return direct
      var registry = seen !== null && seen !== undefined && typeof seen === 'object' ? seen : {}
      if (hasOwn(registry, sessionId)) {
        var stamp = Number(registry[sessionId])
        if (Number.isFinite(stamp) && stamp > 0) return stamp
      }
      return row !== null && row !== undefined ? Number(row.updatedAt) || 0 : 0
    }

    /**
     * Относительное время строки — та же шкала, что у ядра (`relativeTime` в
     * ui-primitives): теперь, минуты, часы, дни, месяцы, годы. Пороги взяты
     * один в один, иначе счётчик в podgroups не совпадал бы со счётчиком той
     * же сессии в обычном сайдбаре.
     * @param {number} at - метка времени (epoch ms)
     * @param {number} now - текущий момент
     * @returns {{unit: string, n: number}}
     */
    function relativeTime(at, now) {
      var MIN = 60 * 1000
      var HOUR = 60 * MIN
      var DAY = 24 * HOUR
      var diff = Math.max(0, (Number(now) || 0) - (Number(at) || 0))
      if (diff < MIN) return { unit: 'now', n: 0 }
      if (diff < HOUR) return { unit: 'minutes', n: Math.floor(diff / MIN) }
      if (diff < DAY) return { unit: 'hours', n: Math.floor(diff / HOUR) }
      if (diff < 30 * DAY) return { unit: 'days', n: Math.floor(diff / DAY) }
      if (diff < 365 * DAY) return { unit: 'months', n: Math.floor(diff / (30 * DAY)) }
      return { unit: 'years', n: Math.floor(diff / (365 * DAY)) }
    }

    /**
     * Подпись счётчика в строке сессии («3min», «5h», «8d» — как у ядра).
     * @param {number} updatedAt
     * @param {number} now
     * @param {Function} t
     * @returns {string}
     */
    function timeLabel(updatedAt, now, t) {
      var rel = relativeTime(updatedAt, now)
      return rel.unit === 'now' ? t('time.now') : t('time.' + rel.unit, { n: rel.n })
    }

    /**
     * Абсолютная метка времени для подсказки: `ГГГГ-ММ-ДД ЧЧ:ММ` в местной
     * зоне. Не `toLocaleString`: тот идёт за языком браузера, а не приложения,
     * и подсказка на русской панели говорила бы по-английски.
     * @param {number} stamp - epoch ms
     * @returns {string}
     */
    function stampText(stamp) {
      var date = new Date(stamp)
      var pad = function (value) { return value < 10 ? '0' + value : String(value) }
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
        ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    /**
     * Статус сессии для точки в строке — те же четыре состояния, что у ядра,
     * и тот же приоритет: ожидание человека важнее работы, работа важнее
     * «закончила, но не открыта». Источник — `useSessionStatus` (стандартный
     * хук ядра), поэтому точка здесь означает ровно то же, что в обычном
     * сайдбаре: `running`, `pendingInteraction` или `completionUnread`.
     * @param {object|undefined} status - значение из `SessionStatusSnapshot`
     * @param {Function} t
     * @returns {{state: string, label: string, compact?: string}} - `compact` есть
     *   только у ожидания: он замещает счётчик времени, как в ядре
     */
    function sessionStatusOf(status, t) {
      var pending = status !== null && status !== undefined ? status.pendingInteraction : undefined
      if (pending !== null && pending !== undefined) {
        var kind = typeof pending.kind === 'string' ? pending.kind : ''
        if (kind === 'plan-review') return { state: 'warning', label: t('status.planReview'), compact: t('status.compact.planReview') }
        if (kind === 'question') return { state: 'warning', label: t('status.waitingAnswer'), compact: t('status.compact.answer') }
        return { state: 'warning', label: t('status.waitingApproval'), compact: t('status.compact.approval') }
      }
      if (status !== null && status !== undefined && status.running === true) {
        return { state: 'ongoing', label: t('status.running') }
      }
      if (status !== null && status !== undefined && status.completionUnread === true) {
        return { state: 'done', label: t('status.completed') }
      }
      return { state: 'idle', label: t('status.idle') }
    }

    /**
     * Отсортировать строки сессий выбранным порядком: даты — новые сверху,
     * имена — по возрастанию. Ничьи разводятся id, чтобы порядок был устойчив.
     * @param {Array<object>} rows
     * @param {string} mode - updated | created | name
     * @returns {Array<object>}
     */
    function sortSessionRows(rows, mode) {
      var list = rows.slice()
      var sort = isSort(mode) ? mode : SORT_MODES[0]
      list.sort(function (left, right) {
        if (sort === 'name') {
          var byName = compareNames(left.title, right.title)
          if (byName !== 0) return byName
        } else {
          var field = sort === 'created' ? 'createdAt' : 'updatedAt'
          var delta = (Number(right[field]) || 0) - (Number(left[field]) || 0)
          if (delta !== 0) return delta
        }
        return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
      })
      return list
    }

    /**
     * Собрать порядок группы: закреплённые — всегда сверху, внутри обоих
     * блоков действует выбранный порядок.
     * @param {Array<object>} rows
     * @param {Array<string>} pinnedIds
     * @param {string} mode
     * @returns {Array<object>}
     */
    function arrangeSessionRows(rows, pinnedIds, mode) {
      var pinned = new Set(Array.isArray(pinnedIds) ? pinnedIds : [])
      var marked = rows.map(function (row) {
        return Object.assign({}, row, { pinned: pinned.has(row.id) })
      })
      var sorted = sortSessionRows(marked, mode)
      var top = []
      var rest = []
      for (var i = 0; i < sorted.length; i += 1) {
        if (sorted[i].pinned) top.push(sorted[i])
        else rest.push(sorted[i])
      }
      return top.concat(rest)
    }

    /**
     * Даты карточки группы для её порядка: создание и последнее изменение.
     *
     * Своих дат у старой группы нет, поэтому обе выводятся из того, что
     * известно: `createdAt`/`touchedAt` (их пишут создание и правки карточки)
     * плюс сессии узла — `updatedAt` поднимает «изменение», `createdFor` даёт
     * нижнюю границу «создания» (группа не могла появиться раньше своей первой
     * сессии). Подгруппы считаются вместе с группой: их сессии — часть
     * карточки, и активность в подгруппе двигает группу, а не висит в стороне.
     * @param {object} node - группа
     * @param {object} byId - `sessions.list.byId`
     * @param {object} assignments - сессия → id узла
     * @param {object|undefined} seen - реестр первого появления
     * @returns {{created: number, updated: number}}
     */
    function nodeStamps(node, byId, assignments, seen) {
      var ids = [node.id]
      var children = childrenOf(node)
      for (var c = 0; c < children.length; c += 1) ids.push(children[c].id)
      var created = stampOf(node.createdAt)
      var updated = stampOf(node.touchedAt)
      var earliest = 0
      var keys = assignments !== null && typeof assignments === 'object' ? Object.keys(assignments) : []
      for (var i = 0; i < keys.length; i += 1) {
        var sessionId = keys[i]
        if (ids.indexOf(assignments[sessionId]) < 0) continue
        var row = byId[sessionId]
        if (row === undefined || row === null) continue
        var active = Number(row.updatedAt) || 0
        if (active > updated) updated = active
        var born = createdFor(row, sessionId, seen)
        if (born > 0 && (earliest === 0 || born < earliest)) earliest = born
      }
      if (created === 0) created = earliest
      if (created > updated) updated = created
      return { created: created, updated: updated }
    }

    /**
     * Порядок карточек групп. `manual` — порядок массива (ручной, им правит
     * грip); `updated` и `created` — новые сверху, ничьи разводятся ручным
     * порядком, чтобы карточки не «дрожали» между перерисовками.
     * @param {Array<object>} groups
     * @param {string} mode - `manual` | `updated` | `created`
     * @param {object} byId - `sessions.list.byId`
     * @param {object} assignments - сессия → id узла
     * @param {object|undefined} seen
     * @returns {Array<object>}
     */
    function arrangeGroups(groups, mode, byId, assignments, seen) {
      var list = Array.isArray(groups) ? groups : []
      if (!isGroupSort(mode) || mode === GROUP_SORT_MODES[0]) return list
      var field = mode === 'created' ? 'created' : 'updated'
      var rows = list.map(function (group, index) {
        return { group: group, index: index, key: nodeStamps(group, byId, assignments, seen)[field] }
      })
      rows.sort(function (left, right) {
        var delta = right.key - left.key
        if (delta !== 0) return delta
        return left.index - right.index
      })
      return rows.map(function (row) { return row.group })
    }

    /**
     * `byId` списка сессий (пустая карта, когда списка ещё нет).
     * @param {object|null|undefined} snapshot
     * @returns {object}
     */
    function sessionsById(snapshot) {
      return snapshot !== null && snapshot !== undefined && snapshot.byId ? snapshot.byId : {}
    }

    /**
     * Порядок и закрепления группы (для избранного ключ — {@link FAV_KEY}).
     * @param {object} entry
     * @param {string} groupId
     * @returns {Array<string>}
     */
    function pinnedIdsOf(entry, groupId) {
      var pinned = entry !== null && entry !== undefined && entry.pinned ? entry.pinned : {}
      return Array.isArray(pinned[groupId]) ? pinned[groupId] : []
    }

    /**
     * Строки сессий группы: только живые, не blank, с учётом её порядка и
     * закреплений. Для избранного члены — `entry.favorites`.
     * @param {object} entry - запись воркспейса
     * @param {string} groupId - id группы или {@link FAV_KEY}
     * @param {Array<string>} memberIds - все сессии воркспейса
     * @param {object|null} sessionsSnapshot
     * @param {object|undefined} seen - реестр первого появления
     * @param {string} mode - порядок группы
     * @param {Set<string>|Array<string>|undefined} archivedIds - архивные сессии воркспейса
     * @returns {Array<{id: string, title: string, note: string, updatedAt: number, createdAt: number, archived: boolean, pinned: boolean}>}
     */
    function buildSessionRows(entry, groupId, memberIds, sessionsSnapshot, seen, mode, archivedIds) {
      var byId = sessionsById(sessionsSnapshot)
      var archived = archivedIds instanceof Set ? archivedIds : new Set(Array.isArray(archivedIds) ? archivedIds : [])
      var favorites = Array.isArray(entry.favorites) ? entry.favorites : []
      var notes = entry.notes !== null && typeof entry.notes === 'object' ? entry.notes : {}
      var isFavorites = groupId === FAV_KEY
      var rows = []
      for (var i = 0; i < memberIds.length; i += 1) {
        var id = memberIds[i]
        var member = isFavorites ? favorites.indexOf(id) >= 0 : entry.assignments[id] === groupId
        if (!member) continue
        var row = byId[id]
        if (row === undefined || row === null || row.blank === true) continue
        rows.push({
          id: id,
          title: sessionTitle(row, id),
          note: typeof notes[id] === 'string' ? notes[id] : '',
          updatedAt: Number(row.updatedAt) || 0,
          createdAt: createdFor(row, id, seen),
          archived: archived.has(id),
        })
      }
      return arrangeSessionRows(rows, pinnedIdsOf(entry, groupId), mode)
    }

    /**
     * Сколько живых сессий в узле. У группы — свои плюс сессии подгрупп (это
     * её счётчик в шапке), у подгруппы — только свои.
     * @param {object} entry
     * @param {string} nodeId
     * @param {Array<string>} memberIds - все сессии воркспейса
     * @param {object|null} sessionsSnapshot
     * @param {boolean} [includeChildren] - у группы считать и сессии подгрупп
     * @returns {number}
     */
    function countMembers(entry, nodeId, memberIds, sessionsSnapshot, includeChildren) {
      var byId = sessionsSnapshot !== null && sessionsSnapshot !== undefined && sessionsSnapshot.byId ? sessionsSnapshot.byId : {}
      var ids = [nodeId]
      if (nodeId !== FAV_KEY) {
        var found = findNode(entry, nodeId)
        if (found === null) return 0
        if (found.parent === null && includeChildren !== false) {
          var children = childrenOf(found.node)
          for (var c = 0; c < children.length; c += 1) ids.push(children[c].id)
        }
      }
      var count = 0
      for (var i = 0; i < memberIds.length; i += 1) {
        var sessionId = memberIds[i]
        var member = nodeId === FAV_KEY
          ? entry.favorites.indexOf(sessionId) >= 0
          : ids.indexOf(entry.assignments[sessionId]) >= 0
        if (!member) continue
        var row = byId[sessionId]
        if (row === null || row === undefined || row.blank === true) continue
        count += 1
      }
      return count
    }

    /**
     * Открыть сессию через навигацию ядра.
     * @param {string} sessionId
     */
    function openSession(sessionId) {
      if (typeof sessionId !== 'string' || sessionId === '') return
      var ctx = services.ctx
      var get = ctx !== undefined && ctx !== null && typeof ctx.get === 'function' ? ctx.get.bind(ctx) : null
      if (get === null) return
      try {
        var nav = get('uiWorkspace')
        if (nav !== null && nav !== undefined && typeof nav.openSession === 'function') nav.openSession(sessionId)
      } catch (error) {
        /* навигация недоступна: панель просто не откроет чат */
      }
    }

    // ── Скрытие строк в обычном списке ───────────────────────────────────────

    /** Тег стилей, прячущий назначенные сессии. */
    function rowStyleTag() {
      if (typeof document === 'undefined') return null
      var tag = document.querySelector('style[data-podgroups-rows]')
      if (tag !== null) return tag
      tag = document.createElement('style')
      tag.setAttribute('data-podgroups-rows', ROW_STYLE_ATTR)
      document.head.appendChild(tag)
      return tag
    }

    /** Пересобрать правила скрытия строк по текущему состоянию. */
    function applyRowRules() {
      if (typeof document === 'undefined') return
      var tag = rowStyleTag()
      if (tag === null) return
      var snapshot = workspacesSnapshot()
      var ids = hiddenSessionIds(groupsStore.get(), workspaceItems(snapshot), blankSessionIds())
      tag.textContent = hiddenCss(ids)
    }

    /**
     * Сверить назначения со свежим snapshot воркспейсов: сессия, уехавшая в
     * другой воркспейс, возвращается в обычный вид. Затем пересобрать правила.
     *
     * `savedAt` передаёт принятие документа хоста: чистка — не правка человека,
     * и отметка кэша не должна уехать вперёд хоста (иначе следующий старт решил
     * бы, что браузер новее, и отправил бы снимок обратно).
     * @param {object|null} snapshot
     * @param {number} [savedAt] - epoch ms; без него отметка — «сейчас»
     */
    function reconcileWorkspaces(snapshot, savedAt) {
      var before = groupsStore.get()
      var next = pruneMoved(before, workspaceItems(snapshot))
      if (next !== before) {
        groupsStore.set(next)
        if (Number(savedAt) > 0) saveCached(next, Number(savedAt))
        else saveState(next)
      }
      applyRowRules()
    }

    // ── Геометрия второго сайдбара ───────────────────────────────────────────

    /**
     * Правый край первого сайдбара (точка привязки панели).
     * @returns {number}
     */
    function measureSidebarLeft() {
      if (typeof document === 'undefined') return 0
      var col = document.querySelector('[class*="sidebarCol"]')
      if (col === null) return 0
      var rect = col.getBoundingClientRect()
      return Math.max(0, Math.round(rect.right))
    }

    /**
     * Хук: следить за шириной первого сайдбара (в т.ч. анимацией сворачивания).
     * @returns {number}
     */
    function useSidebarLeft() {
      var pair = react.useState(measureSidebarLeft)
      var left = pair[0]
      var setLeft = pair[1]
      react.useEffect(function () {
        function update() { setLeft(measureSidebarLeft()) }
        update()
        window.addEventListener('resize', update)
        var observer = null
        var col = document.querySelector('[class*="sidebarCol"]')
        if (col !== null && typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(update)
          observer.observe(col)
        }
        return function () {
          window.removeEventListener('resize', update)
          if (observer !== null) observer.disconnect()
        }
      }, [])
      return left
    }

    /**
     * Хук: закрывать панель по Esc.
     * @param {Function} close
     */
    function useEscapeToClose(close) {
      react.useEffect(function () {
        function onKeyDown(event) {
          if (event.key !== 'Escape' || event.defaultPrevented) return
          close()
        }
        // Bubble-фаза, а не capture: обработчик поля (React вешает свои
        // слушатели на корневой контейнер, тоже bubble) успевает сделать
        // stopPropagation, и Esc отменяет правку, а не закрывает панель.
        document.addEventListener('keydown', onKeyDown, false)
        return function () { document.removeEventListener('keydown', onKeyDown, false) }
      }, [close])
    }

    /**
     * Хук: закрывать панель кликом вне её.
     *
     * Две строки списка воркспейса — исключение:
     *  - строка воркспейса: на pointerdown её половину решает перехват клика
     *    (toggle), иначе панель закрылась бы и тут же открылась;
     *  - строка сессии: pointerdown на ней — НАЧАЛО нативного перетаскивания
     *    (строка `draggable`). Закрыть панель в этот момент нельзя: она
     *    размонтируется до того, как человек доведёт сессию до группы, и
     *    бросить её будет некуда. Поэтому панель ждёт `click` по такой строке:
     *    перетаскивание клика не порождает, а обычный клик по сессии закрывает
     *    панель, как раньше.
     * @param {Function} close
     */
    function useOutsideToClose(close) {
      react.useEffect(function () {
        function onPointerDown(event) {
          var target = event.target
          if (!(target instanceof Element)) return
          if (target.closest('[data-pod-ui]') !== null) return
          // Общее контекстное меню ядра (кнопка «ещё» в строке) рендерится
          // порталом в body, вне панели. Клик по его пункту не должен
          // закрывать панель: иначе действие выполнится, а панели уже нет.
          if (target.closest('[role="menu"]') !== null) return
          if (target.closest('[data-row-key^="workspace:"]') !== null) return
          if (target.closest('[data-row-key^="session:"]') !== null) return
          close()
        }
        function onClick(event) {
          var target = event.target
          if (!(target instanceof Element)) return
          if (target.closest('[data-pod-ui]') !== null) return
          if (target.closest('[data-row-key^="session:"]') === null) return
          close()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('click', onClick, true)
        return function () {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('click', onClick, true)
        }
      }, [close])
    }

    /**
     * Хук: закрывать ЛИСТ внутри панели (лист воркспейсов, настройки) кликом
     * мимо него и Esc.
     *
     * Esc гасится в capture-фазе: `useEscapeToClose` слушает bubble на
     * `document`, и без остановки первый Esc закрывал бы всю панель вместо
     * листа. `pointerdown` тоже в capture: панель уже открыта, а лист — нет,
     * и ему нужен приоритет над обработчиками внутри неё.
     * @param {object} wrapRef - ссылка на обёртку кнопки и самого листа.
     * @param {boolean} open - лист раскрыт.
     * @param {Function} setOpen - сеттер состояния (стабильный между рендерами).
     */
    function useSheetDismiss(wrapRef, open, setOpen) {
      react.useEffect(function () {
        if (!open) return undefined
        function onPointerDown(event) {
          var target = event.target
          if (!(target instanceof Element)) return
          if (wrapRef.current !== null && wrapRef.current.contains(target)) return
          setOpen(false)
        }
        function onKeyDown(event) {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return function () {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [wrapRef, open, setOpen])
    }

    // ── Второй сайдбар ───────────────────────────────────────────────────────

    /** Закрыть панель. */
    function closeOverlay() {
      overlayStore.set({ workspaceId: null })
    }

    /**
     * Открыть панель воркспейса (или закрыть, если она уже открыта им).
     * @param {string} workspaceId
     */
    function toggleOverlay(workspaceId) {
      var current = overlayStore.get()
      if (current.workspaceId === workspaceId) closeOverlay()
      else overlayStore.set({ workspaceId: workspaceId })
    }

    /**
     * Кнопка-образец цвета: общий элемент и для создания группы, и для палитры.
     * @param {object} props - color, selected, onPick, noneLabel
     * @returns {object}
     */
    function ColorSwatch(props) {
      var none = props.color === null
      var attrs = {
        type: 'button',
        className: 'pod-swatch',
        'data-pod-ui': '',
        'data-pod-pop': '',
        'data-selected': props.selected ? 'true' : 'false',
        'aria-label': none ? props.noneLabel : props.color,
        title: none ? props.noneLabel : props.color,
        style: none ? undefined : { '--pod-swatch': props.color },
        onClick: function () { props.onPick(none ? null : props.color) },
      }
      if (none) attrs['data-none'] = 'true'
      return h('button', attrs, none ? h(CloseGlyph, { size: 9 }) : null)
    }

    /**
     * Лист воркспейсов под названием панели — чистая разметка без состояния.
     *
     * Показывает ВСЕ живые воркспейсы, включая открытый: лист — это ещё и
     * ответ «где я», поэтому текущая строка помечена галочкой и
     * `aria-current`. Справа у каждой строки — число групп в её podgroups: по
     * нему видно, где что заведено, не открывая панель.
     * @param {object} props - items (см. `workspaceChoices`), translate, onPick
     * @returns {object}
     */
    function WorkspaceSwitchList(props) {
      var t = props.translate
      var items = Array.isArray(props.items) ? props.items : []
      return h('div', {
        className: 'pod-ws-menu',
        'data-pod-ui': '',
        role: 'listbox',
        'aria-label': t('panel.switchList'),
      },
        h('div', { className: 'pod-ws-menu-lab' }, t('panel.switchList')),
        items.map(function (choice) {
          var count = t('panel.subtitle', { n: choice.groups })
          return h('button', {
            key: choice.id,
            type: 'button',
            role: 'option',
            className: 'pod-ws-item',
            'data-pod-ui': '',
            'data-current': choice.current ? 'true' : 'false',
            'aria-selected': choice.current ? 'true' : 'false',
            'aria-current': choice.current ? 'true' : undefined,
            title: choice.title + ' · ' + count,
            onClick: function () { props.onPick(choice.id) },
          },
            h('span', { className: 'pod-ws-check', 'aria-hidden': 'true' },
              choice.current ? h(CheckGlyph, { size: 10 }) : null),
            h('span', { className: 'pod-ws-item-name' }, choice.title),
            h('span', { className: 'pod-ws-count' }, String(choice.groups)))
        }))
    }

    /**
     * Панель групп одного воркспейса: второй сайдбар поверх чата.
     * @param {object} props - workspaceId, translate
     * @returns {object}
     */
    function PodGroupsPanel(props) {
      var t = props.translate
      var workspaceId = props.workspaceId

      var left = useSidebarLeft()
      var state = useStore(groupsStore)
      var wsSnap = useServiceSnapshot(services.workspaces)
      var sessSnap = useServiceSnapshot(services.sessions)
      var now = useNowTick()
      // Статус и меню «ещё» приходят стандартным набором пропсов записи
      // слота (`shell.overlay` — root-скоуп): `useSessionStatus` — тот же хук,
      // которым ядро рисует точки в обычном сайдбаре, `renderFactorySlot` —
      // штатная фабрика кнопки контекстного меню. Композиция без них просто
      // не покажет точку/меню, а не уронит панель.
      var statusHook = react.useMemo(function () {
        return typeof props.useSessionStatus === 'function' ? props.useSessionStatus : useNoStatuses
      }, [props.useSessionStatus])
      var statuses = statusHook(statusesSelector)
      var factorySlot = props.renderFactorySlot

      var entry = state.workspaces[workspaceId] || EMPTY_ENTRY
      var settings = settingsOf(state)
      var archivedIds = archivedSetOf(wsSnap)
      var groupSort = groupSortOf(state, workspaceId)
      var label = workspaceTitle(wsSnap, workspaceId, t)
      // Лист переключения имеет смысл, когда воркспейсов больше одного:
      // с единственным название остаётся подписью, а не кнопкой.
      var choices = workspaceChoices(wsSnap, state, workspaceId, t)
      var switchable = choices.length > 1

      var creatingPair = react.useState(false)
      var creating = creatingPair[0]
      var setCreating = creatingPair[1]
      var draftNamePair = react.useState('')
      var draftName = draftNamePair[0]
      var setDraftName = draftNamePair[1]
      var draftColorPair = react.useState(null)
      var draftColor = draftColorPair[0]
      var setDraftColor = draftColorPair[1]

      // Форма подгруппы: открыта ровно в одной карточке (`subCreateId`).
      var subCreatePair = react.useState(null)
      var subCreateId = subCreatePair[0]
      var setSubCreateId = subCreatePair[1]
      var subNamePair = react.useState('')
      var subName = subNamePair[0]
      var setSubName = subNamePair[1]
      var subColorPair = react.useState(null)
      var subColor = subColorPair[0]
      var setSubColor = subColorPair[1]

      var renamingPair = react.useState(null)
      var renamingId = renamingPair[0]
      var setRenamingId = renamingPair[1]
      var renameDraftPair = react.useState('')
      var renameDraft = renameDraftPair[0]
      var setRenameDraft = renameDraftPair[1]

      // Заметка: поле открыто ровно у одной сессии (`noteEditingId`).
      var noteEditPair = react.useState(null)
      var noteEditingId = noteEditPair[0]
      var setNoteEditingId = noteEditPair[1]
      var noteDraftPair = react.useState('')
      var noteDraft = noteDraftPair[0]
      var setNoteDraft = noteDraftPair[1]
      var noteCancelRef = react.useRef(false)

      // Лист воркспейсов под названием: открыт или нет.
      var switchPair = react.useState(false)
      var switchOpen = switchPair[0]
      var setSwitchOpen = switchPair[1]
      var switchWrapRef = react.useRef(null)

      // Настройки панели (шестерёнка в шапке): та же страница, что и карточка
      // плагина в «Плагинах», только без ухода из панели.
      var settingsPair = react.useState(false)
      var settingsOpen = settingsPair[0]
      var setSettingsOpen = settingsPair[1]
      var settingsWrapRef = react.useRef(null)

      var palettePair = react.useState(null)
      var paletteId = palettePair[0]
      var setPaletteId = palettePair[1]
      var confirmPair = react.useState(null)
      var confirmId = confirmPair[0]
      var setConfirmId = confirmPair[1]

      var dragPair = react.useState(null)
      var dragId = dragPair[0]
      var setDragId = dragPair[1]
      var dropPair = react.useState(-1)
      var dropIndex = dropPair[0]
      var setDropIndex = dropPair[1]
      var dragRef = react.useRef(null)
      var listRef = react.useRef(null)
      var renameCancelRef = react.useRef(false)

      // Перетаскивание подгруппы — отдельное состояние, а не те же поля, что у
      // групп: у него свои карточки (`[data-pod-subgroup]`), свои индексы
      // внутри одной группы и своя линия вставки. Общее у них только жест.
      var subDragPair = react.useState(null)
      var subDrag = subDragPair[0]
      var setSubDrag = subDragPair[1]
      var subDropPair = react.useState(-1)
      var subDropIndex = subDropPair[0]
      var setSubDropIndex = subDropPair[1]
      // Куда внутри БЛОКА ЧАТОВ смотрит курсор: 'above' — верхняя половина
      // (подгруппа встанет над чатами), 'below' — нижняя (под чатами), null —
      // курсор не над чатами, и линию вставки рисует карточка подгруппы.
      var subChatsPair = react.useState(null)
      var subChatsSide = subChatsPair[0]
      var setSubChatsSide = subChatsPair[1]
      var subDragRef = react.useRef(null)

      // Нативное перетаскивание строки сессии из обычного списка: панель —
      // цель броска. Данные `dataTransfer` до `drop` браузер не отдаёт,
      // поэтому «что именно тащат» известно по отслеженному `dragstart`.
      var dragSession = useStore(dragSessionStore)
      var cardDropPair = react.useState(null)
      var cardDropId = cardDropPair[0]
      var setCardDropId = cardDropPair[1]

      // Архивация строки: ядро отказывает, если у сессии идёт работа. Тогда
      // панель показывает тот же вопрос, что и обычный сайдбар, — «остановить
      // и заархивировать?» — и только по согласию повторяет вызов с
      // `stopActivity`. Ошибка, которая не про активность, уходит в уведомление.
      var archiveAskPair = react.useState(null)
      var archiveAsk = archiveAskPair[0]
      var setArchiveAsk = archiveAskPair[1]
      var noticePair = react.useState(null)
      var notice = noticePair[0]
      var setNotice = noticePair[1]

      react.useEffect(function () {
        if (notice === null) return undefined
        var timer = setTimeout(function () { setNotice(null) }, 6000)
        return function () { clearTimeout(timer) }
      }, [notice])

      var memberIds = react.useMemo(function () {
        var items = workspaceItems(wsSnap)
        for (var i = 0; i < items.length; i += 1) {
          if (items[i].workspaceId === workspaceId && Array.isArray(items[i].sessionIds)) return items[i].sessionIds
        }
        return []
      }, [wsSnap, workspaceId])

      useEscapeToClose(closeOverlay)
      useOutsideToClose(closeOverlay)

      /** Тащат какую-то строку сессии (не воркспейса, не группы). */
      var draggingSession = dragSession.sessionId !== null
      /** Тащат сессию ЭТОГО воркспейса — бросок в его группы осмыслен. */
      var draggedHere = draggingSession && workspaceOf(wsSnap, dragSession.sessionId) === workspaceId

      // Перетаскивание закончилось (бросок, отмена, Esc) — снять подсветку.
      react.useEffect(function () {
        if (!draggingSession && cardDropId !== null) setCardDropId(null)
      }, [draggingSession, cardDropId])

      // Палитра и подтверждение удаления закрываются кликом мимо них.
      react.useEffect(function () {
        if (paletteId === null && confirmId === null) return undefined
        function onPointerDown(event) {
          var target = event.target
          if (!(target instanceof Element)) return
          if (target.closest('[data-pod-pop]') !== null) return
          setPaletteId(null)
          setConfirmId(null)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        return function () { document.removeEventListener('pointerdown', onPointerDown, true) }
      }, [paletteId, confirmId])

      // Лист воркспейсов и настройки закрываются кликом мимо них и Esc (см.
      // `useSheetDismiss`). Esc там гасится в capture-фазе: `useEscapeToClose`
      // слушает bubble на `document`, и без остановки первый Esc закрывал бы
      // всю панель вместо листа.
      useSheetDismiss(switchWrapRef, switchOpen, setSwitchOpen)
      useSheetDismiss(settingsWrapRef, settingsOpen, setSettingsOpen)

      function resetCreate() {
        setCreating(false)
        setDraftName('')
        setDraftColor(null)
      }

      function submitCreate(event) {
        if (event !== null && event !== undefined) {
          event.preventDefault()
          event.stopPropagation()
        }
        var name = draftName.trim()
        if (name === '') return
        createGroup(workspaceId, name, draftColor)
        resetCreate()
      }

      function startCreate() {
        setCreating(true)
        setDraftName('')
        setDraftColor(null)
        resetSubCreate()
      }

      /** Открыть форму подгруппы внутри карточки группы. */
      function startSubCreate(groupId) {
        setSubCreateId(groupId)
        setSubName('')
        setSubColor(null)
        setCreating(false)
      }

      function resetSubCreate() {
        setSubCreateId(null)
        setSubName('')
        setSubColor(null)
      }

      function submitSubCreate(event, groupId) {
        if (event !== null && event !== undefined) {
          event.preventDefault()
          event.stopPropagation()
        }
        var name = subName.trim()
        if (name === '') return
        createSubgroup(workspaceId, groupId, name, subColor)
        resetSubCreate()
      }

      function startRename(group) {
        renameCancelRef.current = false
        setRenamingId(group.id)
        setRenameDraft(group.name)
      }

      function commitRename() {
        if (renamingId === null) return
        if (renameCancelRef.current) {
          renameCancelRef.current = false
          setRenamingId(null)
          return
        }
        renameNode(workspaceId, renamingId, renameDraft)
        setRenamingId(null)
      }

      function cancelRename() {
        // Esc: следующий blur (если он случится при размонтировании input)
        // обязан НЕ сохранять набранное.
        renameCancelRef.current = true
        setRenamingId(null)
      }

      /**
       * Архив сессии через `uiWorkspace`. Первый вызов идёт без разрешения
       * останавливать работу: отказ с `workspace/session-active` — это не
       * ошибка, а вопрос человеку, и его показывает карточка `archiveAsk`.
       * @param {string} sessionId
       * @param {boolean} [stopActivity] - второй заход, уже с согласия
       * @param {string} [title] - заголовок строки для вопроса
       */
      function archiveSession(sessionId, stopActivity, title) {
        var nav = workspaceUi()
        if (nav === null || typeof nav.archiveSession !== 'function') return
        var attempt = stopActivity === true
          ? nav.archiveSession(sessionId, { stopActivity: true })
          : nav.archiveSession(sessionId)
        Promise.resolve(attempt).then(function () {
          setArchiveAsk(null)
        }).catch(function (reason) {
          var activity = archiveActivityOf(reason)
          if (activity !== null) {
            setArchiveAsk({
              sessionId: sessionId,
              title: typeof title === 'string' && title !== '' ? title : sessionId.slice(0, 8),
              activity: activity,
            })
            return
          }
          setNotice(t('archive.failed', { message: reason instanceof Error ? reason.message : String(reason) }))
        })
      }

      /** Разархивировать сессию: та же кнопка на архивной строке. */
      function unarchiveSession(sessionId) {
        var nav = workspaceUi()
        if (nav === null || typeof nav.unarchiveSession !== 'function') return
        Promise.resolve(nav.unarchiveSession(sessionId)).catch(function (reason) {
          setNotice(t('archive.failed', { message: reason instanceof Error ? reason.message : String(reason) }))
        })
      }

      /**
       * Открыть поле заметки у сессии. Клик по уже видимому тексту идёт сюда
       * же: и кнопка «заметка», и сам текст ведут в одно поле.
       * @param {string} sessionId
       * @param {string} text - текущий текст (пустой — новая заметка)
       */
      function startNote(sessionId, text) {
        noteCancelRef.current = false
        setNoteEditingId(sessionId)
        setNoteDraft(typeof text === 'string' ? text : '')
      }

      /** Enter (и уход фокуса): сохранить набранное, пустое — снять заметку. */
      function commitNote() {
        if (noteEditingId === null) return
        if (noteCancelRef.current) {
          noteCancelRef.current = false
          setNoteEditingId(null)
          return
        }
        setNote(workspaceId, noteEditingId, noteDraft)
        setNoteEditingId(null)
      }

      /** Esc: поле закрывается без записи. */
      function cancelNote() {
        // Как и у переименования: blur при размонтировании не должен сохранить.
        noteCancelRef.current = true
        setNoteEditingId(null)
      }

      /**
       * Открыть/закрыть лист воркспейсов под названием панели. Лист и
       * настройки — соседи в одной шапке: открытым бывает только один.
       */
      function toggleSwitch() {
        setSettingsOpen(false)
        setSwitchOpen(!switchOpen)
      }

      /**
       * Открыть/закрыть настройки панели под шестерёнкой в шапке. Внутри —
       * тот же `SettingsPage`, что отдаёт карточка `plugins.row.config`:
       * настройки одни, а входов два (шестерёнка рядом с крестиком и
       * «Плагины» → карточка плагина).
       */
      function toggleSettings() {
        setSwitchOpen(false)
        setSettingsOpen(!settingsOpen)
      }

      /**
       * Переключить панель на podgroups другого воркспейса.
       *
       * Состояние у каждого воркспейса своё (запись по `workspaceId`), поэтому
       * переключение — это только новый id в `overlayStore`: панель
       * перемонтируется по `key` и читает запись другого воркспейса. Клик по
       * текущему воркспейсу ничего не переключает — он лишь закрывает лист.
       * @param {string} id
       */
      function switchWorkspace(id) {
        setSwitchOpen(false)
        if (id === workspaceId) return
        overlayStore.set({ workspaceId: id })
      }

      /**
       * Открыть/закрыть палитру цвета узла. Единственный вход — кружок цвета в
       * шапке карточки (у группы и у подгруппы он же показывает цвет): цвет
       * можно менять когда угодно после создания, а не только в форме
       * создания. Второй кнопки на то же действие нет — она путала.
       * @param {string} groupId - id узла (группы или подгруппы)
       */
      function togglePalette(groupId) {
        setPaletteId(paletteId === groupId ? null : groupId)
        setConfirmId(null)
      }

      /**
       * Удаление узла: группы вместе с её подгруппами или одной подгруппы.
       * Первый клик взводит «Удалить?», второй удаляет.
       * @param {string} nodeId
       */
      function handleDelete(nodeId) {
        if (confirmId === nodeId) {
          deleteNode(workspaceId, nodeId)
          setConfirmId(null)
          return
        }
        setConfirmId(nodeId)
        setPaletteId(null)
      }

      /**
       * Приём нативной сессии из обычного списка в карточку группы (или
       * избранного).
       *
       * Бросок принимается только от сессии ЭТОГО воркспейса: чужая сессия в
       * группе не показалась бы (её id нет в `sessionIds` воркспейса), так что
       * честнее сразу показать «нельзя» (`dropEffect: 'none'`). Payload
       * проверяется по `sessions.list.byId`: ядро кладёт в `text/plain` ещё и
       * ключи воркспейсов, а ключ группы — не сессия.
       * @param {string} groupId - id группы или {@link FAV_KEY}
       * @returns {object} обработчики для карточки
       */
      function sessionDropHandlers(groupId) {
        return {
          onDragOver: function (event) {
            if (!draggingSession) return
            event.preventDefault()
            event.stopPropagation()
            if (event.dataTransfer !== null && event.dataTransfer !== undefined) {
              event.dataTransfer.dropEffect = draggedHere ? 'move' : 'none'
            }
            if (!draggedHere) {
              if (cardDropId !== null) setCardDropId(null)
            } else if (cardDropId !== groupId) {
              setCardDropId(groupId)
            }
          },
          onDragLeave: function (event) {
            var next = event.relatedTarget
            if (next instanceof Node && event.currentTarget.contains(next)) return
            if (cardDropId === groupId) setCardDropId(null)
          },
          onDrop: function (event) {
            if (cardDropId !== null) setCardDropId(null)
            var payload = ''
            if (event.dataTransfer !== null && event.dataTransfer !== undefined) {
              try { payload = event.dataTransfer.getData('text/plain') } catch (error) { payload = '' }
            }
            var byId = sessSnap !== null && sessSnap !== undefined && sessSnap.byId !== null ? sessSnap.byId : null
            var sessionId = droppableSessionId(payload, byId)
            // Ключ воркспейса в payload — не сессия: тогда решает сила
            // отслеженной строки (её id уже проверен в dragstart).
            if (sessionId === null) sessionId = dragSession.sessionId
            // Не наш бросок (строка воркспейса, чужое перетаскивание) — событие
            // остаётся ядру, панель его не присваивает.
            if (sessionId === null) return
            event.preventDefault()
            event.stopPropagation()
            if (workspaceOf(wsSnap, sessionId) !== workspaceId) return
            if (groupId === FAV_KEY) setFavorite(workspaceId, sessionId, true)
            else assignSession(workspaceId, sessionId, groupId)
          },
        }
      }

      function beginDrag(event, groupId, index) {
        if (groupSort !== GROUP_SORT_MODES[0]) return
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        var cards = listRef.current === null ? [] : Array.prototype.slice.call(listRef.current.querySelectorAll('[data-pod-group]'))
        var rects = cards.map(function (element) { return element.getBoundingClientRect() })
        dragRef.current = {
          id: groupId,
          index: index,
          startY: event.clientY,
          moved: false,
          rects: rects,
          target: index,
        }
        setDragId(groupId)
        setDropIndex(index)
        setPaletteId(null)
        setConfirmId(null)

        function onMove(moveEvent) {
          var drag = dragRef.current
          if (drag === null) return
          if (!drag.moved && Math.abs(moveEvent.clientY - drag.startY) < 3) return
          drag.moved = true
          var target = drag.rects.length
          for (var i = 0; i < drag.rects.length; i += 1) {
            var rect = drag.rects[i]
            if (moveEvent.clientY < rect.top + rect.height / 2) { target = i; break }
          }
          drag.target = target
          setDropIndex(target)
        }

        function onUp() {
          document.removeEventListener('pointermove', onMove, true)
          document.removeEventListener('pointerup', onUp, true)
          document.removeEventListener('pointercancel', onUp, true)
          var drag = dragRef.current
          dragRef.current = null
          setDragId(null)
          setDropIndex(-1)
          if (drag !== null && drag.moved) moveGroup(workspaceId, drag.id, drag.target)
        }

        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', onUp, true)
        document.addEventListener('pointercancel', onUp, true)
      }

      function moveByKeyboard(event, groupId, index) {
        if (groupSort !== GROUP_SORT_MODES[0]) return
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        event.stopPropagation()
        moveGroup(workspaceId, groupId, event.key === 'ArrowUp' ? Math.max(0, index - 1) : index + 2)
      }

      /**
       * Начать перетаскивание подгруппы за её грip. Считаются середины только
       * карточек подгрупп ЭТОЙ группы: соседние группы и чужая вложенность в
       * индексы не попадают, поэтому подгруппа переставляется внутри родителя
       * и уехать из него не может — у `moveSubgroupIn` группа-аргумент.
       *
       * Блок чатов (`[data-pod-chats]`) — тоже цель: его половина решает, по
       * какую сторону чатов встанет подгруппа (`side` в `moveSubgroupIn`), а на
       * самом блоке рисуется линия вставки (верхняя или нижняя). Границы
       * карточек сняты один раз на старте: во время перетаскивания карточки не
       * двигаются, и середина не «плывёт».
       * @param {object} event - pointerdown на грipе подгруппы
       * @param {object} group - группа-родитель
       * @param {object} child - подгруппа
       * @param {number} index - её индекс среди подгрупп группы
       */
      function beginSubDrag(event, group, child, index) {
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        var handle = event.currentTarget
        var card = handle instanceof Element ? handle.closest('[data-pod-group]') : null
        var cards = card === null ? [] : Array.prototype.slice.call(card.querySelectorAll('[data-pod-subgroup]'))
        var rects = cards.map(function (element) { return element.getBoundingClientRect() })
        var chats = card === null ? null : card.querySelector('[data-pod-chats]')
        var chatsRect = chats instanceof Element ? chats.getBoundingClientRect() : null
        subDragRef.current = {
          groupId: group.id,
          id: child.id,
          index: index,
          startY: event.clientY,
          moved: false,
          rects: rects,
          chatsAt: chatsAtOf(group),
          chatsRect: chatsRect,
          target: index,
          // Сторона броска; `'keep'` — блока чатов в карточке нет, и
          // перестановка не меняет, где проходит граница (её не видно).
          side: 'keep',
        }
        setSubDrag({ groupId: group.id, childId: child.id })
        setSubDropIndex(index)
        setSubChatsSide(null)
        setPaletteId(null)
        setConfirmId(null)

        function onMove(moveEvent) {
          var drag = subDragRef.current
          if (drag === null) return
          if (!drag.moved && Math.abs(moveEvent.clientY - drag.startY) < 3) return
          drag.moved = true
          var inChats = drag.chatsRect !== null &&
            moveEvent.clientY >= drag.chatsRect.top &&
            moveEvent.clientY <= drag.chatsRect.bottom
          var target = drag.rects.length
          if (inChats) {
            // Блок чатов сам задаёт разрез: над ним уже все «верхние»
            // подгруппы, под ним — ещё ни одной нижней.
            target = drag.chatsAt
          } else {
            for (var i = 0; i < drag.rects.length; i += 1) {
              var rect = drag.rects[i]
              if (moveEvent.clientY < rect.top + rect.height / 2) { target = i; break }
            }
          }
          var side = 'keep'
          if (drag.chatsRect !== null) {
            side = moveEvent.clientY < drag.chatsRect.top + drag.chatsRect.height / 2 ? 'above' : 'below'
          }
          drag.target = target
          drag.side = side
          setSubDropIndex(target)
          setSubChatsSide(inChats ? side : null)
        }

        function onUp() {
          document.removeEventListener('pointermove', onMove, true)
          document.removeEventListener('pointerup', onUp, true)
          document.removeEventListener('pointercancel', onUp, true)
          var drag = subDragRef.current
          subDragRef.current = null
          setSubDrag(null)
          setSubDropIndex(-1)
          setSubChatsSide(null)
          if (drag !== null && drag.moved) {
            moveSubgroup(workspaceId, drag.groupId, drag.id, drag.target, drag.side === 'keep' ? undefined : drag.side)
          }
        }

        document.addEventListener('pointermove', onMove, true)
        document.addEventListener('pointerup', onUp, true)
        document.addEventListener('pointercancel', onUp, true)
      }

      /**
       * Стрелки на грipе подгруппы — та же перестановка без мыши. Стрелка
       * пересекает и блок чатов: с первой нижней подгруппы вверх — наверх
       * «верхней» половины, с последней верхней вниз — в начало нижней.
       * Граница берётся из документа, а не из DOM: клавиатура работает и
       * тогда, когда карточка ещё не перерисована.
       */
      function moveSubgroupByKeyboard(event, group, child, index) {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        event.stopPropagation()
        var chatsAt = chatsAtOf(group)
        var up = event.key === 'ArrowUp'
        var side = index < chatsAt ? 'above' : 'below'
        var toIndex
        if (up) {
          toIndex = Math.max(0, index - 1)
          // Первая нижняя подгруппа: вверх — это над чатами.
          if (index === chatsAt) { side = 'above'; toIndex = chatsAt }
        } else {
          toIndex = index + 2
          // Последняя верхняя подгруппа: вниз — это под чаты.
          if (index === chatsAt - 1) { side = 'below'; toIndex = chatsAt + 1 }
        }
        moveSubgroup(workspaceId, group.id, child.id, toIndex, side)
      }

      /**
       * Счётчик узла: у группы — свои сессии плюс сессии подгрупп (столько и
       * видно внутри карточки), у подгруппы — только свои. `false` вторым
       * аргументом считает лишь собственные сессии группы.
       * @param {string} nodeId
       * @param {boolean} [includeChildren]
       * @returns {number}
       */
      function countSessions(nodeId, includeChildren) {
        return countMembers(entry, nodeId, memberIds, sessSnap, includeChildren !== false)
      }

      /**
       * Селектор порядка группы. Свой у каждой группы: переключение в одной не
       * перетасовывает остальные.
       */
      function renderSortSelect(groupId, labelText) {
        return h('select', {
          className: 'pod-sort',
          'data-pod-ui': '',
          title: t('sort.label') + ': ' + labelText,
          'aria-label': t('sort.label') + ': ' + labelText,
          value: sortOf(state, workspaceId, groupId),
          onClick: function (event) { event.stopPropagation() },
          onChange: function (event) { setGroupSort(workspaceId, groupId, event.target.value) },
        }, SORT_MODES.map(function (mode) {
          return h('option', { key: mode, value: mode }, t('sort.' + mode))
        }))
      }

      /**
       * Список сессий группы: точка статуса, название, счётчик времени,
       * заметка, pin, архив, «ещё» и убрать. Порядок и закрепления считает
       * чистая `buildSessionRows`.
       *
       * Точка и счётчик намеренно повторяют обычный сайдбар: статус берётся из
       * стандартного `useSessionStatus` (тот же источник, что у строки ядра),
       * а шкала времени — из собственной `relativeTime` с теми же порогами.
       * Поэтому «3min» и зелёная точка здесь означают ровно то же, что там.
       *
       * «Ещё» — не свой список действий, а штатная кнопка контекстного меню
       * ядра (`renderFactorySlot('contextMenu.button')`): пункты приходят от
       * ВСЕХ плагинов, которые регистрируются на цель `session` (pin,
       * переименование, форк, копирование id, «открыть в», перенос, архив), и
       * панель не может с ними разойтись. Ради этого же клик мимо панели
       * игнорирует `role="menu"` (см. `useOutsideToClose`) — иначе первый же
       * пункт меню закрывал бы панель.
       *
       * Заметка — вторая строка карточки: кнопка с листком рядом с pin
       * раскрывает поле, Enter его убирает и оставляет обычный текст. Клик по
       * тексту открывает то же поле — «изменить» не нужно искать. В избранном
       * кнопки нет: заметка живёт в записи воркспейса и только у назначенной
       * сессии, а избранное назначение снимает.
       */
      function renderSessions(groupId) {
        var favorites = groupId === FAV_KEY
        var withNotes = !favorites
        var rows = buildSessionRows(entry, groupId, memberIds, sessSnap, state.seen, sortOf(state, workspaceId, groupId), archivedIds)
        if (rows.length === 0) {
          return h('div', { className: 'pod-session-empty' }, t('group.noSessions'))
        }
        return h('ul', { className: 'pod-sessions' }, rows.map(function (row) {
          var action = favorites ? t('session.unfavorite') : t('session.remove')
          var note = withNotes && typeof row.note === 'string' ? row.note : ''
          var noteLabel = note === '' ? t('session.note') : t('session.noteEdit')
          var editingNote = withNotes && noteEditingId === row.id
          var archived = row.archived === true
          var status = sessionStatusOf(statuses !== null && statuses !== undefined ? statuses.get(row.id) : undefined, t)
          var dot = archived ? null : status
          var dotNode = dot === null
            ? h('span', { className: 'pod-state', 'aria-hidden': 'true' })
            : h('span', {
              className: 'pod-state',
              role: 'img',
              'data-status': dot.state,
              title: dot.label,
              'aria-label': dot.label,
            }, dot.state === 'idle' ? null : h(StatusDot, { state: dot.state }))
          var archiveLabel = archived ? t('session.unarchive') : t('session.archive')
          // Как в ядре: пока сессия ждёт человека, место счётчика занимает
          // короткая подпись ожидания (точка о нём уже сказала, а «3min» в этот
          // момент — не главное, что о ней стоит знать).
          var trailing = dot !== null && dot.compact !== undefined
            ? dot.compact
            : (row.updatedAt > 0 ? timeLabel(row.updatedAt, now, t) : '')
          var timeNode = trailing === ''
            ? null
            : h('span', {
              className: 'pod-session-time',
              'data-compact': dot !== null && dot.compact !== undefined ? 'true' : 'false',
              'aria-hidden': dot !== null && dot.compact !== undefined ? 'true' : undefined,
              title: t('session.updated') + ': ' + stampText(row.updatedAt),
            }, trailing)
          var noteNode = null
          if (editingNote) {
            noteNode = h('input', {
              className: 'pod-note-edit',
              value: noteDraft,
              autoFocus: true,
              'data-pod-ui': '',
              placeholder: t('note.placeholder'),
              'aria-label': noteLabel + ': ' + row.title,
              onChange: function (event) { setNoteDraft(event.target.value) },
              onKeyDown: function (event) {
                if (event.key === 'Enter') { event.preventDefault(); commitNote() }
                else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelNote() }
              },
              onBlur: commitNote,
            })
          } else if (note !== '') {
            noteNode = h('button', {
              type: 'button',
              className: 'pod-note',
              'data-pod-ui': '',
              title: t('session.noteEdit'),
              onClick: function () { startNote(row.id, note) },
            }, note)
          }
          return h('li', {
            key: row.id,
            className: 'pod-session',
            'data-pinned': row.pinned ? 'true' : 'false',
            'data-note': note === '' ? 'false' : 'true',
            'data-archived': archived ? 'true' : 'false',
          },
            h('div', { className: 'pod-session-line' },
              dotNode,
              h('button', {
                type: 'button',
                className: 'pod-session-open',
                title: archived ? t('session.archived') + ': ' + row.title : row.title,
                'aria-label': (archived ? t('session.archived') : t('session.open')) + ': ' + row.title,
                onClick: function () { if (!archived) openSession(row.id) },
              }, h('span', { className: 'pod-session-title' }, row.title)),
              timeNode,
              withNotes ? h('button', {
                type: 'button',
                className: 'pod-session-note',
                'data-pod-ui': '',
                'data-has-note': note === '' ? 'false' : 'true',
                title: noteLabel,
                'aria-label': noteLabel + ': ' + row.title,
                onClick: function () { startNote(row.id, note) },
              }, h(NoteGlyph, { size: 11 })) : null,
              h('button', {
                type: 'button',
                className: 'pod-session-pin',
                'data-pod-ui': '',
                'data-pinned': row.pinned ? 'true' : 'false',
                title: row.pinned ? t('session.unpin') : t('session.pin'),
                'aria-label': (row.pinned ? t('session.unpin') : t('session.pin')) + ': ' + row.title,
                onClick: function () { togglePin(workspaceId, groupId, row.id) },
              }, h(PinGlyph, { size: 11, filled: row.pinned })),
              h('button', {
                type: 'button',
                className: 'pod-session-arch',
                'data-pod-ui': '',
                'data-archived': archived ? 'true' : 'false',
                title: archiveLabel,
                'aria-label': archiveLabel + ': ' + row.title,
                onClick: function () {
                  if (archived) unarchiveSession(row.id)
                  else archiveSession(row.id, false, row.title)
                },
              }, h(ArchiveGlyph, { size: 11, open: archived })),
              typeof factorySlot === 'function' ? factorySlot('contextMenu.button', {
                target: { kind: 'session', value: { sessionId: row.id, displayTitle: row.title } },
                label: t('session.more') + ': ' + row.title,
                className: 'pod-session-more',
              }) : null,
              h('button', {
                type: 'button',
                className: 'pod-session-remove',
                title: action,
                'aria-label': action + ': ' + row.title,
                onClick: function () {
                  if (favorites) setFavorite(workspaceId, row.id, false)
                  else unassignSession(workspaceId, row.id)
                },
              }, h(CloseGlyph, { size: 10 }))),
            noteNode)
        }))
      }

      /** Подписи узла: у подгруппы свои («Подгруппа»), у группы — групповые. */
      function labelsOf(isSubgroup) {
        return isSubgroup
          ? { color: t('subgroup.color'), rename: t('subgroup.rename'), del: t('subgroup.delete') }
          : { color: t('group.color'), rename: t('group.rename'), del: t('group.delete') }
      }

      /**
       * Кнопка-кружок цвета в шапке карточки: 16×16 с кружком 10px внутри
       * (пустой — пунктирный). Цвет меняется в любой момент, а не только в
       * форме создания.
       */
      function renderColorDot(node, isSubgroup) {
        var colored = node.color !== null && node.color !== undefined
        var labels = labelsOf(isSubgroup)
        return h('button', {
          type: 'button',
          className: 'pod-dot',
          'data-pod-ui': '',
          'data-pod-pop': '',
          'data-empty': colored ? 'false' : 'true',
          style: colored ? { '--pod-color': node.color } : undefined,
          title: labels.color,
          'aria-label': labels.color + ': ' + node.name,
          onClick: function () { togglePalette(node.id) },
        }, h('span', { className: 'pod-dot-face', 'aria-hidden': 'true' }))
      }

      /**
       * Имя узла: span-переключатель (свернуть/развернуть) или поле
       * переименования.
       *
       * Двойного клика здесь БОЛЬШЕ НЕТ: он начинал переименование, хотя для
       * этого есть карандаш в полосе действий, — две дороги к одному действию
       * и никакой к свёрнутости. Теперь клик по имени делает ровно одно:
       * сворачивает и разворачивает карточку (состояние — в `collapsed`).
       * Шеврон внутри — индикатор (`aria-hidden`), а не вторая кнопка: цель
       * клика одна, имя целиком.
       *
       * Имя остаётся ВЫДЕЛЯЕМЫМ текстом: `user-select:none` был бы проще, но
       * отнял бы копирование названия. Поэтому гасится только то, что делает
       * двойной и тройной клик (выделение слова и абзаца), — второй и
       * следующие `mousedown`; первый не трогается, так что hold-and-drag
       * выделяет как обычный текст. А если выделение есть в момент `click`
       * (мышью выделяли название), клик не переключает карточку — иначе
       * выделение и сворачивание срабатывали бы одним жестом.
       * @param {{id: string, name: string}} node
       * @param {boolean} isSubgroup - подгруппа или группа (подписи полей)
       */
      function renderName(node, isSubgroup) {
        if (renamingId === node.id) {
          return h('input', {
            className: 'pod-rename',
            value: renameDraft,
            autoFocus: true,
            'data-pod-ui': '',
            'aria-label': labelsOf(isSubgroup).rename + ': ' + node.name,
            onChange: function (event) { setRenameDraft(event.target.value) },
            onKeyDown: function (event) {
              if (event.key === 'Enter') { event.preventDefault(); commitRename() }
              else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelRename() }
            },
            onBlur: commitRename,
          })
        }
        var collapsed = isCollapsed(state, workspaceId, node.id)
        var toggle = collapsed ? t('node.expand') : t('node.collapse')
        return h('span', {
          className: 'pod-name',
          role: 'button',
          tabIndex: 0,
          title: node.name,
          'aria-expanded': collapsed ? 'false' : 'true',
          'aria-label': toggle + ': ' + node.name,
          // Имя — ещё и текст, который иногда хотят выделить и скопировать.
          // Двойной и тройной клик выделяют слово и абзац, и вместе с
          // выделением карточка складывалась бы: второй и следующие
          // `mousedown` отменяются. Первый НЕ отменяется — поэтому
          // hold-and-drag продолжает выделять название как обычный текст.
          onMouseDown: function (event) {
            if (event.detail > 1) event.preventDefault()
          },
          onClick: function () {
            // Выделял мышью название — это не «свернуть»: карточка остаётся
            // как была, а выделение живёт до следующего клика.
            if (hasTextSelection()) return
            toggleCollapsed(workspaceId, node.id)
          },
          onKeyDown: function (event) {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            event.stopPropagation()
            toggleCollapsed(workspaceId, node.id)
          },
        },
          h('span', { className: 'pod-caret', 'aria-hidden': 'true' }, h(ChevronGlyph, { size: 9 })),
          h('span', { className: 'pod-name-text' }, node.name))
      }

      /**
       * Полоса действий карточки: переименование и удаление. Цвета здесь нет
       * намеренно: палитру открывает кружок в шапке — он и показывает цвет, и
       * служит целью клика. Вторая кнопка на то же действие только ставила
       * вопрос, какая из двух «настоящая».
       */
      function renderActs(node, isSubgroup) {
        var labels = labelsOf(isSubgroup)
        var armed = confirmId === node.id
        return h('span', { className: 'pod-acts' },
          h('button', {
            type: 'button',
            className: 'pod-mini',
            'data-pod-ui': '',
            title: labels.rename,
            'aria-label': labels.rename + ': ' + node.name,
            onClick: function () { startRename(node) },
          }, h(PencilGlyph, { size: 11 })),
          h('button', {
            type: 'button',
            className: 'pod-mini danger',
            'data-pod-ui': '',
            'data-pod-pop': '',
            'data-armed': armed ? 'true' : 'false',
            title: labels.del,
            'aria-label': labels.del + ': ' + node.name,
            onClick: function () { handleDelete(node.id) },
          }, armed ? t('group.deleteConfirm') : h(TrashGlyph, { size: 11 })))
      }

      /** Палитра цвета узла (общая для группы и подгруппы). */
      function renderPalette(node, isSubgroup) {
        if (paletteId !== node.id) return null
        return h('div', { className: 'pod-palette', 'data-pod-ui': '', 'data-pod-pop': '' },
          h('span', { className: 'pod-palette-lab' }, labelsOf(isSubgroup).color),
          [null].concat(COLORS).map(function (color) {
            return h(ColorSwatch, {
              key: color === null ? 'none' : color,
              color: color,
              selected: (node.color === null && color === null) || node.color === color,
              noneLabel: t('create.none'),
              onPick: function (picked) {
                paintNode(workspaceId, node.id, picked)
                setPaletteId(null)
              },
            })
          }))
      }

      /**
       * Виртуальная группа избранного: всегда сверху, без грipа, переименования,
       * цвета и удаления — иначе она станет обычной группой и потеряет смысл.
       */
      function renderFavorites() {
        var collapsed = isCollapsed(state, workspaceId, FAV_KEY)
        var favAttrs = Object.assign({
          key: FAV_KEY,
          className: 'pod-group',
          'data-fav': 'true',
          'data-colored': 'false',
          'data-collapsed': collapsed ? 'true' : 'false',
          'data-drop-session': cardDropId === FAV_KEY ? 'true' : 'false',
        }, sessionDropHandlers(FAV_KEY))
        return h('div', favAttrs,
          h('div', { className: 'pod-group-head' },
            h('span', { className: 'pod-fav-mark', 'aria-hidden': 'true' }, h(StarGlyph, { size: 12, filled: true })),
            // Имя избранного — тот же переключатель, что у групп: клик по
            // названию сворачивает список, а не только у настоящих групп.
            renderName({ id: FAV_KEY, name: t('panel.favorites') }, false),
            renderSortSelect(FAV_KEY, t('panel.favorites')),
            h('span', { className: 'pod-count' }, String(countSessions(FAV_KEY)))),
          collapsed ? null : renderSessions(FAV_KEY))
      }

      /**
       * Зона подгрупп: одна половина разреза `chatsAt` — над чатами, другая
       * под ними. `offset` — индекс первой карточки в общем списке `children`:
       * линия вставки и стрелки считают индексы по нему, а не по зоне.
       * @param {object} group - группа-родитель
       * @param {Array<object>} list - подгруппы этой зоны
       * @param {number} offset - индекс первой из них в списке группы
       * @returns {object|null}
       */
      function renderSubgroupZone(group, list, offset) {
        if (list.length === 0) return null
        return h('div', { className: 'pod-subgroups' }, list.map(function (child, i) {
          return renderSubgroup(group, child, offset + i)
        }))
      }

      /**
       * Карточка группы: шапка, чаты и подгруппы по обе стороны от них, кнопка
       * «Подгруппа». У карточки подгруппы нет `data-pod-group` — атрибута, по
       * которому перетаскивание групп считает середины карточек: иначе
       * вложенная карточка сдвигала бы индексы перестановки групп (у подгрупп
       * своя перестановка, `beginSubDrag`).
       *
       * Блок чатов стоит в разрезе `chatsAt`: подгруппы до него рисуются над
       * сессиями, остальные под ними. Блок несёт `data-pod-chats` — по нему
       * грip подгруппы понимает, что курсор над чатами, и по какой половине
       * блока решает сторону броска.
       */
      function renderGroup(group, index) {
        var colored = group.color !== null && group.color !== undefined
        var children = childrenOf(group)
        var chatsAt = chatsAtOf(group)
        var own = countSessions(group.id, false)
        var collapsed = isCollapsed(state, workspaceId, group.id)
        // Блок чатов рисуется не всегда: у группы с подгруппами и без своих
        // сессий «Пока нет сессий» было бы шумом. Тогда и разрез не нужен —
        // подгруппы идут одним списком, без лишней склейки двух зон.
        var showChats = own > 0 || children.length === 0
        var chatsSide = subDrag !== null && subDrag.groupId === group.id ? subChatsSide : null
        var cardAttrs = {
          key: group.id,
          className: 'pod-group',
          'data-pod-group': '',
          'data-colored': colored ? 'true' : 'false',
          'data-collapsed': collapsed ? 'true' : 'false',
          'data-dragging': dragId === group.id ? 'true' : 'false',
          'data-menu': paletteId === group.id || confirmId === group.id ? 'true' : 'false',
          'data-drop-session': cardDropId === group.id ? 'true' : 'false',
          style: colored ? { '--pod-color': group.color } : undefined,
        }
        if (dragId !== null && dragId !== group.id) {
          if (dropIndex === index) cardAttrs['data-drop'] = 'before'
          else if (dropIndex >= entry.groups.length && index === entry.groups.length - 1) cardAttrs['data-drop'] = 'after'
        }
        return h('div', Object.assign(cardAttrs, sessionDropHandlers(group.id)),
          h('div', { className: 'pod-group-head' },
            h('span', {
              className: 'pod-grip',
              role: 'button',
              // В датах перестановки нет: грip не притворяется кнопкой, на
              // которую можно встать табом, и говорит, как её вернуть.
              tabIndex: groupSort === GROUP_SORT_MODES[0] ? 0 : -1,
              title: groupSort === GROUP_SORT_MODES[0] ? t('group.handle') : t('sort.groupsHint'),
              'aria-label': t('group.handle') + ': ' + group.name,
              'aria-disabled': groupSort === GROUP_SORT_MODES[0] ? undefined : 'true',
              'data-active': dragId === group.id ? 'true' : 'false',
              'data-locked': groupSort === GROUP_SORT_MODES[0] ? 'false' : 'true',
              onPointerDown: function (event) { beginDrag(event, group.id, index) },
              onKeyDown: function (event) { moveByKeyboard(event, group.id, index) },
            }),
            renderColorDot(group, false),
            renderName(group, false),
            renderSortSelect(group.id, group.name),
            h('span', { className: 'pod-count' }, String(countSessions(group.id, true))),
            renderActs(group, false)),
          renderPalette(group, false),
          // Свёрнутая карточка оставляет шапку: тело (сессии, подгруппы и
          // «+ Подгруппа») не рисуется вовсе — так в DOM не остаётся ни строк,
          // ни целей броска, спрятанных за CSS. «Сессий нет» пишем только у
          // группы без подгрупп: когда рядом есть подгруппы, пустой список
          // своих сессий — шум, а не сообщение.
          collapsed ? null : renderSubgroupZone(group, showChats ? children.slice(0, chatsAt) : children, 0),
          collapsed || !showChats
            ? null
            : h('div', {
              className: 'pod-chats',
              'data-pod-chats': '',
              'data-sub-drop': chatsSide === null ? undefined : chatsSide,
            }, renderSessions(group.id)),
          collapsed || !showChats ? null : renderSubgroupZone(group, children.slice(chatsAt), chatsAt),
          collapsed ? null : renderSubAdd(group))
      }

      /**
       * Карточка подгруппы внутри карточки группы: грip, свой цвет, имя,
       * порядок, счётчик и действия; своих подгрупп у неё нет (вложенность
       * один уровень), поэтому нет и вложенного списка.
       *
       * Грip двигает подгруппу только внутри родителя: карточки подгрупп не
       * носят `data-pod-group`, поэтому `beginDrag` (перестановка групп) их не
       * считает, а `beginSubDrag` считает только их. Линия вставки — свой
       * атрибут `data-sub-drop`: `data-drop` принадлежит перестановке групп.
       * @param {object} group - группа-родитель
       * @param {object} child - подгруппа
       * @param {number} index - её индекс среди подгрупп группы
       */
      function renderSubgroup(group, child, index) {
        var colored = child.color !== null && child.color !== undefined
        var dragging = subDrag !== null && subDrag.childId === child.id
        var collapsed = isCollapsed(state, workspaceId, child.id)
        var siblings = childrenOf(group)
        var attrs = {
          key: child.id,
          className: 'pod-group pod-subgroup',
          'data-pod-subgroup': '',
          'data-colored': colored ? 'true' : 'false',
          'data-collapsed': collapsed ? 'true' : 'false',
          'data-dragging': dragging ? 'true' : 'false',
          'data-menu': paletteId === child.id || confirmId === child.id ? 'true' : 'false',
          'data-drop-session': cardDropId === child.id ? 'true' : 'false',
          style: colored ? { '--pod-color': child.color } : undefined,
        }
        if (subDrag !== null && subDrag.groupId === group.id && !dragging && subChatsSide === null) {
          if (subDropIndex === index) attrs['data-sub-drop'] = 'before'
          else if (subDropIndex >= siblings.length && index === siblings.length - 1) attrs['data-sub-drop'] = 'after'
        }
        return h('div', Object.assign(attrs, sessionDropHandlers(child.id)),
          h('div', { className: 'pod-group-head' },
            h('span', {
              className: 'pod-grip pod-grip-sub',
              role: 'button',
              tabIndex: 0,
              title: t('subgroup.handle'),
              'aria-label': t('subgroup.handle') + ': ' + child.name,
              'data-active': dragging ? 'true' : 'false',
              onPointerDown: function (event) { beginSubDrag(event, group, child, index) },
              onKeyDown: function (event) { moveSubgroupByKeyboard(event, group, child, index) },
            }),
            renderColorDot(child, true),
            renderName(child, true),
            renderSortSelect(child.id, child.name),
            h('span', { className: 'pod-count' }, String(countSessions(child.id, false))),
            renderActs(child, true)),
          renderPalette(child, true),
          collapsed ? null : renderSessions(child.id))
      }

      /**
       * Низ карточки группы: кнопка «Подгруппа», а по клику — форма с именем и
       * цветом (как у создания группы). Кнопка видимая, а не только на hover:
       * действие через безымянную иконку не находят.
       */
      function renderSubAdd(group) {
        if (subCreateId === group.id) {
          return h('form', {
            className: 'pod-create pod-subcreate',
            'data-pod-ui': '',
            onSubmit: function (event) { submitSubCreate(event, group.id) },
            onKeyDown: function (event) {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                resetSubCreate()
              }
            },
          },
          h('label', { className: 'pod-field-label', htmlFor: 'pod-sub-name' }, t('subgroup.name')),
          h('input', {
            id: 'pod-sub-name',
            className: 'pod-input',
            value: subName,
            placeholder: t('subgroup.placeholder'),
            autoFocus: true,
            'data-pod-ui': '',
            onChange: function (event) { setSubName(event.target.value) },
          }),
          h('span', { className: 'pod-field-label' }, t('subgroup.color')),
          h('div', { className: 'pod-swatches' },
            [null].concat(COLORS).map(function (color) {
              return h(ColorSwatch, {
                key: color === null ? 'none' : color,
                color: color,
                selected: subColor === color,
                noneLabel: t('create.none'),
                onPick: function (picked) { setSubColor(picked) },
              })
            })),
          h('div', { className: 'pod-form-actions' },
            h('button', { type: 'submit', className: 'pod-btn', disabled: subName.trim() === '' }, t('create.submit')),
            h('button', { type: 'button', className: 'pod-btn ghost', onClick: resetSubCreate }, t('create.cancel'))))
        }
        return h('button', {
          type: 'button',
          className: 'pod-subadd',
          'data-pod-ui': '',
          title: t('subgroup.add') + ': ' + group.name,
          'aria-label': t('subgroup.add') + ': ' + group.name,
          onClick: function () { startSubCreate(group.id) },
        }, h(PlusGlyph, { size: 10 }), h('span', null, t('subgroup.add')))
      }

      var groups = arrangeGroups(entry.groups, groupSort, sessionsById(sessSnap), entry.assignments, state.seen)
      var body = [renderFavorites()].concat(groups.map(renderGroup))
      if (groups.length === 0) {
        body.push(h('p', { key: 'empty', className: 'pod-empty' }, t('panel.empty')))
        body.push(h('p', { key: 'hint', className: 'pod-empty-hint' }, t('panel.emptyHint')))
      }

      var createForm = creating
        ? h('form', { className: 'pod-create', 'data-pod-ui': '', onSubmit: submitCreate, onKeyDown: function (event) {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); resetCreate() }
        } },
        h('label', { className: 'pod-field-label', htmlFor: 'pod-create-name' }, t('create.name')),
        h('input', {
          id: 'pod-create-name',
          className: 'pod-input',
          value: draftName,
          placeholder: t('create.placeholder'),
          autoFocus: true,
          'data-pod-ui': '',
          onChange: function (event) { setDraftName(event.target.value) },
        }),
        h('span', { className: 'pod-field-label' }, t('create.color')),
        h('div', { className: 'pod-swatches' },
          [null].concat(COLORS).map(function (color) {
            return h(ColorSwatch, {
              key: color === null ? 'none' : color,
              color: color,
              selected: draftColor === color,
              noneLabel: t('create.none'),
              onPick: function (picked) { setDraftColor(picked) },
            })
          })),
        h('div', { className: 'pod-form-actions' },
          h('button', { type: 'submit', className: 'pod-btn', disabled: draftName.trim() === '' }, t('create.submit')),
          h('button', { type: 'button', className: 'pod-btn ghost', onClick: resetCreate }, t('create.cancel'))))
        : null

      // Панель плотная по умолчанию: полупрозрачный fill темы лежит на
      // опаковой подложке, иначе сквозь панель читался бы чат (см.
      // `panelBackground`). Размытие фона — только когда панель прозрачнее
      // 100%, иначе фильтр тратится впустую.
      var panelStyle = { left: left + 'px', width: PANEL_WIDTH + 'px', background: panelBackground(settings.sidebarOpacity) }
      var translucent = settings.sidebarOpacity < OPACITY_MAX

      var headTitle = label === null ? t('panel.missing') : label

      return h('div', {
        className: 'pod-host',
        'data-pod-ui': '',
        'data-podgroups-panel': '',
        'data-opacity': String(opacityPercent(settings.sidebarOpacity)),
        'data-translucent': translucent ? 'true' : 'false',
        style: panelStyle,
        role: 'complementary',
        'aria-label': label === null ? t('panel.title') : t('panel.title') + ': ' + label,
      },
        h('div', { className: 'pod-head' },
          h('div', { className: 'pod-head-main' },
            switchable
              ? h('div', { className: 'pod-ws-wrap', ref: switchWrapRef },
                h('button', {
                  type: 'button',
                  className: 'pod-ws-switch',
                  'data-pod-ui': '',
                  'aria-haspopup': 'listbox',
                  'aria-expanded': switchOpen ? 'true' : 'false',
                  title: t('panel.switch'),
                  onClick: toggleSwitch,
                },
                  h('span', { className: 'pod-ws-name' }, headTitle),
                  h('span', { className: 'pod-ws-caret', 'aria-hidden': 'true' }, h(ChevronGlyph, { size: 10 }))),
                switchOpen ? h(WorkspaceSwitchList, { items: choices, translate: t, onPick: switchWorkspace }) : null)
              : h('div', { className: 'pod-head-title', title: headTitle }, headTitle),
            h('div', { className: 'pod-head-sub' }, t('panel.subtitle', { n: groups.length }))),
          h('div', { className: 'pod-head-actions' },
            h('div', { className: 'pod-set-wrap', ref: settingsWrapRef },
              h('button', {
                type: 'button',
                className: 'pod-iconbtn',
                'data-pod-ui': '',
                title: t('panel.settings'),
                'aria-label': t('panel.settings'),
                'aria-haspopup': 'dialog',
                'aria-expanded': settingsOpen ? 'true' : 'false',
                onClick: toggleSettings,
              }, h(GearGlyph, { size: 13 })),
              settingsOpen ? h(PanelSettingsMenu, { translate: t }) : null),
            h('button', {
              type: 'button',
              className: 'pod-iconbtn',
              title: t('panel.close'),
              'aria-label': t('panel.close'),
              onClick: closeOverlay,
            }, h(CloseGlyph, { size: 13 })))),
        h('div', { className: 'pod-toolbar' },
          h('button', {
            type: 'button',
            className: 'pod-newbtn',
            'data-pod-ui': '',
            onClick: startCreate,
          }, h(PlusGlyph, { size: 11 }), t('panel.new')),
          h('select', {
            className: 'pod-gsort',
            'data-pod-ui': '',
            title: t('sort.groups') + ': ' + t('sort.' + groupSort),
            'aria-label': t('sort.groups'),
            value: groupSort,
            onChange: function (event) { setWorkspaceGroupSort(workspaceId, event.target.value) },
          }, GROUP_SORT_MODES.map(function (mode) {
            return h('option', { key: mode, value: mode }, t('sort.' + mode))
          }))),
        archiveAsk === null ? null : h('div', { className: 'pod-ask', 'data-pod-ui': '', role: 'alertdialog' },
          h('div', { className: 'pod-ask-title' }, t('archive.ask')),
          h('div', { className: 'pod-ask-hint' }, t('archive.askHint', { name: archiveAsk.title })),
          h('div', { className: 'pod-ask-actions' },
            h('button', {
              type: 'button',
              className: 'pod-ask-btn',
              'data-pod-ui': '',
              onClick: function () { setArchiveAsk(null) },
            }, t('archive.askCancel')),
            h('button', {
              type: 'button',
              className: 'pod-ask-btn danger',
              'data-pod-ui': '',
              onClick: function () { archiveSession(archiveAsk.sessionId, true, archiveAsk.title) },
            }, t('archive.askAction')))),
        notice === null ? null : h('div', { className: 'pod-notice', 'data-pod-ui': '', role: 'status' }, notice),
        createForm,
        h('div', {
          className: 'pod-list',
          ref: listRef,
          'data-session-drag': draggedHere ? 'true' : 'false',
        }, body),
        h('div', { className: 'pod-foot' }, draggedHere ? t('panel.dropHint') : t('panel.hint')))
    }

    // ── Кнопка строки сессии: отправить в группу ─────────────────────────────

    /**
     * Положение поповера относительно якоря: снизу, а если не влезает — сверху.
     * Высота передаётся после первого замера, чтобы поповер не вылезал за
     * нижнюю границу окна (иначе браузер прокручивает страницу к полю ввода).
     * @param {{left: number, right: number, top: number, bottom: number}} rect
     * @param {number} [height] - измеренная высота поповера
     * @returns {object}
     */
    function pickerPlacement(rect, height) {
      var viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth
      var viewportHeight = typeof window === 'undefined' ? 768 : window.innerHeight
      var width = Math.min(268, Math.max(200, viewportWidth - 24))
      var left = clamp(rect.right - width, 8, Math.max(8, viewportWidth - width - 8))
      var gap = 6
      var margin = 8
      var natural = height === undefined || height === null ? 252 : height
      var popHeight = clamp(natural, 0, Math.max(0, viewportHeight - margin * 2))
      var below = rect.bottom + gap
      var above = rect.top - gap
      if (below + popHeight <= viewportHeight - margin) {
        return { left: left, top: below, width: width }
      }
      if (above - popHeight >= margin) {
        return { left: left, bottom: viewportHeight - above, width: width }
      }
      if (above > viewportHeight - below) {
        return {
          left: left,
          bottom: viewportHeight - above,
          width: width,
          maxHeight: Math.max(120, above - margin),
        }
      }
      return {
        left: left,
        top: below,
        width: width,
        maxHeight: Math.max(120, viewportHeight - margin - below),
      }
    }

    /**
     * Виден ли якорь поповера: если строку унесло прокруткой за край окна,
     * поповер закрывается, иначе его положение пересчитывается.
     * @param {{left: number, right: number, top: number, bottom: number}} rect
     * @param {number} viewportWidth
     * @param {number} viewportHeight
     * @returns {boolean}
     */
    function anchorVisible(rect, viewportWidth, viewportHeight) {
      var width = rect.width === undefined ? rect.right - rect.left : rect.width
      var height = rect.height === undefined ? rect.bottom - rect.top : rect.height
      if (width === 0 && height === 0) return true
      return rect.bottom > 0 && rect.top < viewportHeight && rect.right > 0 && rect.left < viewportWidth
    }

    /**
     * Совпадают ли два положения (чтобы не гонять перерисовку зря).
     * @param {object|null} a
     * @param {object|null} b
     * @returns {boolean}
     */
    function samePlacement(a, b) {
      if (a === null || b === null) return a === b
      return a.left === b.left && a.width === b.width &&
        a.top === b.top && a.bottom === b.bottom && a.maxHeight === b.maxHeight
    }

    /**
     * Кнопка в полосе действий строки сессии и её поповер со списком групп
     * этого воркспейса (fuzzy-фильтр, выбор по клику).
     * @param {object} props - sessionId, translate
     * @returns {object}
     */
    function SendToGroupButton(props) {
      var t = props.translate
      var sessionId = props.sessionId

      var state = useStore(groupsStore)
      var wsSnap = useServiceSnapshot(services.workspaces)
      var sessSnap = useServiceSnapshot(services.sessions)

      var openPair = react.useState(false)
      var open = openPair[0]
      var setOpen = openPair[1]
      var queryPair = react.useState('')
      var query = queryPair[0]
      var setQuery = queryPair[1]
      var activePair = react.useState(0)
      var active = activePair[0]
      var setActive = activePair[1]
      var placementPair = react.useState(null)
      var placement = placementPair[0]
      var setPlacement = placementPair[1]

      var buttonRef = react.useRef(null)
      var popRef = react.useRef(null)
      var inputRef = react.useRef(null)
      var anchorRef = react.useRef(null)
      var frameRef = react.useRef(0)
      var openStampRef = react.useRef(-1)

      var workspaceId = workspaceOf(wsSnap, sessionId)
      var entry = workspaceId === null ? EMPTY_ENTRY : (state.workspaces[workspaceId] || EMPTY_ENTRY)
      var currentId = hasOwn(entry.assignments, sessionId) ? entry.assignments[sessionId] : null
      // Назначение может указывать и на подгруппу: тогда сессия уже в группе.
      var currentGroup = currentId === null ? null : findNode(entry, currentId)

      var memberIds = react.useMemo(function () {
        var items = workspaceItems(wsSnap)
        for (var i = 0; i < items.length; i += 1) {
          if (items[i].workspaceId === workspaceId && Array.isArray(items[i].sessionIds)) return items[i].sessionIds
        }
        return []
      }, [wsSnap, workspaceId])

      // «Избранное» — первая строка поповера: туда тоже можно отправить
      // сессию, не открывая панель.
      var favoritesItem = react.useMemo(function () {
        return { id: FAV_KEY, name: t('panel.favorites'), color: null }
      }, [t])

      // Список плоский: группы, сразу под каждой — её подгруппы с отступом.
      // Фильтр работает по имени, поэтому подгруппа ищется по себе, а не
      // только через родителя.
      var nodeItems = react.useMemo(function () {
        return flattenNodes(entry, 1).map(function (row) {
          return { id: row.node.id, name: row.node.name, color: row.node.color, depth: row.depth }
        })
      }, [entry])

      var filtered = react.useMemo(function () {
        return filterGroups([favoritesItem].concat(nodeItems), query)
      }, [favoritesItem, nodeItems, query])

      function countIn(node) {
        return countMembers(entry, node.id, memberIds, sessSnap, node.depth === 0)
      }

      function openPicker(event) {
        var button = buttonRef.current
        var rect = button === null ? null : button.getBoundingClientRect()
        var anchor = button
        if (rect === null || rect.width === 0 || rect.height === 0) {
          var row = button === null ? null : button.closest('[data-row-key^="session:"]')
          anchor = row
          rect = row === null ? { left: 8, right: 248, top: 8, bottom: 32 } : row.getBoundingClientRect()
        }
        anchorRef.current = anchor
        openStampRef.current = event === undefined ? -1 : event.timeStamp
        setPlacement(pickerPlacement(rect))
        setQuery('')
        setActive(0)
        setOpen(true)
      }

      function closePicker() {
        setOpen(false)
      }

      function togglePicker(event) {
        if (open) closePicker()
        else openPicker(event)
      }

      function choose(groupId) {
        if (workspaceId === null) return
        if (groupId === null) unassignSession(workspaceId, sessionId)
        else if (groupId === FAV_KEY) setFavorite(workspaceId, sessionId, true)
        else assignSession(workspaceId, sessionId, groupId)
        closePicker()
      }

      function openGroupsPanel() {
        closePicker()
        if (workspaceId !== null) overlayStore.set({ workspaceId: workspaceId })
      }

      react.useEffect(function () {
        if (!open) return undefined

        function reposition() {
          var anchor = anchorRef.current
          if (anchor === null || !anchor.isConnected) {
            closePicker()
            return
          }
          var rect = anchor.getBoundingClientRect()
          if (!anchorVisible(rect, window.innerWidth, window.innerHeight)) {
            closePicker()
            return
          }
          if (rect.width === 0 && rect.height === 0) return
          var node = popRef.current
          var height = node === null ? 252 : (node.offsetHeight || 252)
          setPlacement(function (prev) {
            var next = pickerPlacement(rect, height)
            return samePlacement(prev, next) ? prev : next
          })
        }

        function schedule() {
          if (frameRef.current !== 0) return
          frameRef.current = window.requestAnimationFrame(function () {
            frameRef.current = 0
            reposition()
          })
        }

        function onPointerDown(event) {
          if (openStampRef.current >= 0 && event.timeStamp <= openStampRef.current) return
          var target = event.target
          if (!(target instanceof Element)) return
          if (buttonRef.current !== null && buttonRef.current.contains(target)) return
          if (popRef.current !== null && popRef.current.contains(target)) return
          closePicker()
        }
        function onKeyDown(event) {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          closePicker()
        }
        // Прокрутка не закрывает поповер: приложение скроллит чат постоянно
        // (потоковый ответ, автоскролл к строке), из-за этого он «мигал».
        // Вместо закрытия — пересчёт положения; закрываем только когда якорь
        // уехал за край окна.
        function onScroll(event) {
          if (popRef.current !== null && event.target instanceof Node && popRef.current.contains(event.target)) return
          schedule()
        }
        function onResize() { schedule() }

        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onResize)
        return function () {
          if (frameRef.current !== 0) {
            window.cancelAnimationFrame(frameRef.current)
            frameRef.current = 0
          }
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onResize)
        }
      }, [open])

      // Фокус в поле фильтра — без прокрутки контейнеров: `autoFocus` браузера
      // подкручивает страницу к полю, а этот scroll раньше закрывал поповер.
      react.useEffect(function () {
        if (!open) return
        var input = inputRef.current
        if (input !== null) input.focus({ preventScroll: true })
      }, [open])

      // Высота списка меняется от фильтра: переставляем поповер, чтобы он не
      // выезжал за окно (иначе его снова «подтянет» прокрутка).
      react.useEffect(function () {
        if (!open) return
        var anchor = anchorRef.current
        var node = popRef.current
        if (anchor === null || node === null || !anchor.isConnected) return
        var rect = anchor.getBoundingClientRect()
        if (rect.width === 0 && rect.height === 0) return
        setPlacement(function (prev) {
          var next = pickerPlacement(rect, node.offsetHeight)
          return samePlacement(prev, next) ? prev : next
        })
      }, [open, query, filtered.length])

      function onInputKeyDown(event) {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          if (filtered.length === 0) return
          setActive(function (value) { return (value + 1) % filtered.length })
          return
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          if (filtered.length === 0) return
          setActive(function (value) { return (value - 1 + filtered.length) % filtered.length })
          return
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          if (filtered.length === 0) return
          choose(filtered[clamp(active, 0, filtered.length - 1)].id)
        }
      }

      var picker = null
      if (open && placement !== null) {
        var listNode
        if (workspaceId === null) {
          listNode = h('p', { className: 'pod-pick-hint' }, t('picker.noWorkspace'))
        } else if (filtered.length === 0) {
          listNode = h('p', { className: 'pod-pick-hint' }, t('picker.empty'))
        } else {
          var list = h('div', { className: 'pod-pick-list', role: 'listbox', 'aria-label': t('picker.title') },
            filtered.map(function (node, index) {
              return h('button', {
                key: node.id,
                type: 'button',
                role: 'option',
                className: 'pod-pick-item',
                'aria-selected': index === clamp(active, 0, filtered.length - 1) ? 'true' : 'false',
                'data-active': index === clamp(active, 0, filtered.length - 1) ? 'true' : 'false',
                'data-depth': String(node.depth === undefined ? 0 : node.depth),
                'data-pod-ui': '',
                onMouseEnter: function () { setActive(index) },
                onClick: function () { choose(node.id) },
              },
                h('span', {
                  className: 'pod-mark',
                  'data-empty': node.color === null ? 'true' : 'false',
                  style: node.color === null ? undefined : { '--pod-color': node.color },
                  'aria-hidden': 'true',
                }),
                h('span', { className: 'pod-pick-name' }, node.name),
                h('span', { className: 'pod-pick-count' }, String(countIn(node))))
            }))
          // Групп ещё нет — над списком (в нём всегда есть избранное) стоит
          // подсказка, как их создать.
          listNode = entry.groups.length === 0
            ? h('div', null,
              list,
              h('p', { className: 'pod-pick-hint' }, t('picker.noGroups')),
              h('p', { className: 'pod-pick-hint' }, t('picker.noGroupsHint')),
              h('button', {
                type: 'button',
                className: 'pod-btn ghost',
                style: { margin: '0 4px 2px 4px' },
                'data-pod-ui': '',
                onClick: openGroupsPanel,
              }, t('picker.openPanel')))
            : list
        }

        picker = reactDom.createPortal(
          h('div', {
            className: 'pod-pick',
            'data-pod-ui': '',
            ref: popRef,
            style: placement,
            role: 'dialog',
            'aria-label': t('picker.title'),
            // Портал всплывает по React-дереву в строку сессии: без остановки
            // выбор группы ещё и открывал бы этот чат.
            onClick: function (event) { event.stopPropagation() },
            onPointerDown: function (event) { event.stopPropagation() },
          },
            h('div', { className: 'pod-pick-title' }, t('picker.title')),
            h('input', {
              ref: inputRef,
              className: 'pod-input',
              value: query,
              placeholder: t('picker.filter'),
              'aria-label': t('picker.filter'),
              'data-pod-ui': '',
              onChange: function (event) { setQuery(event.target.value); setActive(0) },
              onKeyDown: onInputKeyDown,
            }),
            listNode),
          document.body)
      }

      return h('span', { className: 'pod-rowbtn-wrap', 'data-pod-ui': '' },
        h('button', {
          ref: buttonRef,
          type: 'button',
          className: 'pod-rowbtn',
          'data-assigned': currentGroup !== null ? 'true' : 'false',
          title: t('row.send'),
          'aria-label': t('row.send'),
          'aria-haspopup': 'dialog',
          'aria-expanded': open ? 'true' : 'false',
          onClick: function (event) {
            event.stopPropagation()
            togglePicker(event)
          },
        }, h(GroupGlyph, { size: 14 })),
        picker)
    }

    /**
     * Звезда в полосе действий строки сессии: сессия уходит в «Избранное» и
     * возвращается оттуда повторным кликом. Избранная строка исчезает из
     * обычного списка, поэтому звезда живёт рядом с кнопкой «в группу».
     * @param {object} props - sessionId, translate
     * @returns {object}
     */
    function FavoriteButton(props) {
      var t = props.translate
      var sessionId = props.sessionId
      var state = useStore(groupsStore)
      var wsSnap = useServiceSnapshot(services.workspaces)
      var workspaceId = workspaceOf(wsSnap, sessionId)
      var entry = workspaceId === null ? EMPTY_ENTRY : (state.workspaces[workspaceId] || EMPTY_ENTRY)
      var favorite = entry.favorites.indexOf(sessionId) >= 0
      var label = favorite ? t('row.unfav') : t('row.fav')
      return h('span', { className: 'pod-rowbtn-wrap', 'data-pod-ui': '' },
        h('button', {
          type: 'button',
          className: 'pod-rowbtn',
          'data-favorite': favorite ? 'true' : 'false',
          'aria-pressed': favorite ? 'true' : 'false',
          title: label,
          'aria-label': label,
          onClick: function (event) {
            event.stopPropagation()
            if (workspaceId === null) return
            setFavorite(workspaceId, sessionId, !favorite)
          },
        }, h(StarGlyph, { size: 14, filled: favorite })))
    }

    /**
     * Запись `shell.overlay`: панель второго сайдбара, когда она открыта.
     *
     * `key` по воркспейсу — не оптимизация, а контракт переключения: панель
     * одного воркспейса и панель другого — разные экраны, и открытая форма
     * группы, поле переименования или поле заметки не должны переезжать в
     * чужой воркспейс. При переключении компонент монтируется заново.
     * @param {object} props - translate
     * @returns {object|null}
     */
    function OverlayEntry(props) {
      var t = props.translate
      var state = useStore(overlayStore)
      if (state.workspaceId === null || state.workspaceId === undefined) return null
      // Стандартные пропсы записи слота (root-скоуп) идут в панель как есть:
      // `useSessionStatus` — хук точек статуса ядра, `renderFactorySlot` —
      // фабрика кнопки контекстного меню. Композиция без них просто не
      // покажет точку и «ещё», поэтому каждая половина проверяет тип сама.
      return h(PodGroupsPanel, {
        key: state.workspaceId,
        workspaceId: state.workspaceId,
        translate: t,
        useSessionStatus: props.useSessionStatus,
        renderFactorySlot: props.renderFactorySlot,
      })
    }

    // ── Перехват клика по правой половине строки воркспейса ──────────────────

    /**
     * Повесить capture-обработчик клика: правая половина строки воркспейса
     * открывает второй сайдбар, левая — уходит в ядро как раньше.
     * @returns {Function} снятие обработчика
     */
    function installHalfClick() {
      if (typeof document === 'undefined') return function () {}
      function onCapture(event) {
        if (event.defaultPrevented) return
        var target = event.target
        if (!(target instanceof Element)) return
        if (target.closest('[data-pod-ui]') !== null) return
        var row = target.closest('[data-row-key^="workspace:"]')
        if (row === null) return
        if (target.closest('button, a, input, textarea, select, [role="menu"], [role="menuitem"]') !== null) return
        var rect = row.getBoundingClientRect()
        if (rect.width === 0 || event.clientX <= rect.left + rect.width / 2) return
        var key = row.getAttribute('data-row-key') || ''
        var workspaceId = key.slice('workspace:'.length)
        if (workspaceId === '') return
        event.preventDefault()
        event.stopPropagation()
        toggleOverlay(workspaceId)
      }
      document.addEventListener('click', onCapture, true)
      return function () { document.removeEventListener('click', onCapture, true) }
    }

    /**
     * Есть ли такой воркспейс в snapshot.
     * @param {object|null} snapshot
     * @param {string} workspaceId
     * @returns {boolean}
     */
    function hasWorkspace(snapshot, workspaceId) {
      var items = workspaceItems(snapshot)
      for (var i = 0; i < items.length; i += 1) if (items[i].workspaceId === workspaceId) return true
      return false
    }

    // ── Перетаскивание сессии из обычного списка ─────────────────────────────

    /**
     * Повесить отслеживание нативного перетаскивания строк сессий.
     *
     * Источник — сама строка ядра (`draggable`), поэтому ловим `dragstart` в
     * capture-фазе на `document`: к моменту, когда панель получит первый
     * `dragover`, уже известно, ЧТО тащат (в `dragover` браузер данные не
     * отдаёт). `dragend` очищает состояние — в том числе когда бросок не
     * удался или перетаскивание отменили.
     * @returns {Function} снятие обработчиков
     */
    function installSessionDragTracking() {
      if (typeof document === 'undefined') return function () {}
      function onDragStart(event) {
        var target = event.target
        if (!(target instanceof Element)) {
          dragSessionStore.set(NO_DRAG)
          return
        }
        var row = target.closest('[data-row-key^="session:"]')
        var sessionId = row === null ? null : sessionIdOfRowKey(row.getAttribute('data-row-key'))
        if (sessionId === null) {
          // Строка воркспейса (или что-то ещё): для панели это не сессия.
          if (dragSessionStore.get().sessionId !== null) dragSessionStore.set(NO_DRAG)
          return
        }
        var current = dragSessionStore.get()
        if (current.sessionId === sessionId) return
        dragSessionStore.set({ sessionId: sessionId })
      }
      function onDragEnd() {
        if (dragSessionStore.get().sessionId !== null) dragSessionStore.set(NO_DRAG)
      }
      document.addEventListener('dragstart', onDragStart, true)
      document.addEventListener('dragend', onDragEnd, true)
      return function () {
        document.removeEventListener('dragstart', onDragStart, true)
        document.removeEventListener('dragend', onDragEnd, true)
        if (dragSessionStore.get().sessionId !== null) dragSessionStore.set(NO_DRAG)
      }
    }

    // ── Карточка настроек в менеджере плагинов ───────────────────────────────

    /**
     * `view: 'summary'` — одна строка без органов управления: менеджер плагинов
     * рисует её для каждой строки, поэтому здесь только чтение состояния.
     * @param {object} props - translate
     * @returns {object}
     */
    function SettingsSummary(props) {
      var t = props.translate
      var state = useStore(groupsStore)
      var percent = opacityPercent(settingsOf(state).sidebarOpacity)
      return h('div', { className: 'pod-set-sum' },
        h('b', null, t('settings.title')),
        h('span', null, t('settings.summary', { n: percent })))
    }

    /**
     * `view: 'page'` — настройки строки плагина. Живут в localStorage рядом с
     * группами, поэтому `form` ядра не нужен и его отсутствие — норма.
     * @param {object} props - translate
     * @returns {object}
     */
    /**
     * `view: 'page'` — настройки строки плагина. Живут в документе на хосте
     * (плюс кэш в браузере), поэтому `form` ядра не нужен и его отсутствие —
     * норма. Последняя строка — статус хранилища: человек должен видеть, общий
     * ли это документ или правки остаются в этом браузере.
     * @param {object} props - translate
     * @returns {object}
     */
    function SettingsPage(props) {
      var t = props.translate
      var state = useStore(groupsStore)
      var syncMode = useStore(syncStore).mode
      var opacity = settingsOf(state).sidebarOpacity
      var percent = opacityPercent(opacity)
      return h('div', { className: 'pod-set', 'data-pod-ui': '' },
        h('div', { className: 'pod-set-row' },
          h('label', { className: 'pod-set-lab', htmlFor: 'pod-set-opacity' }, t('settings.opacity')),
          h('input', {
            id: 'pod-set-opacity',
            className: 'pod-set-range',
            type: 'range',
            min: String(Math.round(OPACITY_MIN * 100)),
            max: String(Math.round(OPACITY_MAX * 100)),
            step: String(Math.round(OPACITY_STEP * 100)),
            value: String(percent),
            'data-pod-ui': '',
            onChange: function (event) { setSidebarOpacity(Number(event.target.value) / 100) },
          }),
          h('span', { className: 'pod-set-val' }, t('settings.opacityValue', { n: percent }))),
        h('p', { className: 'pod-set-hint' }, t('settings.opacityHint')),
        h('button', {
          type: 'button',
          className: 'pod-set-btn',
          'data-pod-ui': '',
          disabled: opacity === OPACITY_MAX,
          onClick: function () { setSidebarOpacity(OPACITY_MAX) },
        }, t('settings.reset')),
        h('div', { className: 'pod-set-row', 'data-pod-storage': syncMode },
          h('span', { className: 'pod-set-lab' }, t('settings.storage')),
          h('span', { className: 'pod-set-val' }, t(syncMode === 'host' ? 'settings.storageHost' : 'settings.storageLocal'))),
        h('p', { className: 'pod-set-hint' }, t(syncMode === 'host' ? 'settings.storageHintHost' : 'settings.storageHintLocal')))
    }

    /**
     * Настройки панели в поповере под шестерёнкой шапки. Внутри — ровно тот же
     * `SettingsPage`, что отдаёт карточка `plugins.row.config`: настройки одни,
     * входов два, и расходятся они только оболочкой (у карточки её рисует
     * менеджер плагинов, здесь — заголовок и рамка попапа).
     * @param {object} props - translate
     * @returns {object}
     */
    function PanelSettingsMenu(props) {
      var t = props.translate
      return h('div', {
        className: 'pod-set-pop',
        'data-pod-ui': '',
        role: 'dialog',
        'aria-label': t('settings.title'),
      },
        h('div', { className: 'pod-set-pop-title' }, t('settings.title')),
        h(SettingsPage, { translate: t }))
    }

    /**
     * Карточка строки `plugins.row.config`: две её проекции различаются
     * свойством `view`, которое передаёт менеджер плагинов.
     * @param {object} props - `{ view: 'summary' | 'page', form? }` + translate
     * @returns {object}
     */
    function PodGroupsCard(props) {
      if (props !== null && props !== undefined && props.view === 'summary') return h(SettingsSummary, { translate: props.translate })
      return h(SettingsPage, { translate: props.translate })
    }

    // ── Плагин ───────────────────────────────────────────────────────────────

    exports.name = 'podgroups'

    /** Записи слота и сервисы добываются через inject; locale нужен переводчику. */
    exports.inject = ['slots']

    // Внутренности для node-тестов (не публичный контракт).
    exports.__internals = {
      STORAGE_KEY: STORAGE_KEY,
      ROW_KEY: ROW_KEY,
      OPACITY_MIN: OPACITY_MIN,
      OPACITY_MAX: OPACITY_MAX,
      COLORS: COLORS,
      CSS: CSS,
      EN: EN,
      RU: RU,
      FAV_KEY: FAV_KEY,
      SORT_MODES: SORT_MODES,
      GROUP_SORT_MODES: GROUP_SORT_MODES,
      isGroupSort: isGroupSort,
      groupSortOf: groupSortOf,
      setWorkspaceGroupSortIn: setWorkspaceGroupSortIn,
      normalizeGroupSorts: normalizeGroupSorts,
      nodeStamps: nodeStamps,
      arrangeGroups: arrangeGroups,
      relativeTime: relativeTime,
      timeLabel: timeLabel,
      stampText: stampText,
      sessionStatusOf: sessionStatusOf,
      archiveActivityOf: archiveActivityOf,
      archivedSetOf: archivedSetOf,
      StatusDot: StatusDot,
      nodeWithStamps: nodeWithStamps,
      WorkspaceSwitchList: WorkspaceSwitchList,
      PanelSettingsMenu: PanelSettingsMenu,
      emptyState: emptyState,
      normalizeState: normalizeState,
      normalizeSettings: normalizeSettings,
      normalizeCollapsed: normalizeCollapsed,
      withState: withState,
      nodeKey: nodeKey,
      settingsOf: settingsOf,
      setSidebarOpacity: setSidebarOpacity,
      panelBackground: panelBackground,
      opacityPercent: opacityPercent,
      fuzzyScore: fuzzyScore,
      filterGroups: filterGroups,
      addGroup: addGroup,
      addSubgroupIn: addSubgroupIn,
      childrenOf: childrenOf,
      chatsAtOf: chatsAtOf,
      flattenNodes: flattenNodes,
      findNode: findNode,
      patchNode: patchNode,
      renameNodeIn: renameNodeIn,
      setNodeColorIn: setNodeColorIn,
      removeNodeIn: removeNodeIn,
      withoutNodeKeys: withoutNodeKeys,
      countMembers: countMembers,
      assignToGroup: assignToGroup,
      clearAssignment: clearAssignment,
      normalizeNoteText: normalizeNoteText,
      normalizeNotes: normalizeNotes,
      withoutNote: withoutNote,
      noteOf: noteOf,
      setNoteIn: setNoteIn,
      renameGroupIn: renameGroupIn,
      setGroupColorIn: setGroupColorIn,
      setGroupSortIn: setGroupSortIn,
      sortOf: sortOf,
      isCollapsed: isCollapsed,
      toggleCollapsedIn: toggleCollapsedIn,
      setFavoriteIn: setFavoriteIn,
      togglePinIn: togglePinIn,
      withoutPinned: withoutPinned,
      removeGroupIn: removeGroupIn,
      moveGroupIn: moveGroupIn,
      moveSubgroupIn: moveSubgroupIn,
      pruneMoved: pruneMoved,
      hiddenSessionIds: hiddenSessionIds,
      hiddenCss: hiddenCss,
      hasTextSelection: hasTextSelection,
      findGroup: findGroup,
      workspaceOf: workspaceOf,
      workspaceTitle: workspaceTitle,
      workspaceChoices: workspaceChoices,
      sessionIdOfRowKey: sessionIdOfRowKey,
      droppableSessionId: droppableSessionId,
      dragSessionStore: dragSessionStore,
      NO_DRAG: NO_DRAG,
      buildSessionRows: buildSessionRows,
      sortSessionRows: sortSessionRows,
      arrangeSessionRows: arrangeSessionRows,
      createdFor: createdFor,
      compareNames: compareNames,
      rememberSeen: rememberSeen,
      pinnedIdsOf: pinnedIdsOf,
      pickerPlacement: pickerPlacement,
      anchorVisible: anchorVisible,
      samePlacement: samePlacement,
      loadState: loadState,
      saveState: saveState,
      STORAGE_STAMP_KEY: STORAGE_STAMP_KEY,
      HOST_STATE_PATH: HOST_STATE_PATH,
      HOST_SAVE_PATH: HOST_SAVE_PATH,
      PUSH_DELAY_MS: PUSH_DELAY_MS,
      localSavedAt: localSavedAt,
      saveCached: saveCached,
      hasData: hasData,
      syncPlan: syncPlan,
      mergeStates: mergeStates,
      syncStore: syncStore,
      sync: sync,
      bootstrapSync: bootstrapSync,
      pushNow: pushNow,
      installHostSync: installHostSync,
      groupsStore: groupsStore,
      overlayStore: overlayStore,
    }

    /**
     * @param {object} ctx - клиентский корневой контекст.
     */
    exports.apply = function (ctx) {
      var t = makeTranslator(ctx)
      services.ctx = ctx

      function withTranslate(component) {
        return function TranslatedComponent(props) {
          return component(Object.assign({}, props, { translate: t }))
        }
      }

      // Стили плагина и отдельный тег для правил скрытия строк.
      ctx.effect(function () {
        var tag = installStyles()
        return function () {
          if (tag !== null && tag.parentNode !== null) tag.parentNode.removeChild(tag)
        }
      }, 'podgroups: styles')

      ctx.effect(function () {
        var tag = rowStyleTag()
        return function () {
          if (tag !== null && tag.parentNode !== null) tag.parentNode.removeChild(tag)
        }
      }, 'podgroups: row style host')

      // Канал к хост-половине: документ на хосте — источник правды, кэш здесь
      // — только чтобы страница открывалась сразу и жила без хоста.
      ctx.effect(function () {
        return installHostSync()
      }, 'podgroups: host state')

      // Правила скрытия пересобираются на каждое изменение групп.
      ctx.effect(function () {
        return groupsStore.subscribe(applyRowRules)
      }, 'podgroups: hide rules')

      ctx.effect(function () {
        return installHalfClick()
      }, 'podgroups: half click')

      // «Что тащат» известно только в dragstart: панели это нужно для
      // подсветки карточек до того, как браузер отдаст payload.
      ctx.effect(function () {
        return installSessionDragTracking()
      }, 'podgroups: session drag')

      // Каталог воркспейсов и сессий — источник правды о членстве.
      ctx.inject(['sessions', 'workspaces'], function (child) {
        services.sessions = typeof child.get === 'function' ? child.get('sessions') : undefined
        services.workspaces = typeof child.get === 'function' ? child.get('workspaces') : undefined
        var workspaces = services.workspaces
        var list = workspaces === null || workspaces === undefined ? undefined : workspaces.list
        child.effect(function () {
          function refresh() {
            var snapshot = workspacesSnapshot()
            reconcileWorkspaces(snapshot)
            var open = overlayStore.get()
            if (open.workspaceId !== null && open.workspaceId !== undefined && !hasWorkspace(snapshot, open.workspaceId)) closeOverlay()
          }
          refresh()
          if (list === null || list === undefined || typeof list.subscribe !== 'function') return undefined
          var off = list.subscribe(refresh)
          return function () {
            if (typeof off === 'function') off()
          }
        }, 'podgroups: workspace membership')

        // Реестр первого появления: дата создания приходит только в списке
        // сессий, поэтому запоминаем момент, когда сессия в нём появилась.
        var sessions = services.sessions
        var sessionList = sessions === null || sessions === undefined ? undefined : sessions.list
        child.effect(function () {
          function refreshSeen() {
            rememberSessions(sessionsSnapshot())
            applyRowRules()
          }
          refreshSeen()
          if (sessionList === null || sessionList === undefined || typeof sessionList.subscribe !== 'function') return undefined
          var off = sessionList.subscribe(refreshSeen)
          return function () {
            if (typeof off === 'function') off()
          }
        }, 'podgroups: session seen')
      })

      // Записи слотов: кнопка в строке сессии и второй сайдбар.
      ctx.inject(['slots'], function (scope) {
        var slots = scope.slots
        scope.slots.inject('sidebar.workspaces.session.row.action', function () {
          return slots.register({
            name: 'sidebar.workspaces.session.row.action',
            id: 'podgroups-fav',
            order: 240,
          }, withTranslate(FavoriteButton))
        })
        scope.slots.inject('sidebar.workspaces.session.row.action', function () {
          return slots.register({
            name: 'sidebar.workspaces.session.row.action',
            id: 'podgroups-send',
            order: 250,
          }, withTranslate(SendToGroupButton))
        })
        scope.slots.inject('shell.overlay', function () {
          return slots.register({
            name: 'shell.overlay',
            id: 'podgroups-panel',
            order: 120,
          }, withTranslate(OverlayEntry))
        })
        scope.slots.inject('plugins.row.config', function () {
          return slots.register({
            name: 'plugins.row.config',
            key: ROW_KEY,
            order: 0,
          }, withTranslate(PodGroupsCard))
        })
      })

    }

    return module.exports
  },
})
