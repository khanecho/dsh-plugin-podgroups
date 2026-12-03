/**
 * Браузерная половина podgroups: формат бандла, регистрация записей слотов,
 * словари, нормализация кэша, синхронизация с документом на хосте (план
 * старта, миграция, объединение при конфликте, дебаунс) и ЧИСТАЯ логика
 * групп/членства, ради которой плагин и написан.
 *
 * Бандл грузится как в шелле — через `window.__ModuleLoader__.load` с
 * подменённым `require` (настоящий react/react-dom, заглушка реестра слотов).
 * Живая проверка DOM (перехват половины клика, второй сайдбар, поповер,
 * скрытие строк) — страница харнесса, см. README; здесь доказано всё, что
 * можно доказать без браузера.
 *
 * Запуск: node --test "test/*.test.js"
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import * as React from 'react'
import * as ReactDom from 'react-dom'
import * as ReactDomServer from 'react-dom/server'

const SOURCE = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const PACKAGE = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/** Окно, которое видит бандл: `window` — параметр фабрики, а не globalThis. */
const WINDOW = { __ModuleLoader__: null, innerWidth: 1200, innerHeight: 800 }
WINDOW.__ModuleLoader__ = { load: (definition) => { WINDOW.definition = definition } }

/** Загрузить бандл и вернуть его exports. */
function loadBundle(required = []) {
  let captured
  new Function('window', SOURCE)(WINDOW)
  captured = WINDOW.definition
  assert.ok(captured, 'бандл не вызвал window.__ModuleLoader__.load')
  const exports = captured.factory((name) => {
    required.push(name)
    if (name === 'react') return React
    if (name === 'react-dom') return ReactDom
    throw new Error(`неожиданный модуль: ${name}`)
  })
  return { exports, definition: captured }
}

const { exports: bundle, definition } = loadBundle()
const I = bundle.__internals

describe('формат бандла', () => {
  it('id равен имени пакета, а не короткому имени плагина', () => {
    assert.equal(definition.id, PACKAGE.name)
    assert.equal(definition.id, '@khanecho/dsh-plugin-podgroups')
    assert.equal(typeof definition.factory, 'function')
    assert.equal(PACKAGE.dsh.client.platform, 'web')
    assert.equal(PACKAGE.exports['./client'], './lib/client.js')
    assert.equal(PACKAGE.dsh.bundle.patch, './cordis.patch.yml')
    assert.ok(PACKAGE.files.includes('lib/client.js'))
  })

  it('inject — только slots, без жёсткой связи с сервисами', () => {
    assert.deepEqual(bundle.inject, ['slots'])
    assert.equal(typeof bundle.apply, 'function')
    assert.equal(bundle.name, 'podgroups')
  })

  it('запрашивает только react и react-dom', () => {
    const required = []
    loadBundle(required)
    assert.deepEqual([...new Set(required)].sort(), ['react', 'react-dom'])
  })
})

describe('словари', () => {
  it('английский и русский наборы ключей совпадают', () => {
    assert.deepEqual(Object.keys(I.EN).sort(), Object.keys(I.RU).sort())
  })

  it('все ключи, которые реально используются в коде, есть в словарях', () => {
    const keys = new Set()
    for (const match of SOURCE.matchAll(/(?<![A-Za-z])t\('([a-z][a-zA-Z.]*)'/g)) keys.add(match[1])
    const dictionary = new Set(Object.keys(I.EN))
    for (const key of keys) {
      // `sort.`/`time.` — динамические префиксы: `t('sort.' + mode)`, `t('time.' + unit)`.
      if (key === 'create' || key === 'group' || key === 'picker' || key === 'panel' || key === 'session' || key === 'row' || key === 'sort' || key === 'sort.' || key === 'time' || key === 'time.') continue
      assert.ok(dictionary.has(key), `нет ключа ${key}`)
    }
  })
})

describe('нормализация состояния', () => {
  it('битое, дубли и ссылки на удалённые группы отбрасываются', () => {
    const state = I.normalizeState({
      v: 1,
      workspaces: {
        w1: {
          groups: [
            { id: 'g1', name: ' Release ', color: '#57b26a' },
            { id: 'g1', name: 'dup', color: '#000000' },
            { id: '', name: 'no id' },
            { id: 'g2', name: '', color: 'not-a-color' },
          ],
          assignments: { s1: 'g1', s2: 'g2', s3: 'gone', s4: 'g1', '': 'g1' },
        },
        w2: 'not-an-object',
      },
    })
    assert.deepEqual(state.workspaces.w1.groups, [
      { id: 'g1', name: 'Release', color: '#57b26a', children: [], chatsAt: 0 },
      { id: 'g2', name: 'Group', color: null, children: [], chatsAt: 0 },
    ])
    assert.deepEqual(state.workspaces.w1.assignments, { s1: 'g1', s2: 'g2', s4: 'g1' })
    assert.equal(state.workspaces.w2, undefined)
  })

  it('не-объект и отсутствие поля workspaces дают пустое состояние', () => {
    assert.deepEqual(I.normalizeState(null), I.emptyState())
    assert.deepEqual(I.normalizeState('x'), I.emptyState())
    assert.deepEqual(I.normalizeState({ workspaces: null }), I.emptyState())
  })
})

describe('fuzzy-фильтр', () => {
  it('подпоследовательность находится, посторонняя строка — нет', () => {
    assert.ok(I.fuzzyScore('rel', 'Release 1.2') > 0)
    assert.equal(I.fuzzyScore('xyz', 'Release 1.2'), 0)
    assert.equal(I.fuzzyScore('', 'anything'), 1)
  })

  it('непрерывное совпадение и начало строки ценятся выше', () => {
    assert.ok(I.fuzzyScore('rel', 'Release') > I.fuzzyScore('rel', 'Bu-rel-ease'))
  })

  it('пустой фильтр сохраняет порядок, совпадения сортируются по оценке', () => {
    const groups = [
      { id: 'a', name: 'Infra' },
      { id: 'b', name: 'Release 1.2' },
      { id: 'c', name: 'Rel notes' },
    ]
    assert.deepEqual(I.filterGroups(groups, '').map((g) => g.id), ['a', 'b', 'c'])
    const found = I.filterGroups(groups, 'rel').map((g) => g.id)
    assert.deepEqual(found.slice().sort(), ['b', 'c'])
    assert.deepEqual(I.filterGroups(groups, 'zzz'), [])
  })
})

describe('операции над группами', () => {
  const empty = I.emptyState()
  const withGroup = I.addGroup(empty, 'w1', { id: 'g1', name: 'Release', color: '#57b26a' })

  it('addGroup не трогает исходное состояние', () => {
    assert.equal(empty.workspaces.w1, undefined)
    assert.equal(withGroup.workspaces.w1.groups.length, 1)
  })

  it('assignToGroup назначает только существующей группе', () => {
    const assigned = I.assignToGroup(withGroup, 'w1', 's1', 'g1')
    assert.deepEqual(assigned.workspaces.w1.assignments, { s1: 'g1' })
    const noop = I.assignToGroup(withGroup, 'w1', 's1', 'missing')
    assert.equal(noop, withGroup)
  })

  it('clearAssignment снимает назначение', () => {
    const assigned = I.assignToGroup(withGroup, 'w1', 's1', 'g1')
    const cleared = I.clearAssignment(assigned, 'w1', 's1')
    assert.deepEqual(cleared.workspaces.w1.assignments, {})
  })

  it('renameGroupIn и setGroupColorIn меняют только свою группу', () => {
    const two = I.addGroup(withGroup, 'w1', { id: 'g2', name: 'Infra', color: null })
    const renamed = I.renameGroupIn(two, 'w1', 'g1', 'Release 2.0')
    assert.deepEqual(renamed.workspaces.w1.groups.map((g) => g.name), ['Release 2.0', 'Infra'])
    const painted = I.setGroupColorIn(renamed, 'w1', 'g2', '#e06666')
    assert.deepEqual(painted.workspaces.w1.groups.map((g) => g.color), ['#57b26a', '#e06666'])
    const unpainted = I.setGroupColorIn(painted, 'w1', 'g2', 'bad')
    assert.equal(unpainted.workspaces.w1.groups[1].color, null)
  })

  it('removeGroupIn возвращает её сессии в обычный вид', () => {
    const assigned = I.assignToGroup(withGroup, 'w1', 's1', 'g1')
    const removed = I.removeGroupIn(assigned, 'w1', 'g1')
    assert.deepEqual(removed.workspaces.w1.groups, [])
    assert.deepEqual(removed.workspaces.w1.assignments, {})
  })

  it('moveGroupIn переставляет без потери групп', () => {
    const three = ['a', 'b', 'c'].reduce((state, id) => I.addGroup(state, 'w', { id: id, name: id, color: null }), empty)
    assert.deepEqual(I.moveGroupIn(three, 'w', 'c', 0).workspaces.w.groups.map((g) => g.id), ['c', 'a', 'b'])
    assert.deepEqual(I.moveGroupIn(three, 'w', 'a', 3).workspaces.w.groups.map((g) => g.id), ['b', 'c', 'a'])
    assert.equal(I.moveGroupIn(three, 'w', 'a', 0), three)
    assert.equal(I.moveGroupIn(three, 'w', 'missing', 2), three)
  })
})

describe('членство и скрытие строк', () => {
  function fixture() {
    let state = I.emptyState()
    state = I.addGroup(state, 'w1', { id: 'g1', name: 'Release', color: null })
    state = I.addGroup(state, 'w2', { id: 'g2', name: 'Infra', color: null })
    state = I.assignToGroup(state, 'w1', 's1', 'g1')
    state = I.assignToGroup(state, 'w2', 's2', 'g2')
    return state
  }
  const items = [
    { workspaceId: 'w1', sessionIds: ['s1', 's3'] },
    { workspaceId: 'w2', sessionIds: ['s2'] },
  ]

  it('прячет только назначенные сессии своего воркспейса', () => {
    assert.deepEqual(I.hiddenSessionIds(fixture(), items).sort(), ['s1', 's2'])
    assert.deepEqual(I.hiddenCss(['s1']), '[role="treeitem"][data-row-key="session:s1"]{display:none!important}')
  })

  it('уехавшая в другой воркспейс сессия не прячется', () => {
    const moved = [
      { workspaceId: 'w1', sessionIds: ['s3'] },
      { workspaceId: 'w2', sessionIds: ['s1', 's2'] },
    ]
    assert.deepEqual(I.hiddenSessionIds(fixture(), moved), ['s2'])
  })

  it('pruneMoved снимает назначение уехавшей сессии и не трогает остальные', () => {
    const moved = [
      { workspaceId: 'w1', sessionIds: ['s3'] },
      { workspaceId: 'w2', sessionIds: ['s1', 's2'] },
    ]
    const pruned = I.pruneMoved(fixture(), moved)
    assert.deepEqual(pruned.workspaces.w1.assignments, {})
    assert.deepEqual(pruned.workspaces.w2.assignments, { s2: 'g2' })
    const stable = fixture()
    assert.equal(I.pruneMoved(stable, items), stable)
    assert.equal(I.pruneMoved(stable, null), stable)
  })

  it('без snapshot воркспейсов прячутся все валидные назначения', () => {
    assert.deepEqual(I.hiddenSessionIds(fixture(), null).sort(), ['s1', 's2'])
  })
})

describe('строки сессий группы', () => {
  function fixture() {
    let state = I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'G', color: null })
    for (const id of ['a', 'b', 'c', 'd']) state = I.assignToGroup(state, 'w', id, 'g')
    return state
  }

  it('blank-сессии отбрасываются, порядок по умолчанию — updatedAt', () => {
    const entry = fixture().workspaces.w
    const snapshot = {
      byId: {
        a: { title: ' A ', updatedAt: 10 },
        b: { title: '', updatedAt: 30 },
        c: { title: 'C', updatedAt: 20 },
      },
    }
    const rows = I.buildSessionRows(entry, 'g', ['a', 'b', 'c', 'd'], snapshot, {}, 'updated')
    assert.deepEqual(rows.map((row) => row.id), ['b', 'c', 'a'])
    assert.equal(rows[0].title, 'b')
  })

  it('пустой title берёт displayTitle, и только потом id', () => {
    const entry = { groups: [{ id: 'g', name: 'G', color: null }], assignments: { a: 'g', b: 'g' }, favorites: [], pinned: {} }
    const rows = I.buildSessionRows(entry, 'g', ['a', 'b'], {
      byId: {
        a: { title: '', displayTitle: 'Сохранённое имя', updatedAt: 2 },
        b: { title: '', displayTitle: '', updatedAt: 1 },
      },
    }, {}, 'updated')
    assert.deepEqual(rows.map((row) => row.title), ['Сохранённое имя', 'b'])
  })

  it('отсутствующий snapshot не роняет список', () => {
    const entry = fixture().workspaces.w
    assert.deepEqual(I.buildSessionRows(entry, 'g', ['a'], null, {}, 'updated'), [])
  })

  it('порядок: по дате создания (реестр), по имени — без учёта регистра и чисел', () => {
    const entry = fixture().workspaces.w
    const snapshot = {
      byId: {
        a: { title: 'Session 10', updatedAt: 100 },
        b: { title: 'session 2', updatedAt: 90 },
        c: { title: 'Alpha', updatedAt: 80 },
      },
    }
    const byCreated = I.buildSessionRows(entry, 'g', ['a', 'b', 'c'], snapshot, { a: 5, b: 50, c: 9 }, 'created')
    assert.deepEqual(byCreated.map((row) => row.id), ['b', 'c', 'a'])
    const byName = I.buildSessionRows(entry, 'g', ['a', 'b', 'c'], snapshot, {}, 'name')
    assert.deepEqual(byName.map((row) => row.id), ['c', 'b', 'a'])
  })

  it('закреплённые всегда сверху, порядок внутри блоков — выбранный', () => {
    const state = I.togglePinIn(fixture(), 'w', 'g', 'a')
    const entry = state.workspaces.w
    const snapshot = {
      byId: {
        a: { title: 'Zulu', updatedAt: 10 },
        b: { title: 'Beta', updatedAt: 30 },
        c: { title: 'Alpha', updatedAt: 20 },
      },
    }
    const rows = I.buildSessionRows(entry, 'g', ['a', 'b', 'c'], snapshot, {}, 'name')
    assert.deepEqual(rows.map((row) => row.id), ['a', 'c', 'b'])
    assert.deepEqual(rows.map((row) => row.pinned), [true, false, false])
  })

  it('избранное показывает свои сессии и не пересекается с группами', () => {
    let state = I.setFavoriteIn(fixture(), 'w', 'a', true)
    state = I.setFavoriteIn(state, 'w', 'b', true)
    const entry = state.workspaces.w
    const snapshot = {
      byId: {
        a: { title: 'A', updatedAt: 10 },
        b: { title: 'B', updatedAt: 30 },
        c: { title: 'C', updatedAt: 20 },
      },
    }
    const favorites = I.buildSessionRows(entry, I.FAV_KEY, ['a', 'b', 'c'], snapshot, {}, 'updated')
    assert.deepEqual(favorites.map((row) => row.id), ['b', 'a'])
    assert.deepEqual(favorites.map((row) => row.pinned), [false, false])
    const group = I.buildSessionRows(entry, 'g', ['a', 'b', 'c'], snapshot, {}, 'updated')
    assert.deepEqual(group.map((row) => row.id), ['c'])
  })
})

describe('избранное и закрепления', () => {
  const withGroup = () => I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'G' })

  it('звезда добавляет в избранное и снимается повторно', () => {
    const starred = I.setFavoriteIn(withGroup(), 'w', 's1', true)
    assert.deepEqual(starred.workspaces.w.favorites, ['s1'])
    assert.deepEqual(I.setFavoriteIn(starred, 'w', 's1', false).workspaces.w.favorites, [])
  })

  it('избранное и группа взаимоисключающие в обе стороны', () => {
    const assigned = I.assignToGroup(withGroup(), 'w', 's1', 'g')
    const starred = I.setFavoriteIn(assigned, 'w', 's1', true)
    assert.deepEqual(starred.workspaces.w.assignments, {})
    const back = I.assignToGroup(starred, 'w', 's1', 'g')
    assert.deepEqual(back.workspaces.w.favorites, [])
  })

  it('pin ставится и снимается только участнику своей группы', () => {
    const assigned = I.assignToGroup(withGroup(), 'w', 's1', 'g')
    const pinned = I.togglePinIn(assigned, 'w', 'g', 's1')
    assert.deepEqual(pinned.workspaces.w.pinned.g, ['s1'])
    assert.equal(I.togglePinIn(pinned, 'w', 'g', 's1').workspaces.w.pinned.g, undefined)
    assert.equal(I.togglePinIn(assigned, 'w', 'g', 'stranger'), assigned)
  })

  it('pin живёт в группе: перенос в другую группу его снимает', () => {
    const pinned = I.togglePinIn(I.assignToGroup(withGroup(), 'w', 's1', 'g'), 'w', 'g', 's1')
    const two = I.addGroup(pinned, 'w', { id: 'g2', name: 'G2' })
    const moved = I.assignToGroup(two, 'w', 's1', 'g2')
    assert.equal(moved.workspaces.w.pinned.g, undefined)
    assert.equal(I.pinnedIdsOf(moved.workspaces.w, 'g2').length, 0)
  })

  it('pin работает и в избранном, а звезда снимает его', () => {
    const starred = I.setFavoriteIn(withGroup(), 'w', 's1', true)
    const pinned = I.togglePinIn(starred, 'w', I.FAV_KEY, 's1')
    assert.deepEqual(pinned.workspaces.w.pinned[I.FAV_KEY], ['s1'])
    assert.equal(I.setFavoriteIn(pinned, 'w', 's1', false).workspaces.w.pinned[I.FAV_KEY], undefined)
  })

  it('удаление группы уносит и её закрепления', () => {
    const pinned = I.togglePinIn(I.assignToGroup(withGroup(), 'w', 's1', 'g'), 'w', 'g', 's1')
    assert.deepEqual(I.removeGroupIn(pinned, 'w', 'g').workspaces.w.pinned, {})
  })

  it('избранное прячет сессии из обычного списка, но не пустые болванки', () => {
    const state = I.setFavoriteIn(I.emptyState(), 'w1', 's1', true)
    const items = [{ workspaceId: 'w1', sessionIds: ['s1', 's2'] }]
    assert.deepEqual(I.hiddenSessionIds(state, items), ['s1'])
    assert.deepEqual(I.hiddenSessionIds(state, items, new Set(['s1'])), [])
  })

  it('уехавшая в другой воркспейс сессия выпадает и из избранного, и из pin', () => {
    let state = I.setFavoriteIn(I.emptyState(), 'w1', 's1', true)
    state = I.togglePinIn(state, 'w1', I.FAV_KEY, 's1')
    const pruned = I.pruneMoved(state, [{ workspaceId: 'w2', sessionIds: ['s1'] }])
    assert.deepEqual(pruned.workspaces.w1.favorites, [])
    assert.deepEqual(pruned.workspaces.w1.pinned, {})
  })

  it('нормализация отбрасывает мусор в избранном и закреплениях', () => {
    const state = I.normalizeState({
      workspaces: {
        w: {
          groups: [{ id: 'g', name: 'G' }],
          assignments: { s1: 'g' },
          favorites: ['s1', 's2', 's2', 7, ''],
          pinned: { g: ['s1', 's2', 's1'], gone: ['s1'], [I.FAV_KEY]: ['s2'] },
        },
      },
    })
    assert.deepEqual(state.workspaces.w.favorites, ['s2'])
    assert.deepEqual(state.workspaces.w.pinned, { g: ['s1'], [I.FAV_KEY]: ['s2'] })
  })
})

describe('заметки к сессиям', () => {
  const fixture = () => I.assignToGroup(I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'G' }), 'w', 's1', 'g')

  it('заметка пишется, правится и снимается пустым текстом', () => {
    const withNote = I.setNoteIn(fixture(), 'w', 's1', '  проверить лог  ')
    assert.deepEqual(withNote.workspaces.w.notes, { s1: 'проверить лог' })
    const edited = I.setNoteIn(withNote, 'w', 's1', 'другой текст')
    assert.deepEqual(edited.workspaces.w.notes, { s1: 'другой текст' })
    assert.deepEqual(I.setNoteIn(edited, 'w', 's1', '   ').workspaces.w.notes, {})
  })

  it('тот же текст и пустая правка без изменения — тот же state', () => {
    const state = fixture()
    const withNote = I.setNoteIn(state, 'w', 's1', 'x')
    assert.equal(I.setNoteIn(withNote, 'w', 's1', ' x '), withNote)
    assert.equal(I.setNoteIn(state, 'w', 's1', '  '), state)
    assert.equal(I.setNoteIn(state, 'w', 'nope', 'x'), state, 'сессия вне группы')
    assert.equal(I.setNoteIn(state, 'nope', 's1', 'x'), state)
  })

  it('внутренние переводы строк сохраняются, края — обрезаются', () => {
    assert.equal(I.normalizeNoteText('  a\r\nb  '), 'a\nb')
    assert.equal(I.normalizeNoteText(null), '')
    assert.equal(I.normalizeNoteText(42), '')
  })

  it('нормализация: заметки только у назначенных сессий и только непустые', () => {
    const state = I.normalizeState({
      workspaces: {
        w: {
          groups: [{ id: 'g', name: 'G' }],
          assignments: { s1: 'g', s2: 'g' },
          notes: { s1: '  про релиз  ', s2: '   ', gone: 'x', s3: 'не назначена', 7: 'мусор' },
        },
      },
    })
    assert.deepEqual(state.workspaces.w.notes, { s1: 'про релиз' })
    const empty = I.normalizeState({ workspaces: { w: { groups: [] } } })
    assert.deepEqual(empty.workspaces.w.notes, {})
  })

  it('заметка переживает операции с узлами и соседями', () => {
    const withNote = I.setNoteIn(fixture(), 'w', 's1', 'текст')
    assert.equal(I.renameNodeIn(withNote, 'w', 'g', 'Release').workspaces.w.notes.s1, 'текст')
    assert.equal(I.setNodeColorIn(withNote, 'w', 'g', '#57b26a').workspaces.w.notes.s1, 'текст')
    assert.equal(I.addSubgroupIn(withNote, 'w', 'g', { id: 'sub', name: 'Sub' }).workspaces.w.notes.s1, 'текст')
    assert.equal(I.moveGroupIn(withNote, 'w', 'g', 1).workspaces.w.notes.s1, 'текст')
    const other = I.setNoteIn(I.assignToGroup(I.addGroup(withNote, 'w', { id: 'g2', name: 'G2' }), 'w', 's2', 'g'), 'w', 's2', 'вторая')
    assert.deepEqual(other.workspaces.w.notes, { s1: 'текст', s2: 'вторая' })
    assert.equal(I.togglePinIn(other, 'w', 'g', 's2').workspaces.w.notes.s2, 'вторая')
  })

  it('перенос в другую группу заметку сохраняет, уход из группы — снимает', () => {
    const withNote = I.setNoteIn(fixture(), 'w', 's1', 'текст')
    const two = I.addGroup(withNote, 'w', { id: 'g2', name: 'G2' })
    assert.equal(I.assignToGroup(two, 'w', 's1', 'g2').workspaces.w.notes.s1, 'текст')
    assert.deepEqual(I.clearAssignment(two, 'w', 's1').workspaces.w.notes, {})
    assert.deepEqual(I.setFavoriteIn(two, 'w', 's1', true).workspaces.w.notes, {})
  })

  it('удаление узла уносит заметки вернувшихся сессий и бережёт чужие', () => {
    const two = I.addGroup(I.setNoteIn(fixture(), 'w', 's1', 'текст'), 'w', { id: 'g2', name: 'G2' })
    const both = I.setNoteIn(I.assignToGroup(two, 'w', 's2', 'g2'), 'w', 's2', 'другая')
    const removed = I.removeNodeIn(both, 'w', 'g')
    assert.deepEqual(removed.workspaces.w.assignments, { s2: 'g2' })
    assert.deepEqual(removed.workspaces.w.notes, { s2: 'другая' })
  })

  it('уехавшая в другой воркспейс сессия теряет заметку вместе с назначением', () => {
    const withNote = I.setNoteIn(fixture(), 'w', 's1', 'текст')
    assert.equal(withNote.workspaces.w.notes.s1, 'текст')
    const pruned = I.pruneMoved(withNote, [{ workspaceId: 'w2', sessionIds: ['s1'] }])
    assert.deepEqual(pruned.workspaces.w.assignments, {})
    assert.deepEqual(pruned.workspaces.w.notes, {})
  })

  it('строки сессий несут заметку, избранное — пусто', () => {
    const entry = I.setNoteIn(fixture(), 'w', 's1', 'текст').workspaces.w
    const snapshot = { byId: { s1: { title: 'S', updatedAt: 1 } } }
    assert.equal(I.buildSessionRows(entry, 'g', ['s1'], snapshot, {}, 'updated')[0].note, 'текст')
    const favorites = Object.assign({}, entry, { favorites: ['s9'], assignments: {} })
    const row = I.buildSessionRows(favorites, I.FAV_KEY, ['s9'], { byId: { s9: { title: 'F', updatedAt: 1 } } }, {}, 'updated')[0]
    assert.equal(row.note, '')
  })

  it('noteOf читает текущий текст и не падает на чужом воркспейсе', () => {
    const withNote = I.setNoteIn(fixture(), 'w', 's1', 'текст')
    assert.equal(I.noteOf(withNote, 'w', 's1'), 'текст')
    assert.equal(I.noteOf(withNote, 'w', 'nope'), '')
    assert.equal(I.noteOf(withNote, 'other', 's1'), '')
  })
})

describe('порядок группы', () => {
  const withGroup = () => I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'G' })

  it('порядок свой у каждой группы, по умолчанию — updated', () => {
    const two = I.addGroup(withGroup(), 'w', { id: 'g2', name: 'G2' })
    const sorted = I.setGroupSortIn(two, 'w', 'g', 'name')
    assert.equal(I.sortOf(sorted, 'w', 'g'), 'name')
    assert.equal(I.sortOf(sorted, 'w', 'g2'), 'updated')
    assert.equal(I.setGroupSortIn(two, 'w', 'g', 'nope'), two)
  })

  it('мусор и чужие группы в карте порядков отбрасываются', () => {
    const state = I.normalizeState({
      workspaces: { w: { groups: [{ id: 'g', name: 'G' }], assignments: {} } },
      sorts: {
        'w\u0000g': 'name',
        'w\u0000gone': 'created',
        'x\u0000g': 'name',
        broken: 'name',
        'w\u0000g2': 7,
      },
    })
    assert.deepEqual(state.sorts, { 'w\u0000g': 'name' })
  })
})

describe('дата создания и реестр первого появления', () => {
  it('createdFor: поле ядра, реестр, затем updatedAt', () => {
    assert.equal(I.createdFor({ createdAt: 9, updatedAt: 7 }, 'a', { a: 3 }), 9)
    assert.equal(I.createdFor({ updatedAt: 7 }, 'a', { a: 3 }), 3)
    assert.equal(I.createdFor({ updatedAt: 7 }, 'a', {}), 7)
    assert.equal(I.createdFor(undefined, 'a', {}), 0)
  })

  it('rememberSeen пишет только новые сессии и выбрасывает исчезнувшие id', () => {
    const state = I.rememberSeen(I.emptyState(), { byId: { a: { updatedAt: 111 }, b: { createdAt: 222, updatedAt: 999 } } }, 0)
    assert.deepEqual(state.seen, { a: 111, b: 222 })
    // тот же набор — тот же объект; исчезнувший id выбрасывается
    assert.equal(I.rememberSeen(state, { byId: { a: { updatedAt: 5 }, b: { updatedAt: 6 } } }, 0), state)
    assert.deepEqual(I.rememberSeen(state, { byId: { b: { updatedAt: 1 } } }, 0).seen, { b: 222 })
  })

  it('старые сессии не записываются, свежие — записываются', () => {
    const snapshot = { byId: { old: { updatedAt: 5000 }, fresh: { updatedAt: 1000000 } } }
    const state = I.rememberSeen(I.emptyState(), snapshot, 1000000)
    assert.deepEqual(state.seen, { fresh: 1000000 })
  })

  it('пустой или отсутствующий snapshot реестр не чистит', () => {
    const state = I.rememberSeen(I.emptyState(), { byId: { a: { updatedAt: 1 } } }, 0)
    assert.equal(I.rememberSeen(state, { byId: {} }, 0), state)
    assert.equal(I.rememberSeen(state, null), state)
  })
})

describe('геометрия поповера', () => {
  function withWindow(width, height, fn) {
    const before = [WINDOW.innerWidth, WINDOW.innerHeight]
    WINDOW.innerWidth = width
    WINDOW.innerHeight = height
    try { return fn() } finally {
      WINDOW.innerWidth = before[0]
      WINDOW.innerHeight = before[1]
    }
  }

  it('снизу, прижатым к правому краю кнопки и в пределах окна', () => {
    withWindow(1200, 800, () => {
      const placement = I.pickerPlacement({ left: 900, right: 940, top: 100, bottom: 120 })
      assert.equal(placement.top, 126)
      assert.equal(placement.left, 940 - placement.width)
      assert.ok(placement.left >= 8)
    })
  })

  it('если снизу мало места — открывается вверх', () => {
    withWindow(1200, 600, () => {
      const placement = I.pickerPlacement({ left: 100, right: 130, top: 540, bottom: 560 })
      assert.equal(placement.top, undefined)
      assert.equal(placement.bottom, 600 - 540 + 6)
    })
  })

  it('измеренная высота: поповер не вылезает за низ окна', () => {
    withWindow(1200, 600, () => {
      const placement = I.pickerPlacement({ left: 900, right: 940, top: 400, bottom: 424 }, 120)
      assert.equal(placement.top, 430)
      assert.equal(placement.bottom, undefined)
    })
  })

  it('длинный список при нехватке места сверху ограничивается maxHeight', () => {
    withWindow(1200, 600, () => {
      const placement = I.pickerPlacement({ left: 900, right: 940, top: 300, bottom: 324 }, 500)
      assert.equal(placement.top, undefined)
      assert.ok(placement.maxHeight >= 120)
      assert.ok(placement.maxHeight <= 300)
    })
  })

  it('якорь вне окна — повод закрыть поповер, нулевой прямоугольник — нет', () => {
    assert.equal(I.anchorVisible({ left: 10, right: 30, top: 10, bottom: 30 }, 1200, 800), true)
    assert.equal(I.anchorVisible({ left: 10, right: 30, top: -40, bottom: -8 }, 1200, 800), false)
    assert.equal(I.anchorVisible({ left: 10, right: 30, top: 810, bottom: 842 }, 1200, 800), false)
    assert.equal(I.anchorVisible({ left: 0, right: 0, top: 0, bottom: 0 }, 1200, 800), true)
  })

  it('одинаковое положение не вызывает лишнюю перерисовку', () => {
    const a = { left: 8, top: 100, width: 268 }
    assert.equal(I.samePlacement(a, { left: 8, top: 100, width: 268 }), true)
    assert.equal(I.samePlacement(a, { left: 8, top: 101, width: 268 }), false)
    assert.equal(I.samePlacement(null, null), true)
  })

  it('узкое окно не выносит поповер за левый край', () => {
    withWindow(300, 800, () => {
      const placement = I.pickerPlacement({ left: 260, right: 290, top: 10, bottom: 30 })
      assert.ok(placement.left >= 8)
      assert.ok(placement.width <= 276)
    })
  })
})

describe('поповер не мигает', () => {
  it('фокус в поле фильтра ставится без прокрутки, автофокуса нет', () => {
    const start = SOURCE.indexOf('function SendToGroupButton')
    const end = SOURCE.indexOf('function OverlayEntry', start)
    const picker = SOURCE.slice(start, end)
    assert.match(picker, /focus\(\{ preventScroll: true \}\)/)
    assert.doesNotMatch(picker, /\bautoFocus:/)
  })

  it('scroll и resize пересчитывают положение, а не закрывают поповер', () => {
    const start = SOURCE.indexOf('function onScroll')
    assert.ok(start > 0)
    const end = SOURCE.indexOf('window.addEventListener(\'resize\'', start)
    const handler = SOURCE.slice(start, end)
    assert.doesNotMatch(handler, /closePicker/)
    assert.match(handler, /schedule\(\)/)
  })

  it('закрытие по прокрутке — только когда якорь уехал за край окна', () => {
    const start = SOURCE.indexOf('function reposition')
    const end = SOURCE.indexOf('function schedule', start)
    const body = SOURCE.slice(start, end)
    assert.match(body, /anchorVisible\(/)
    assert.match(body, /closePicker\(\)/)
  })

  it('клик из портала не всплывает в строку сессии', () => {
    assert.match(SOURCE, /onClick: function \(event\) \{ event\.stopPropagation\(\) \}/)
  })
})

/**
 * Поддельный клиентский контекст: записывает дырки слотов и регистрации,
 * отдаёт сервисы через `get`, как это делает cordis.
 */
function fakeCtx(services = {}) {
  const registrations = []
  const holes = []
  const effects = []
  const slots = {
    inject(hole, callback) { holes.push(hole); return callback() },
    register(definition, component) { registrations.push({ definition, component }); return () => {} },
  }
  const ctx = {
    slots,
    get(name) { return name === 'slots' ? slots : services[name] },
    inject(names, callback) {
      if (names.every((key) => services[key] !== undefined || key === 'slots')) callback(ctx)
      return () => {}
    },
    effect(factory, label) { effects.push(label); if (typeof factory === 'function') factory(); return () => {} },
  }
  return { ctx, registrations, holes, effects }
}

describe('карточка настроек в менеджере плагинов', () => {
  it('регистрируется в plugins.row.config под точным ключом строки', () => {
    const { ctx, registrations, holes } = fakeCtx()
    bundle.apply(ctx)
    assert.ok(holes.includes('plugins.row.config'))
    const card = registrations.find((entry) => entry.definition.name === 'plugins.row.config')
    assert.ok(card, 'карточка не зарегистрирована')
    assert.equal(card.definition.key, '@khanecho/dsh-plugin-podgroups#podgroups')
    assert.equal(card.definition.key, I.ROW_KEY)
    assert.equal(card.definition.order, 0)
    assert.equal(typeof card.component, 'function')
  })

  it('apply не расширяет inject и не требует новых модулей', () => {
    const required = []
    const { exports: fresh } = loadBundle(required)
    assert.deepEqual(fresh.inject, ['slots'])
    assert.deepEqual([...new Set(required)].sort(), ['react', 'react-dom'])
  })

  it('summary — одна строка без органов управления, page — ползунок', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const { ctx, registrations } = fakeCtx()
    bundle.apply(ctx)
    const card = registrations.find((entry) => entry.definition.name === 'plugins.row.config')
    const summary = renderToStaticMarkup(React.createElement(card.component, { view: 'summary' }))
    assert.match(summary, /Groups panel/)
    assert.doesNotMatch(summary, /<input/)
    assert.doesNotMatch(summary, /<button/)
    const page = renderToStaticMarkup(React.createElement(card.component, { view: 'page' }))
    assert.match(page, /<input[^>]*type="range"/)
    assert.match(page, /min="30"/)
    assert.match(page, /max="100"/)
    assert.match(page, /<button/)
  })

  it('страница работает без form: настройки живут в localStorage', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const { ctx, registrations } = fakeCtx()
    bundle.apply(ctx)
    const card = registrations.find((entry) => entry.definition.name === 'plugins.row.config')
    assert.doesNotThrow(() => renderToStaticMarkup(React.createElement(card.component, { view: 'page', form: undefined })))
  })
})

describe('непрозрачность второго сайдбара', () => {
  const reset = () => I.groupsStore.set(I.emptyState())

  it('настройка по умолчанию — сплошная панель, старый формат читается', () => {
    assert.equal(I.emptyState().settings.sidebarOpacity, 1)
    assert.equal(I.normalizeState({ workspaces: {} }).settings.sidebarOpacity, 1)
    const legacy = I.normalizeState({ v: 1, workspaces: { w1: { groups: [], assignments: {} } } })
    assert.deepEqual(legacy.settings, { sidebarOpacity: 1 })
  })

  it('мусор и выход за границы прижимаются к 0.3…1', () => {
    assert.equal(I.normalizeState({ settings: { sidebarOpacity: 'nope' } }).settings.sidebarOpacity, 1)
    assert.equal(I.normalizeState({ settings: { sidebarOpacity: 0.1 } }).settings.sidebarOpacity, 0.3)
    assert.equal(I.normalizeState({ settings: { sidebarOpacity: 7 } }).settings.sidebarOpacity, 1)
    assert.equal(I.normalizeState({ settings: { sidebarOpacity: 0.55 } }).settings.sidebarOpacity, 0.55)
    assert.equal(I.normalizeState({ settings: null }).settings.sidebarOpacity, 1)
  })

  it('сеттер прижимает значение и сохраняет его', () => {
    reset()
    const writes = []
    const original = globalThis.localStorage
    // Кэш пишется двумя ключами (состояние + отметка времени снимка),
    // поэтому считаем только записи состояния.
    globalThis.localStorage = {
      getItem: () => null,
      setItem: (key, value) => { if (key === I.STORAGE_KEY) writes.push([key, value]) },
    }
    try {
      I.setSidebarOpacity(0.05)
      assert.equal(I.settingsOf(I.groupsStore.get()).sidebarOpacity, 0.3)
      I.setSidebarOpacity(9)
      assert.equal(I.settingsOf(I.groupsStore.get()).sidebarOpacity, 1)
      I.setSidebarOpacity(0.65)
      assert.equal(I.settingsOf(I.groupsStore.get()).sidebarOpacity, 0.65)
      I.setSidebarOpacity('nonsense')
      assert.equal(I.settingsOf(I.groupsStore.get()).sidebarOpacity, 0.65)
      assert.equal(writes.length, 3)
      assert.equal(JSON.parse(writes[2][1]).settings.sidebarOpacity, 0.65)
    } finally {
      globalThis.localStorage = original
      reset()
    }
  })

  it('правки групп не теряют настройки', () => {
    const state = I.normalizeState({
      workspaces: { w1: { groups: [{ id: 'g1', name: 'One' }], assignments: { s1: 'g1' } } },
      settings: { sidebarOpacity: 0.5 },
    })
    const added = I.addGroup(state, 'w1', { id: 'g2', name: 'Two' })
    assert.equal(added.settings.sidebarOpacity, 0.5)
    const renamed = I.renameGroupIn(state, 'w1', 'g1', 'Renamed')
    assert.equal(renamed.settings.sidebarOpacity, 0.5)
    const moved = I.pruneMoved(state, [{ workspaceId: 'w2', sessionIds: ['s1'] }])
    assert.equal(moved.settings.sidebarOpacity, 0.5)
    assert.equal(moved.workspaces.w1.assignments.s1, undefined)
  })

  it('фон панели: 100% — сплошной слой темы поверх опаковой подложки', () => {
    // Токены темы полупрозрачные (sidebar-fill rgba(…,.28), bg-base rgba(…,.62)),
    // поэтому «просто токен» давал просвечивающий чат. Подложка — bg-layer-1.
    const solid = I.panelBackground(1)
    assert.match(solid, /^linear-gradient\(var\(--dsw-specific-sidebar-fill,transparent\),var\(--dsw-specific-sidebar-fill,transparent\)\),/)
    assert.match(solid, /var\(--dsw-alias-bg-layer-1,#181e1f\)$/)
    // Прозрачности нет ни в одном слое: только тема-цвет и опаковая подложка.
    assert.doesNotMatch(solid, /color-mix/)
    assert.doesNotMatch(solid, /%, transparent/)
    // 1 — верхняя граница: даже 0.999 и мусор выше не делают её прозрачной.
    assert.equal(I.panelBackground(7), solid)
    assert.equal(I.opacityPercent(0.5), 50)
  })

  it('меньше 100%: процент применяется к обоим слоям, иначе слайдер почти бинарный', () => {
    const half = I.panelBackground(0.5)
    assert.match(half, /color-mix\(in srgb, var\(--dsw-specific-sidebar-fill,transparent\) 50%, transparent\)/)
    assert.match(half, /color-mix\(in srgb, var\(--dsw-alias-bg-layer-1,#181e1f\) 50%, transparent\)/)
    // Нижняя граница — те же 30%, что и у настройки.
    assert.match(I.panelBackground(0.2), / 30%, transparent/)
    assert.match(I.panelBackground(0.2), /var\(--dsw-alias-bg-layer-1,#181e1f\) 30%, transparent/)
  })

  it('панель: data-translucent только при прозрачности меньше 100%', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const one = { items: [{ workspaceId: 'w1', title: 'Плагины', sessionIds: [] }] }
    const workspaces = { list: { getSnapshot: () => one, subscribe: () => () => {} } }
    const sessions = { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} } }
    const { ctx, registrations } = fakeCtx({ workspaces, sessions })
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')

    function render(opacity) {
      I.groupsStore.set(I.normalizeState({ settings: { sidebarOpacity: opacity } }))
      I.overlayStore.set({ workspaceId: 'w1' })
      try {
        return renderToStaticMarkup(React.createElement(overlay.component, {}))
      } finally {
        I.overlayStore.set({ workspaceId: null })
      }
    }

    try {
      const solid = render(1)
      assert.match(solid, /data-opacity="100"/)
      assert.match(solid, /data-translucent="false"/)
      assert.match(solid, /background:linear-gradient\(var\(--dsw-specific-sidebar-fill,transparent\)/)
      assert.match(solid, /var\(--dsw-alias-bg-layer-1,#181e1f\)/)

      const half = render(0.5)
      assert.match(half, /data-opacity="50"/)
      assert.match(half, /data-translucent="true"/)
      assert.match(half, /background:linear-gradient\(color-mix\(in srgb/)
    } finally {
      I.groupsStore.set(I.emptyState())
    }
  })
})

describe('избранное, pin и порядок в интерфейсе', () => {
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  it('карточка избранного — без грipа, переименования, цвета и удаления', () => {
    const favorites = slice('function renderFavorites', 'function renderGroup')
    assert.match(favorites, /panel\.favorites/)
    assert.match(favorites, /renderSortSelect\(FAV_KEY/)
    assert.doesNotMatch(favorites, /pod-grip/)
    assert.doesNotMatch(favorites, /group\.delete|group\.rename|group\.color/)
    // Атрибутная форма: в комментарии к `renderGroup` эти слова упоминаются.
    assert.doesNotMatch(favorites, /'data-pod-group': ''/)
  })

  it('порядок выбирается селектором с тремя подписями', () => {
    assert.match(SOURCE, /className: 'pod-sort'/)
    assert.match(SOURCE, /SORT_MODES\.map/)
    assert.match(SOURCE, /t\('sort\.' \+ mode\)/)
    assert.match(SOURCE, /setGroupSort\(workspaceId, groupId, event\.target\.value\)/)
  })

  it('pin — отдельная кнопка строки с состоянием', () => {
    assert.match(SOURCE, /className: 'pod-session-pin'/)
    assert.match(SOURCE, /togglePin\(workspaceId, groupId, row\.id\)/)
    assert.match(SOURCE, /'data-pinned': row\.pinned \? 'true' : 'false'/)
  })

  it('звезда и «в группу» — две записи одной полосы действий', () => {
    const { ctx, registrations } = fakeCtx()
    bundle.apply(ctx)
    const rows = registrations.filter((entry) => entry.definition.name === 'sidebar.workspaces.session.row.action')
    assert.deepEqual(rows.map((entry) => entry.definition.id).sort(), ['podgroups-fav', 'podgroups-send'])
    const fav = rows.find((entry) => entry.definition.id === 'podgroups-fav')
    assert.equal(fav.definition.order, 240)
    assert.ok(fav.definition.order < rows.find((entry) => entry.definition.id === 'podgroups-send').definition.order)
  })

  it('поповер предлагает избранное первой строкой, подгруппы — под своей группой', () => {
    assert.match(SOURCE, /\[favoritesItem\]\.concat\(nodeItems\)/)
    assert.match(SOURCE, /flattenNodes\(entry, 1\)/)
    assert.match(SOURCE, /groupId === FAV_KEY\) setFavorite\(workspaceId, sessionId, true\)/)
    assert.match(SOURCE, /'data-depth': String\(node\.depth/)
  })
})

describe('заметка в строке сессии', () => {
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  it('кнопка с листком стоит рядом с pin и знает про готовую заметку', () => {
    const sessions = slice('function renderSessions', 'function labelsOf')
    assert.match(sessions, /className: 'pod-session-note'/)
    assert.ok(
      sessions.indexOf("className: 'pod-session-note'") < sessions.indexOf("className: 'pod-session-pin'"),
      'листок — перед pin, а не после крестика',
    )
    assert.match(sessions, /'data-has-note': note === '' \? 'false' : 'true'/)
    assert.match(sessions, /startNote\(row\.id, note\)/)
    assert.match(sessions, /h\(NoteGlyph, \{ size: 11 \}\)/)
    assert.match(SOURCE, /function NoteGlyph\(props\)/)
  })

  it('в избранном кнопки и поля нет: заметка живёт только в группе', () => {
    const sessions = slice('function renderSessions', 'function labelsOf')
    assert.match(sessions, /var withNotes = !favorites/)
    assert.match(sessions, /var note = withNotes && typeof row\.note === 'string' \? row\.note : ''/)
    assert.match(sessions, /var editingNote = withNotes && noteEditingId === row\.id/)
  })

  it('Enter убирает поле и сохраняет, Esc — без записи, клик по тексту правит', () => {
    const sessions = slice('function renderSessions', 'function labelsOf')
    assert.match(sessions, /event\.key === 'Enter'[\s\S]{0,120}?commitNote\(\)/)
    assert.match(sessions, /event\.key === 'Escape'[\s\S]{0,120}?cancelNote\(\)/)
    assert.match(sessions, /onBlur: commitNote/)
    assert.match(sessions, /className: 'pod-note-edit'/)
    assert.match(sessions, /className: 'pod-note'/)
    // Клик по видимому тексту открывает то же поле, что и кнопка.
    assert.match(sessions, /onClick: function \(\) \{ startNote\(row\.id, note\) \}[\s\S]{0,40}?\}, note\)/)

    const handlers = slice('function startNote', 'function togglePalette')
    assert.match(handlers, /setNoteEditingId\(sessionId\)/)
    assert.match(handlers, /setNote\(workspaceId, noteEditingId, noteDraft\)/)
    assert.match(handlers, /noteCancelRef\.current = true[\s\S]{0,120}?setNoteEditingId\(null\)/)
  })

  it('текст заметки — обычный текст мельче названия, под строкой сессии', () => {
    assert.match(I.CSS, /\.pod-session\{display:flex;flex-direction:column;/)
    assert.match(I.CSS, /\.pod-session-line\{display:flex;align-items:center;/)
    assert.match(I.CSS, /\.pod-session-open\{[^}]*font-size:12px/)
    const note = I.CSS.match(/\.pod-note\{[^}]*\}/)[0]
    assert.match(note, /font-size:11px/)
    assert.match(note, /text-align:left/)
    // Заметка начинается там же, где название: те же 4px, а не вторая колонка.
    assert.match(note, /padding:0 4px 2px 4px/)
    assert.match(I.CSS, /\.pod-note-edit\{[^}]*font-size:11px/)
  })

  it('кнопка заметки видна при наведении и когда заметка уже есть', () => {
    assert.match(I.CSS, /\.pod-session:hover \.pod-session-note,\.pod-session-note\[data-has-note="true"\]\{display:inline-flex\}/)
    assert.match(I.CSS, /\.pod-session-note\[data-has-note="true"\]\{color:/)
  })
})

describe('лист воркспейсов', () => {
  /** Переводчик по русскому словарю — как в панели, но без локали ядра. */
  const RU = (key, params) => {
    const text = I.RU[key] === undefined ? key : I.RU[key]
    if (params === undefined) return text
    return text.replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])))
  }

  const snapshot = () => ({
    items: [
      { workspaceId: 'w1', title: 'Плагины', sessionIds: ['s1'] },
      { workspaceId: 'w2', title: 'default-workspace', sessionIds: [] },
      { workspaceId: '', title: 'служебная корзина', sessionIds: [] },
    ],
  })

  /** Состояние как в живом браузере: у `w1` две группы, у `w2` — ни одной. */
  function seeded() {
    let state = I.emptyState()
    state = I.addGroup(state, 'w1', { id: 'pg-a', name: 'Релиз', color: null })
    return I.addGroup(state, 'w1', { id: 'pg-b', name: 'Бэкенд', color: '#57b26a' })
  }

  it('строки листа: порядок сайдбара, имена, число групп, отметка текущего', () => {
    assert.deepEqual(I.workspaceChoices(snapshot(), seeded(), 'w1', RU), [
      { id: 'w1', title: 'Плагины', groups: 2, current: true },
      { id: 'w2', title: 'Воркспейс по умолчанию', groups: 0, current: false },
    ])
    // Открытого воркспейса может уже не быть в списке — тогда ни одна строка
    // не «текущая», а не падение.
    const none = I.workspaceChoices(snapshot(), seeded(), 'удалён', RU)
    assert.deepEqual(none.map((row) => row.current), [false, false])
  })

  it('битый снимок и пустое состояние не роняют лист', () => {
    assert.deepEqual(I.workspaceChoices(null, I.emptyState(), 'w1', RU), [])
    assert.deepEqual(I.workspaceChoices({ items: null }, I.emptyState(), 'w1', RU), [])
    assert.deepEqual(I.workspaceChoices({}, I.emptyState(), 'w1', RU), [])
    // Состояния может не быть вовсе (первый запуск): групп ноль, но лист есть.
    assert.deepEqual(I.workspaceChoices(snapshot(), undefined, 'w1', RU).map((row) => row.groups), [0, 0])
    assert.deepEqual(I.workspaceChoices(snapshot(), { workspaces: null }, 'w1', RU).map((row) => row.id), ['w1', 'w2'])
    // Воркспейс без записи в состоянии — ноль групп, а не undefined.
    assert.equal(I.workspaceChoices(snapshot(), I.emptyState(), 'w2', RU)[1].current, true)
  })

  it('лист — listbox: галочка только у открытого, счётчик групп у каждого', () => {
    const html = ReactDomServer.renderToStaticMarkup(React.createElement(I.WorkspaceSwitchList, {
      items: [
        { id: 'w1', title: 'Плагины', groups: 2, current: true },
        { id: 'w2', title: 'Воркспейс по умолчанию', groups: 0, current: false },
      ],
      translate: RU,
      onPick: () => {},
    }))
    assert.match(html, /role="listbox"/)
    assert.match(html, /aria-label="Воркспейсы"/)
    const options = html.match(/<button[^>]*role="option"[^>]*>/g)
    assert.equal(options.length, 2)
    assert.match(options[0], /data-current="true"/)
    assert.match(options[0], /aria-selected="true"/)
    assert.match(options[0], /aria-current="true"/)
    assert.match(options[1], /data-current="false"/)
    assert.doesNotMatch(options[1], /aria-current/)
    // Счётчик групп и подсказка «сколько где заведено».
    assert.match(html, /<span class="pod-ws-count">2<\/span>/)
    assert.match(html, /<span class="pod-ws-count">0<\/span>/)
    assert.match(html, /title="Плагины · Групп: 2"/)
    // Галочка — только у открытого, у остальных слот пустой (без сдвига).
    assert.equal((html.match(/<svg/g) || []).length, 1)
    assert.equal((html.match(/pod-ws-check/g) || []).length, 2)
  })

  it('пустой список и отсутствие items — валидный, но пустой лист', () => {
    for (const items of [[], undefined]) {
      const html = ReactDomServer.renderToStaticMarkup(React.createElement(I.WorkspaceSwitchList, {
        items, translate: RU, onPick: () => {},
      }))
      assert.match(html, /role="listbox"/)
      assert.doesNotMatch(html, /role="option"/)
    }
  })

  it('название воркспейса в панели — кнопка с шевроном, лист закрыт по умолчанию', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const workspaces = { list: { getSnapshot: () => snapshot(), subscribe: () => () => {} } }
    const sessions = { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} } }
    const { ctx, registrations } = fakeCtx({ workspaces, sessions })
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')
    assert.ok(overlay, 'панель не зарегистрирована в shell.overlay')

    I.overlayStore.set({ workspaceId: 'w1' })
    try {
      const html = renderToStaticMarkup(React.createElement(overlay.component, {}))
      assert.match(html, /class="pod-ws-switch"/)
      assert.match(html, /aria-haspopup="listbox"/)
      assert.match(html, /aria-expanded="false"/)
      // Без локали ядра переводчик падает в английский — подпись оттуда.
      assert.match(html, /title="Switch workspace"/)
      assert.match(html, /class="pod-ws-name">Плагины</)
      // Шеврон: пока лист закрыт, он есть, а самого листа — нет.
      assert.match(html, /class="pod-ws-caret"/)
      assert.doesNotMatch(html, /pod-ws-menu/)

      I.overlayStore.set({ workspaceId: 'w2' })
      const second = renderToStaticMarkup(React.createElement(overlay.component, {}))
      assert.match(second, /class="pod-ws-name">Default workspace</)
    } finally {
      I.overlayStore.set({ workspaceId: null })
    }
  })

  it('единственный воркспейс — название остаётся подписью, а не кнопкой', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const one = { items: [{ workspaceId: 'w1', title: 'Плагины', sessionIds: [] }] }
    const workspaces = { list: { getSnapshot: () => one, subscribe: () => () => {} } }
    const sessions = { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} } }
    const { ctx, registrations } = fakeCtx({ workspaces, sessions })
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')
    I.overlayStore.set({ workspaceId: 'w1' })
    try {
      const html = renderToStaticMarkup(React.createElement(overlay.component, {}))
      assert.match(html, /class="pod-head-title" title="Плагины">Плагины</)
      assert.doesNotMatch(html, /pod-ws-switch/)
    } finally {
      I.overlayStore.set({ workspaceId: null })
    }
  })

  it('переключение меняет только id панели; тот же воркспейс — закрыть лист', () => {
    const start = SOURCE.indexOf('function toggleSwitch')
    const end = SOURCE.indexOf('function togglePalette', start)
    assert.ok(start > 0 && end > start)
    const handlers = SOURCE.slice(start, end)
    assert.match(handlers, /setSwitchOpen\(!switchOpen\)/)
    assert.match(handlers, /setSwitchOpen\(false\)\s*\n\s*if \(id === workspaceId\) return\s*\n\s*overlayStore\.set\(\{ workspaceId: id \}\)/)
    // Панель перемонтируется по воркспейсу: форма и открытые поля не едут.
    assert.match(SOURCE, /h\(PodGroupsPanel, \{[\s\S]*?key: state\.workspaceId,[\s\S]*?workspaceId: state\.workspaceId,[\s\S]*?translate: t,/)
  })

  it('лист и настройки закрываются кликом мимо и Esc, не закрывая панель', () => {
    // Оба листа в шапке гасятся одним хуком: семантика (клик мимо + Esc в
    // capture-фазе) не должна разъезжаться между ними.
    assert.match(SOURCE, /useSheetDismiss\(switchWrapRef, switchOpen, setSwitchOpen\)/)
    assert.match(SOURCE, /useSheetDismiss\(settingsWrapRef, settingsOpen, setSettingsOpen\)/)
    const start = SOURCE.indexOf('function useSheetDismiss')
    const end = SOURCE.indexOf('// ── Второй сайдбар', start)
    assert.ok(start > 0 && end > start)
    const hook = SOURCE.slice(start, end)
    assert.match(hook, /if \(!open\) return undefined/)
    assert.match(hook, /wrapRef\.current\.contains\(target\)/)
    // Esc гасится в capture-фазе — иначе `useEscapeToClose` (bubble) закрыл бы панель.
    assert.match(hook, /event\.stopPropagation\(\)/)
    assert.match(hook, /document\.addEventListener\('keydown', onKeyDown, true\)/)
    assert.match(hook, /document\.addEventListener\('pointerdown', onPointerDown, true\)/)
    assert.match(hook, /document\.removeEventListener\('keydown', onKeyDown, true\)/)
  })

  it('лист стоит под названием внутри панели, а не отдельным окном', () => {
    assert.match(I.CSS, /\.pod-head\{position:relative;z-index:2;/)
    assert.match(I.CSS, /\.pod-ws-wrap\{position:relative;display:flex;min-width:0\}/)
    assert.match(I.CSS, /\.pod-ws-menu\{position:absolute;top:calc\(100% \+ 5px\);left:0;right:0;z-index:7;/)
    // Название — то же 14px/600, что было у подписи: кнопка не меняет вид шапки.
    assert.match(I.CSS, /\.pod-ws-switch\{[^}]*font-size:14px;font-weight:600;line-height:20px/)
    assert.match(I.CSS, /\.pod-ws-switch\[aria-expanded="true"\] \.pod-ws-caret\{transform:rotate\(180deg\)\}/)
    assert.match(I.CSS, /\.pod-ws-item\{[^}]*font-size:12px;line-height:16px/)
    assert.match(I.CSS, /\.pod-ws-item\[data-current="true"\]\{color:/)
    assert.match(I.CSS, /\.pod-ws-count\{[^}]*font-variant-numeric:tabular-nums/)
  })
})

describe('настройки из шапки панели', () => {
  const RU = (key, params) => {
    const text = I.RU[key] === undefined ? key : I.RU[key]
    if (params === undefined) return text
    return text.replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])))
  }

  function panelHtml(items = [{ workspaceId: 'w1', title: 'Плагины', sessionIds: [] }]) {
    const workspaces = { list: { getSnapshot: () => ({ items }), subscribe: () => () => {} } }
    const sessions = { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} } }
    const { ctx, registrations } = fakeCtx({ workspaces, sessions })
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')
    I.overlayStore.set({ workspaceId: 'w1' })
    try {
      return ReactDomServer.renderToStaticMarkup(React.createElement(overlay.component, {}))
    } finally {
      I.overlayStore.set({ workspaceId: null })
    }
  }

  it('шестерёнка стоит в шапке рядом с крестиком, попап закрыт по умолчанию', () => {
    const html = panelHtml()
    // Кнопка: та же иконка-кнопка, что и крестик, но со своей подписью и
    // семантикой раскрывающегося попапа.
    const gear = html.match(/<button[^>]*aria-haspopup="dialog"[^>]*>/)
    assert.ok(gear, 'шестерёнки нет')
    assert.match(gear[0], /class="pod-iconbtn"/)
    assert.match(gear[0], /title="Panel settings"/)
    assert.match(gear[0], /aria-expanded="false"/)
    // Порядок в шапке: сначала настройки, потом крестик — шестерёнка «возле exit».
    assert.ok(html.indexOf('Panel settings') < html.indexOf('aria-label="Close"'))
    // Закрытый попап не рендерится, а страница настроек в панели — только в нём.
    assert.doesNotMatch(html, /pod-set-pop/)
    assert.doesNotMatch(html, /pod-set-range/)
  })

  it('попап отдаёт ту же страницу настроек, что карточка плагина', () => {
    const { renderToStaticMarkup } = ReactDomServer
    I.setSidebarOpacity(1)
    try {
      const html = renderToStaticMarkup(React.createElement(I.PanelSettingsMenu, { translate: RU }))
      assert.match(html, /class="pod-set-pop"/)
      assert.match(html, /role="dialog"/)
      assert.match(html, /aria-label="Панель групп"/)
      assert.match(html, /class="pod-set-pop-title">Панель групп</)
      // Внутри — SettingsPage без оболочки менеджера плагинов.
      assert.match(html, /class="pod-set"/)
      assert.match(html, /<input[^>]*type="range"/)
      assert.match(html, /min="30"/)
      assert.match(html, /max="100"/)
      assert.match(html, /step="5"/)
      assert.match(html, /value="100"/)
      assert.match(html, /class="pod-set-val">100%</)
      assert.match(html, /Непрозрачность сайдбара/)
      assert.match(html, /<button[^>]*disabled=""[^>]*>Сбросить</)
    } finally {
      I.setSidebarOpacity(1)
    }
    I.setSidebarOpacity(0.5)
    try {
      const half = renderToStaticMarkup(React.createElement(I.PanelSettingsMenu, { translate: RU }))
      assert.match(half, /value="50"/)
      // На 50% сброс уже осмыслен — кнопка доступна.
      assert.doesNotMatch(half, /<button[^>]*disabled/)
    } finally {
      I.setSidebarOpacity(1)
    }
  })

  it('лист воркспейсов и настройки закрывают друг друга', () => {
    const start = SOURCE.indexOf('function toggleSwitch')
    const end = SOURCE.indexOf('function togglePalette', start)
    assert.ok(start > 0 && end > start)
    const handlers = SOURCE.slice(start, end)
    assert.match(handlers, /function toggleSwitch\(\) \{\s*\n\s*setSettingsOpen\(false\)/)
    assert.match(handlers, /function toggleSettings\(\) \{\s*\n\s*setSwitchOpen\(false\)/)
    assert.match(handlers, /setSettingsOpen\(!settingsOpen\)/)
  })

  it('попап — абсолютный лист внутри шапки панели, а не второе окно', () => {
    assert.match(I.CSS, /\.pod-head-actions\{display:flex;align-items:center;gap:2px;flex:none\}/)
    assert.match(I.CSS, /\.pod-set-wrap\{position:relative;display:flex;flex:none\}/)
    assert.match(I.CSS, /\.pod-set-pop\{position:absolute;top:calc\(100% \+ 5px\);right:0;z-index:8;/)
    // Ползунок в 272-пиксельном попапе переезжает на свою строку, иначе
    // подпись «Прозрачность панели», ползунок и число не влезают в ряд.
    assert.match(I.CSS, /\.pod-set-pop \.pod-set-row\{flex-wrap:wrap;/)
    assert.match(I.CSS, /\.pod-set-pop \.pod-set-range\{order:3;width:100%\}/)
    assert.match(I.CSS, /\.pod-set-pop \.pod-set-val\{margin-left:auto\}/)
    // Своя иконка, а не `primitives.<Имя><размер>`: ядро переименовывает размеры.
    assert.match(SOURCE, /function GearGlyph\(props\)/)
    assert.doesNotMatch(SOURCE, /primitives\.\w*(Gear|Settings)\w*/)
  })
})

describe('перетаскивание сессии в группу', () => {
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  it('ключ строки списка: `session:` — сессия, `workspace:` — нет', () => {
    assert.equal(I.sessionIdOfRowKey('session:s1'), 's1')
    assert.equal(I.sessionIdOfRowKey('workspace:w1'), null)
    assert.equal(I.sessionIdOfRowKey('session:'), null)
    assert.equal(I.sessionIdOfRowKey(null), null)
    assert.equal(I.sessionIdOfRowKey(42), null)
  })

  it('payload броска принимается только для живой непустой сессии', () => {
    const byId = { s1: { id: 's1' }, blank: { id: 'blank', blank: true } }
    assert.equal(I.droppableSessionId('s1', byId), 's1')
    // пустая сессия-черновик: её нечем показать в группе
    assert.equal(I.droppableSessionId('blank', byId), null)
    // ключ воркспейса из той же полосы `text/plain`
    assert.equal(I.droppableSessionId('w1', byId), null)
    assert.equal(I.droppableSessionId('', byId), null)
    assert.equal(I.droppableSessionId('s1', null), null)
    assert.equal(I.droppableSessionId(undefined, byId), null)
  })

  it('drop кладёт сессию в группу, на карточку избранного — в избранное', () => {
    const panel = slice('function sessionDropHandlers', 'function beginDrag')
    assert.match(panel, /droppableSessionId\(payload, byId\)/)
    assert.match(panel, /assignSession\(workspaceId, sessionId, groupId\)/)
    assert.match(panel, /setFavorite\(workspaceId, sessionId, true\)/)
    // чужая сессия (другой воркспейс) не назначается: группа её не показала бы
    assert.match(panel, /workspaceOf\(wsSnap, sessionId\) !== workspaceId/)
    assert.match(panel, /dropEffect = draggedHere \? 'move' : 'none'/)
  })

  it('панель не закрывается на pointerdown по строке сессии — там начинается drag', () => {
    const hook = slice('function useOutsideToClose', 'function closeOverlay')
    assert.match(hook, /data-row-key\^="session:"/)
    assert.match(hook, /addEventListener\('click', onClick, true\)/)
    // pointerdown мимо панели по-прежнему закрывает
    assert.match(hook, /close\(\)/)
  })

  it('карточка помечается как цель броска, список — как «тащат сессию»', () => {
    assert.match(SOURCE, /'data-drop-session': cardDropId === (?:\w+\.id|FAV_KEY) \? 'true' : 'false'/)
    assert.match(SOURCE, /'data-session-drag': draggedHere \? 'true' : 'false'/)
    assert.match(SOURCE, /Object\.assign\(cardAttrs, sessionDropHandlers\(group\.id\)\)/)
    assert.match(SOURCE, /sessionDropHandlers\(FAV_KEY\)/)
  })

  it('отслеживание dragstart/dragend висит на документе в capture-фазе', () => {
    assert.match(SOURCE, /document\.addEventListener\('dragstart', onDragStart, true\)/)
    assert.match(SOURCE, /document\.addEventListener\('dragend', onDragEnd, true\)/)
    assert.match(SOURCE, /installSessionDragTracking\(\)/)
    assert.match(SOURCE, /'podgroups: session drag'/)
  })
})

describe('подгруппы внутри группы', () => {
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  /** Воркспейс `w`: группа `g` с подгруппами `sub1`, `sub2` (новые — наверх). */
  function stateWithSubgroups() {
    let state = I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'Release', color: '#57b26a' })
    state = I.addGroup(state, 'w', { id: 'other', name: 'Infra', color: null })
    state = I.addSubgroupIn(state, 'w', 'g', { id: 'sub1', name: 'Backend', color: '#e06666' })
    return I.addSubgroupIn(state, 'w', 'g', { id: 'sub2', name: 'Frontend', color: null })
  }

  it('подгруппа добавляется наверх своей группы — выше чатов, id общий на всю запись', () => {
    const state = stateWithSubgroups()
    const entry = state.workspaces.w
    assert.deepEqual(I.childrenOf(entry.groups[0]).map((child) => child.id), ['sub2', 'sub1'])
    assert.equal(I.chatsAtOf(entry.groups[0]), 2, 'обе подгруппы выше чатов')
    assert.deepEqual(I.childrenOf(entry.groups[1]), [], 'у соседней группы подгрупп нет')
    assert.equal(I.addSubgroupIn(state, 'w', 'nope', { id: 'x', name: 'X', color: null }), state)
    assert.equal(I.addSubgroupIn(state, 'w', 'g', { id: 'sub1', name: 'Dup', color: null }), state)
    assert.equal(I.addSubgroupIn(state, 'w', 'g', { id: 'g', name: 'Clash', color: null }), state)
  })

  it('chatsAt: старый документ без границы — чаты над подгруппами, мусор и край режутся', () => {
    assert.equal(I.chatsAtOf({ children: [{ id: 'a' }, { id: 'b' }] }), 0, 'поля нет — прежний вид')
    assert.equal(I.chatsAtOf({ children: [{ id: 'a' }, { id: 'b' }], chatsAt: 1 }), 1)
    assert.equal(I.chatsAtOf({ children: [{ id: 'a' }, { id: 'b' }], chatsAt: 99 }), 2, 'не больше числа подгрупп')
    assert.equal(I.chatsAtOf({ children: [{ id: 'a' }], chatsAt: -3 }), 0)
    assert.equal(I.chatsAtOf({ children: [{ id: 'a' }], chatsAt: 'x' }), 0)
    assert.equal(I.chatsAtOf({ children: [{ id: 'a' }], chatsAt: 0.9 }), 0, 'дробное — вниз')
    assert.equal(I.chatsAtOf(null), 0)
  })

  it('нормализация: подгруппы, дубли id, мусор и назначения в подгруппу', () => {
    const out = I.normalizeState({
      v: 1,
      workspaces: {
        w: {
          groups: [
            {
              id: 'g1',
              name: ' Release ',
              color: '#57b26a',
              chatsAt: 1,
              children: [
                { id: 's1', name: ' Backend ', color: '#e06666' },
                { id: 's2', name: '   ', color: 'red' },
                { id: 's1', name: 'dup' },
                { id: 'g1', name: 'clash with group' },
                null,
              ],
            },
            { id: 'g2', name: 'Infra', children: 'nope', chatsAt: 7 },
          ],
          assignments: { a: 's1', b: 'g1', c: 'gone' },
          favorites: ['a'],
          pinned: { s1: ['a'], g1: ['b'], gone: ['c'] },
        },
      },
      sorts: { 'w\u0000s1': 'name', 'w\u0000g1': 'updated', 'w\u0000gone': 'name' },
    })
    const entry = out.workspaces.w
    assert.deepEqual(entry.groups[0].children, [
      { id: 's1', name: 'Backend', color: '#e06666' },
      { id: 's2', name: 'Subgroup', color: null },
    ])
    assert.deepEqual(entry.groups[1].children, [])
    assert.equal(entry.groups[0].chatsAt, 1, 'граница сохранена и влезла в список')
    assert.equal(entry.groups[1].chatsAt, 0, 'у группы без подгрупп граница — ноль')
    assert.deepEqual(entry.assignments, { a: 's1', b: 'g1' })
    assert.deepEqual(entry.favorites, [], 'назначение в подгруппу сильнее звезды')
    assert.deepEqual(entry.pinned, { s1: ['a'], g1: ['b'] })
    assert.deepEqual(out.sorts, { 'w\u0000s1': 'name', 'w\u0000g1': 'updated' })
  })

  it('сессия в подгруппе: уходит из обычного списка, считается в счётчике группы', () => {
    let state = I.assignToGroup(stateWithSubgroups(), 'w', 's9', 'sub1')
    const entry = state.workspaces.w
    assert.equal(entry.assignments.s9, 'sub1')
    const items = [{ workspaceId: 'w', sessionIds: ['s9', 'x'] }]
    assert.deepEqual(I.hiddenSessionIds(state, items), ['s9'])
    const snapshot = { byId: { s9: { id: 's9' }, x: { id: 'x' }, blank: { id: 'blank', blank: true } } }
    assert.equal(I.countMembers(entry, 'g', ['s9', 'x', 'blank'], snapshot), 1)
    assert.equal(I.countMembers(entry, 'sub1', ['s9', 'x'], snapshot), 1)
    assert.equal(I.countMembers(entry, 'sub2', ['s9', 'x'], snapshot), 0)
    assert.equal(I.countMembers(entry, 'g', ['s9'], snapshot, false), 0, 'своих сессий у группы нет')
    assert.equal(I.countMembers(entry, 'nope', ['s9'], snapshot), 0)
  })

  it('переименование и цвет работают и для подгруппы', () => {
    const state = stateWithSubgroups()
    const renamed = I.renameNodeIn(state, 'w', 'sub1', 'API')
    assert.equal(I.findNode(renamed.workspaces.w, 'sub1').node.name, 'API')
    assert.equal(I.findNode(renamed.workspaces.w, 'sub1').parent.id, 'g')
    const painted = I.setNodeColorIn(state, 'w', 'sub1', '#5b7cfa')
    assert.equal(I.findNode(painted.workspaces.w, 'sub1').node.color, '#5b7cfa')
    assert.equal(I.findNode(I.setNodeColorIn(painted, 'w', 'sub1', null).workspaces.w, 'sub1').node.color, null)
    assert.equal(I.findNode(I.setNodeColorIn(state, 'w', 'sub1', 'red').workspaces.w, 'sub1').node.color, null)
    assert.equal(I.renameNodeIn(state, 'w', 'nope', 'X'), state)
    assert.equal(I.setGroupColorIn(state, 'w', 'g', '#4aa8c9').workspaces.w.groups[0].color, '#4aa8c9')
  })

  it('удаление подгруппы возвращает её сессии, удаление группы — вместе с подгруппами', () => {
    let state = I.assignToGroup(stateWithSubgroups(), 'w', 'a', 'sub1')
    state = I.assignToGroup(state, 'w', 'b', 'g')
    state = I.setGroupSortIn(state, 'w', 'sub1', 'name')
    state = I.togglePinIn(state, 'w', 'sub1', 'a')

    const afterSub = I.removeNodeIn(state, 'w', 'sub1')
    assert.deepEqual(I.childrenOf(afterSub.workspaces.w.groups[0]).map((child) => child.id), ['sub2'])
    assert.deepEqual(afterSub.workspaces.w.assignments, { b: 'g' })
    assert.equal(afterSub.sorts['w\u0000sub1'], undefined)
    assert.equal(afterSub.workspaces.w.pinned.sub1, undefined)

    const afterGroup = I.removeNodeIn(state, 'w', 'g')
    assert.deepEqual(afterGroup.workspaces.w.groups.map((group) => group.id), ['other'])
    assert.deepEqual(afterGroup.workspaces.w.assignments, {})
    assert.deepEqual(afterGroup.sorts, {})
    assert.deepEqual(afterGroup.workspaces.w.pinned, {})
  })

  it('плоский список узлов: группа, её подгруппы, следующая группа', () => {
    const entry = stateWithSubgroups().workspaces.w
    assert.deepEqual(I.flattenNodes(entry, 1).map((row) => [row.node.id, row.depth]), [
      ['g', 0], ['sub2', 1], ['sub1', 1], ['other', 0],
    ])
    assert.deepEqual(I.flattenNodes(entry, 0).map((row) => row.node.id), ['g', 'other'])
    assert.equal(I.findGroup(entry, 'sub1'), null, 'подгруппа — не группа')
    assert.equal(I.findNode(entry, 'sub1').parent.id, 'g')
    assert.equal(I.findNode(entry, 'nope'), null)
  })

  it('карточка подгруппы вложена в карточку группы и переставляется своим грipом', () => {
    const group = slice('function renderGroup(', 'var groups = arrangeGroups(')
    const sub = slice('function renderSubgroup(group, child, index)', 'function renderSubAdd')

    assert.match(group, /var children = childrenOf\(group\)/)
    assert.match(group, /var chatsAt = chatsAtOf\(group\)/)
    // Две зоны вокруг блока чатов: до разреза и после него.
    assert.match(group, /renderSubgroupZone\(group, showChats \? children\.slice\(0, chatsAt\) : children, 0\)/)
    assert.match(group, /'data-pod-chats': ''/)
    assert.match(group, /'data-sub-drop': chatsSide === null \? undefined : chatsSide/)
    assert.match(group, /renderSubgroupZone\(group, children\.slice\(chatsAt\), chatsAt\)/)
    assert.match(group, /renderSubAdd\(group\)/)
    assert.match(SOURCE, /function renderSubgroupZone\(group, list, offset\)/)
    assert.match(sub, /className: 'pod-group pod-subgroup'/)
    assert.match(sub, /'data-pod-subgroup': ''/)
    assert.doesNotMatch(sub, /data-pod-group/)
    assert.match(sub, /sessionDropHandlers\(child\.id\)/, 'на карточку подгруппы можно бросить сессию')
    assert.match(sub, /renderSortSelect\(child\.id/)
    assert.match(sub, /countSessions\(child\.id, false\)/)
    assert.match(sub, /renderSessions\(child\.id\)/)

    // Грip есть и зовёт перестановку ПОДГРУПП: `beginSubDrag` считает середины
    // только `[data-pod-subgroup]` внутри своей карточки, поэтому подгруппа
    // переставляется внутри родителя, а группы — по-прежнему своим `beginDrag`.
    assert.match(sub, /className: 'pod-grip pod-grip-sub'/)
    assert.match(sub, /beginSubDrag\(event, group, child, index\)/)
    assert.match(sub, /moveSubgroupByKeyboard\(event, group, child, index\)/)
    assert.match(SOURCE, /function beginSubDrag\(event, group, child, index\)/)
    assert.match(SOURCE, /querySelectorAll\('\[data-pod-subgroup\]'\)/)
    assert.match(SOURCE, /function moveSubgroup\(workspaceId, groupId, childId, toIndex, side\)/)
    assert.match(SOURCE, /function moveSubgroupIn\(state, workspaceId, groupId, childId, toIndex, side\)/)
    assert.match(SOURCE, /moveSubgroup\(workspaceId, drag\.groupId, drag\.id, drag\.target, drag\.side === 'keep' \? undefined : drag\.side\)/)

    // Блок чатов — своя цель броска: его половина решает сторону.
    assert.match(SOURCE, /chats instanceof Element \? chats\.getBoundingClientRect\(\) : null/)
    assert.match(SOURCE, /target = drag\.chatsAt/)
    assert.match(SOURCE, /setSubChatsSide\(inChats \? side : null\)/)
    assert.match(SOURCE, /side = moveEvent\.clientY < drag\.chatsRect\.top \+ drag\.chatsRect\.height \/ 2 \? 'above' : 'below'/)
    assert.match(sub, /subChatsSide === null/)

    // Линия броска на самом блоке чатов: верх — над чатами, низ — под ними.
    assert.match(I.CSS, /\.pod-chats\{position:relative;display:flex;flex-direction:column;gap:2px;min-width:0\}/)
    assert.match(I.CSS, /\.pod-chats\[data-sub-drop="above"\]::before\{top:-3px\}/)
    assert.match(I.CSS, /\.pod-chats\[data-sub-drop="below"\]::after\{bottom:-3px\}/)

    // Линия вставки подгрупп — свой атрибут: `data-drop` принадлежит группам.
    assert.match(sub, /attrs\['data-sub-drop'\] = 'before'/)
    assert.match(sub, /attrs\['data-sub-drop'\] = 'after'/)
    assert.match(I.CSS, /\.pod-subgroup\[data-sub-drop="before"\]::before\{[^}]*top:-4px/)
    assert.match(I.CSS, /\.pod-subgroup\[data-sub-drop="after"\]::after\{[^}]*bottom:-4px/)
    assert.match(I.CSS, /\.pod-subgroup\[data-dragging="true"\]\{opacity:\.55\}/)
    // Сам грip подгруппы узкий (8×16), но цель захвата шире: невидимый
    // `::before` тянется на 9px в обе стороны (≈26×16). Справа он налезает на
    // кружок цвета, поэтому кружок поднят `z-index:1` и его 16px остаются его
    // собственными — иначе палитра открывалась бы только с правой половины.
    assert.match(I.CSS, /\.pod-grip-sub\{position:relative;width:8px;height:16px/)
    assert.match(I.CSS, /\.pod-grip-sub::before\{content:"";position:absolute;top:0;bottom:0;left:-9px;right:-9px\}/)
    assert.match(I.CSS, /\.pod-group-head \.pod-dot\{position:relative;z-index:1\}/)
  })

  it('moveSubgroupIn переставляет подгруппы внутри группы, не трогая соседей', () => {
    // Новые подгруппы идут наверх: `children` = [sub2, sub1], обе над чатами.
    const state = stateWithSubgroups()
    const moved = I.moveSubgroupIn(state, 'w', 'g', 'sub2', 2)
    assert.deepEqual(I.childrenOf(moved.workspaces.w.groups[0]).map((node) => node.id), ['sub1', 'sub2'])
    assert.equal(I.chatsAtOf(moved.workspaces.w.groups[0]), 2, 'обе остались над чатами')
    assert.deepEqual(moved.workspaces.w.groups.map((group) => group.id), ['g', 'other'], 'порядок групп не меняется')

    // Обратно — тот же вызов с индексом за концом списка.
    const back = I.moveSubgroupIn(moved, 'w', 'g', 'sub2', 0)
    assert.deepEqual(I.childrenOf(back.workspaces.w.groups[0]).map((node) => node.id), ['sub2', 'sub1'])

    // No-op: бросить на себя, неизвестный узел, чужая группа, чужой воркспейс.
    assert.equal(I.moveSubgroupIn(state, 'w', 'g', 'sub2', 0), state)
    assert.equal(I.moveSubgroupIn(state, 'w', 'g', 'nope', 1), state)
    assert.equal(I.moveSubgroupIn(state, 'w', 'other', 'sub1', 0), state)
    assert.equal(I.moveSubgroupIn(state, 'nope', 'g', 'sub1', 0), state)
  })

  it('moveSubgroupIn переносит подгруппу через чаты по стороне броска', () => {
    // [sub2, sub1], обе над чатами (граница 2).
    const state = stateWithSubgroups()
    // Бросок в нижнюю половину блока чатов: подгруппа уезжает под чаты.
    const below = I.moveSubgroupIn(state, 'w', 'g', 'sub1', 2, 'below')
    assert.deepEqual(I.childrenOf(below.workspaces.w.groups[0]).map((node) => node.id), ['sub2', 'sub1'])
    assert.equal(I.chatsAtOf(below.workspaces.w.groups[0]), 1, 'sub1 теперь под чатами')

    // И обратно: бросок в верхнюю половину — снова над чатами.
    const above = I.moveSubgroupIn(below, 'w', 'g', 'sub1', 0, 'above')
    assert.deepEqual(I.childrenOf(above.workspaces.w.groups[0]).map((node) => node.id), ['sub1', 'sub2'])
    assert.equal(I.chatsAtOf(above.workspaces.w.groups[0]), 2)

    // Без стороны подгруппа остаётся в своей половине (граница не скачет).
    const kept = I.moveSubgroupIn(below, 'w', 'g', 'sub2', 2)
    assert.deepEqual(I.childrenOf(kept.workspaces.w.groups[0]).map((node) => node.id), ['sub1', 'sub2'])
    assert.equal(I.chatsAtOf(kept.workspaces.w.groups[0]), 1, 'sub1 осталась под чатами')

    // Неизвестная сторона — то же, что и без неё (никаких «полусторон»).
    assert.deepEqual(
      I.childrenOf(I.moveSubgroupIn(below, 'w', 'g', 'sub2', 2, 'sideways').workspaces.w.groups[0]).map((node) => node.id),
      ['sub1', 'sub2'],
    )
  })

  it('удаление подгруппы над чатами сдвигает границу вместе с ней', () => {
    // [sub2, sub1], обе над чатами: удаление верхней оставляет границу на одной.
    const state = stateWithSubgroups()
    const after = I.removeNodeIn(state, 'w', 'sub2')
    assert.deepEqual(I.childrenOf(after.workspaces.w.groups[0]).map((child) => child.id), ['sub1'])
    assert.equal(I.chatsAtOf(after.workspaces.w.groups[0]), 1, 'sub1 осталась над чатами')

    // А удаление ПОД чатами границу не трогает.
    const below = I.moveSubgroupIn(state, 'w', 'g', 'sub1', 2, 'below')
    const afterBelow = I.removeNodeIn(below, 'w', 'sub1')
    assert.deepEqual(I.childrenOf(afterBelow.workspaces.w.groups[0]).map((child) => child.id), ['sub2'])
    assert.equal(I.chatsAtOf(afterBelow.workspaces.w.groups[0]), 1, 'sub2 осталась над чатами')
  })

  it('в карточке подгруппы стоят по обе стороны блока чатов, а не только под ним', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const workspaces = {
      list: {
        getSnapshot: () => ({ items: [{ workspaceId: 'w', title: 'Проект', sessionIds: ['s1'] }] }),
        subscribe: () => () => {},
      },
    }
    const sessions = {
      list: {
        getSnapshot: () => ({ byId: { s1: { id: 's1', title: 'Первая сессия' } } }),
        subscribe: () => () => {},
      },
    }
    const { ctx, registrations } = fakeCtx({ workspaces, sessions })
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')
    assert.ok(overlay, 'панель не зарегистрирована')

    let state = stateWithSubgroups()
    state = I.assignToGroup(state, 'w', 's1', 'g')

    function render(next) {
      I.groupsStore.set(next)
      I.overlayStore.set({ workspaceId: 'w' })
      try {
        return renderToStaticMarkup(React.createElement(overlay.component, {}))
      } finally {
        I.overlayStore.set({ workspaceId: null })
      }
    }

    try {
      // Новые подгруппы — над чатами: обе карточки раньше блока сессий.
      const top = render(state)
      const chatsAt = top.indexOf('data-pod-chats')
      assert.ok(chatsAt > 0, 'блок чатов не отрисован')
      assert.ok(top.indexOf('Backend') < chatsAt, 'Backend выше чатов')
      assert.ok(top.indexOf('Frontend') < chatsAt, 'Frontend выше чатов')
      assert.ok(chatsAt < top.indexOf('Первая сессия'), 'сессия ниже верхних подгрупп')

      // Одна подгруппа уехала под чаты — разрез проходит между карточками.
      const split = I.moveSubgroupIn(state, 'w', 'g', 'sub1', 2, 'below')
      const mixed = render(split)
      const cut = mixed.indexOf('data-pod-chats')
      assert.ok(mixed.indexOf('Frontend') < cut, 'Frontend остался над чатами')
      assert.ok(cut < mixed.indexOf('Первая сессия'), 'чаты ниже Frontend')
      assert.ok(mixed.indexOf('Первая сессия') < mixed.indexOf('Backend'), 'Backend ниже чатов')
    } finally {
      I.groupsStore.set(I.emptyState())
    }
  })

  it('подгруппа создаётся из карточки группы: видимая кнопка и форма с именем и цветом', () => {
    const add = slice('function renderSubAdd', 'var groups = arrangeGroups(')
    assert.match(add, /className: 'pod-subadd'/)
    assert.match(add, /t\('subgroup\.add'\)/)
    assert.match(add, /startSubCreate\(group\.id\)/)
    assert.match(add, /submitSubCreate\(event, group\.id\)/)
    assert.match(add, /className: 'pod-swatches'/)
    assert.match(SOURCE, /function startSubCreate\(groupId\)\s*\{/)
    assert.match(SOURCE, /createSubgroup\(workspaceId, groupId, name, subColor\)/)
    assert.match(SOURCE, /function handleDelete\(nodeId\)[\s\S]*?deleteNode\(workspaceId, nodeId\)/)
    assert.match(SOURCE, /function commitRename[\s\S]*?renameNode\(workspaceId, renamingId, renameDraft\)/)
  })

  it('подгруппа выглядит вложенной: отступ, прозрачный фон, отступы внутри', () => {
    assert.match(I.CSS, /\.pod-subgroups\{[^}]*margin:2px 0 0 14px/)
    assert.match(I.CSS, /\.pod-subgroup\{[^}]*background:transparent/)
    assert.match(I.CSS, /\.pod-subgroup \.pod-sessions,\.pod-subgroup \.pod-palette\{padding-left:0\}/)
    assert.match(I.CSS, /\.pod-subadd\{[^}]*font-size:11px/)
    assert.match(I.CSS, /\.pod-pick-item\[data-depth="1"\]\{padding-left:18px\}/)
  })
})

/**
 * Свёрнутые группы и подгруппы: клик по имени — один вход (двойной клик на
 * переименование убран), состояние живёт в карте `collapsed` документа хоста и
 * переживает правки, слияние вкладок и удаление соседей.
 */
describe('свёрнутые группы и подгруппы', () => {
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  /** Воркеспейс `w`: группа `g` с подгруппами `sub1`, `sub2`, плюс `other`. */
  function stateWithNodes() {
    let state = I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'Release', color: '#57b26a' })
    state = I.addGroup(state, 'w', { id: 'other', name: 'Infra', color: null })
    state = I.addSubgroupIn(state, 'w', 'g', { id: 'sub1', name: 'Backend', color: null })
    return I.addSubgroupIn(state, 'w', 'g', { id: 'sub2', name: 'Frontend', color: null })
  }

  it('клик по имени сворачивает: двойного клика на переименование больше нет', () => {
    const name = slice('function renderName', 'function renderActs')

    // Две дороги к одному действию убраны: переименование — только карандаш.
    assert.doesNotMatch(name, /onDoubleClick/)
    assert.doesNotMatch(SOURCE, /onDoubleClick/, 'двойной клик не остался ни у одной карточки')
    assert.match(slice('function renderActs', 'function renderPalette'), /onClick: function \(\) \{ startRename\(node\) \}/)

    // Имя — кнопка-переключатель: клик и Enter/Space, состояние в aria-expanded.
    assert.match(name, /role: 'button'/)
    assert.match(name, /tabIndex: 0/)
    assert.match(name, /'aria-expanded': collapsed \? 'false' : 'true'/)
    // Точная форма обработчика клика — в тестах выделения (там же и гард).
    assert.match(name, /onClick: function \(\) \{[\s\S]{0,400}?toggleCollapsed\(workspaceId, node\.id\)/)
    assert.match(name, /event\.key !== 'Enter' && event\.key !== ' '/)
    assert.match(name, /var collapsed = isCollapsed\(state, workspaceId, node\.id\)/)
    assert.match(SOURCE, /function toggleCollapsed\(workspaceId, nodeId\)\s*\{\s*updateGroups\(function \(state\) \{ return toggleCollapsedIn\(state, workspaceId, nodeId\) \}\)/)

    // Шеврон — индикатор, а не вторая кнопка: внутри у него только класс и
    // aria-hidden (никаких обработчиков), а `toggleCollapsed` вызывается ровно
    // из двух мест одного элемента — клика и клавиши.
    assert.match(name, /h\('span', \{ className: 'pod-caret', 'aria-hidden': 'true' \}, h\(ChevronGlyph, \{ size: 9 \}\)\)/)
    assert.match(name, /className: 'pod-name-text'/)
    assert.equal(name.match(/toggleCollapsed\(workspaceId, node\.id\)/g).length, 2)
  })

  it('свёрнутость — карта «воркспейс + узел», а не флаг на узле', () => {
    const state = stateWithNodes()
    assert.deepEqual(I.emptyState().collapsed, {})

    const on = I.toggleCollapsedIn(state, 'w', 'g')
    assert.equal(I.isCollapsed(on, 'w', 'g'), true)
    assert.equal(I.isCollapsed(on, 'w', 'other'), false)
    assert.deepEqual(on.collapsed, { 'w\u0000g': true })
    // Флага на самом узле нет: узлы пересобирают нормализация и объединение
    // снимков, и флаг терялся бы при каждом слиянии вкладок.
    assert.equal(on.workspaces.w.groups[0].collapsed, undefined)

    const off = I.toggleCollapsedIn(on, 'w', 'g')
    assert.equal(I.isCollapsed(off, 'w', 'g'), false)
    assert.deepEqual(off.collapsed, {}, 'повторный клик разворачивает, а не копит запись')

    // Подгруппа адресуется тем же ключом, избранное — тоже (у него нет записи
    // в groups, но карточка сворачивается как любая другая).
    assert.equal(I.isCollapsed(I.toggleCollapsedIn(state, 'w', 'sub1'), 'w', 'sub1'), true)
    assert.equal(I.isCollapsed(I.toggleCollapsedIn(state, 'w', I.FAV_KEY), 'w', I.FAV_KEY), true)

    // No-op: выдуманный узел, чужой воркспейс, мусор вместо id.
    assert.equal(I.toggleCollapsedIn(state, 'w', 'nope'), state)
    assert.equal(I.toggleCollapsedIn(state, 'nope', 'g'), state)
    assert.equal(I.toggleCollapsedIn(state, 'w', ''), state)
    assert.equal(I.toggleCollapsedIn(state, 'w', 42), state)
    assert.equal(I.isCollapsed(null, 'w', 'g'), false)
    assert.equal(I.isCollapsed({ workspaces: {}, collapsed: 'nope' }, 'w', 'g'), false)
  })

  it('нормализация: свёрнутость без адресата и не-`true` отбрасываются', () => {
    const out = I.normalizeState({
      workspaces: { w: { groups: [{ id: 'g', name: 'G' }, { id: 'g2', name: 'G2' }] } },
      collapsed: {
        'w\u0000g': true,
        'w\u0000g2': false,
        'w\u0000gone': true,
        'nope\u0000g': true,
        'w': true,
        'w\u0000': true,
      },
    })
    assert.deepEqual(out.collapsed, { 'w\u0000g': true })
    assert.deepEqual(I.normalizeState({ collapsed: null }).collapsed, {})
    assert.deepEqual(I.normalizeState({ collapsed: ['w\u0000g'] }).collapsed, {})
  })

  it('правки групп не теряют свёрнутость — и вообще поля, о которых не знают', () => {
    // Состояние собирается копией от текущего (`withState`), а не литералом
    // `{v, workspaces, settings, seen, sorts}`: поля, добавленные позже, не
    // должны исчезать от правки имени соседнего узла.
    const base = Object.assign(I.toggleCollapsedIn(stateWithNodes(), 'w', 'g'), { futureField: { keep: true } })
    const operations = [
      (state) => I.renameNodeIn(state, 'w', 'g', 'Renamed'),
      (state) => I.setNodeColorIn(state, 'w', 'g', '#5b7cfa'),
      (state) => I.setGroupSortIn(state, 'w', 'g', 'name'),
      (state) => I.setGroupSortIn(state, 'w', 'sub1', 'name'),
      (state) => I.moveSubgroupIn(state, 'w', 'g', 'sub2', 0),
      (state) => I.removeNodeIn(state, 'w', 'other'),
      (state) => I.assignToGroup(state, 'w', 's9', 'g'),
      (state) => I.pruneMoved(state, [{ workspaceId: 'w-other', sessionIds: [] }]),
    ]
    for (const operation of operations) {
      const next = operation(base)
      assert.equal(I.isCollapsed(next, 'w', 'g'), true, 'свёрнутость потерялась')
      assert.deepEqual(next.futureField, { keep: true }, 'незнакомое поле состояния потерялось')
    }
  })

  it('удаление узла забывает его свёрнутость, не трогая соседей', () => {
    let state = I.toggleCollapsedIn(stateWithNodes(), 'w', 'g')
    state = I.toggleCollapsedIn(state, 'w', 'other')
    state = I.toggleCollapsedIn(state, 'w', 'sub1')
    state = I.setGroupSortIn(state, 'w', 'g', 'name')

    // Группа уходит вместе с подгруппами — вместе с ними уходят и их ключи.
    const gone = I.removeNodeIn(state, 'w', 'g')
    assert.deepEqual(gone.collapsed, { 'w\u0000other': true })
    assert.deepEqual(gone.sorts, {}, 'порядки удалённых узлов убираются тем же проходом')

    // Одна подгруппа: ключ пропадает только у неё.
    const afterSub = I.removeNodeIn(state, 'w', 'sub1')
    assert.deepEqual(afterSub.collapsed, { 'w\u0000g': true, 'w\u0000other': true })
  })

  it('объединение снимков сводит карты свёрнутости, а не выбирает одну', () => {
    const groups = [{ id: 'g1', name: 'G1' }, { id: 'g2', name: 'G2' }]
    const mine = I.normalizeState({ workspaces: { w: { groups } }, collapsed: { 'w\u0000g1': true } })
    const theirs = I.normalizeState({
      workspaces: { w: { groups: [{ id: 'g1', name: 'G1' }, { id: 'g2', name: 'G2' }] } },
      collapsed: { 'w\u0000g2': true },
    })
    const merged = I.mergeStates(mine, theirs)
    assert.deepEqual(merged.collapsed, { 'w\u0000g1': true, 'w\u0000g2': true })
  })

  it('свёрнутая карточка оставляет шапку и прячет тело (рендер панели)', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const workspaces = {
      list: {
        getSnapshot: () => ({ items: [{ workspaceId: 'w1', title: 'Проект', sessionIds: ['s1', 's2'] }] }),
        subscribe: () => () => {},
      },
    }
    const sessions = {
      list: {
        getSnapshot: () => ({
          byId: { s1: { id: 's1', title: 'Первая сессия' }, s2: { id: 's2', title: 'Вторая сессия' } },
        }),
        subscribe: () => () => {},
      },
    }
    const { ctx, registrations } = fakeCtx({ workspaces, sessions })
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')
    assert.ok(overlay, 'панель не зарегистрирована')

    let state = I.addGroup(I.emptyState(), 'w1', { id: 'g', name: 'Release', color: null })
    state = I.addSubgroupIn(state, 'w1', 'g', { id: 'sub', name: 'Backend', color: null })
    state = I.assignToGroup(state, 'w1', 's1', 'g')
    state = I.assignToGroup(state, 'w1', 's2', 'sub')

    function render(next) {
      I.groupsStore.set(next)
      I.overlayStore.set({ workspaceId: 'w1' })
      try {
        return renderToStaticMarkup(React.createElement(overlay.component, {}))
      } finally {
        I.overlayStore.set({ workspaceId: null })
      }
    }

    try {
      const open = render(state)
      assert.match(open, /data-collapsed="false"/)
      assert.match(open, /class="pod-name"[^>]*aria-expanded="true"/)
      assert.match(open, /class="pod-caret"/)
      assert.match(open, /Первая сессия/)
      assert.match(open, /Вторая сессия/)
      assert.match(open, /Backend/)

      // Группа свёрнута: остались шапка и счётчик, тела нет — ни своих сессий,
      // ни карточек подгрупп, ни кнопки «Подгруппа».
      const shut = render(I.toggleCollapsedIn(state, 'w1', 'g'))
      assert.match(shut, /data-pod-group=""[^>]*data-collapsed="true"|data-collapsed="true"[^>]*data-pod-group=""/)
      assert.match(shut, /class="pod-name"[^>]*aria-expanded="false"/)
      assert.match(shut, /Release/)
      assert.doesNotMatch(shut, /Первая сессия/)
      assert.doesNotMatch(shut, /Вторая сессия/)
      assert.doesNotMatch(shut, /Backend/)
      assert.doesNotMatch(shut, /pod-subadd/)

      // Свёрнута только подгруппа: сессии группы на месте, сессии подгруппы нет.
      const subShut = render(I.toggleCollapsedIn(state, 'w1', 'sub'))
      assert.match(subShut, /Первая сессия/)
      assert.doesNotMatch(subShut, /Вторая сессия/)
      assert.match(subShut, /Backend/, 'имя подгруппы остаётся в своей шапке')
    } finally {
      I.groupsStore.set(I.emptyState())
    }
  })

  it('шеврон — индикатор свёрнутости, имя целиком — цель клика', () => {
    assert.match(I.CSS, /\.pod-name\{[^}]*cursor:pointer/)
    assert.match(I.CSS, /\.pod-name-text\{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/)
    assert.match(I.CSS, /\.pod-caret\{[^}]*transition:transform/)
    assert.match(I.CSS, /\.pod-name\[aria-expanded="false"\] \.pod-caret\{transform:rotate\(-90deg\)\}/)
    assert.match(I.CSS, /\.pod-name:focus-visible\{/)
  })

  it('карточки обоих уровней и избранное сворачиваются одними и теми же воротами', () => {
    const group = slice('function renderGroup(', 'function renderSubgroup')
    const sub = slice('function renderSubgroup(group, child, index)', 'function renderSubAdd')
    const favorites = slice('function renderFavorites', 'function renderGroup')

    assert.match(group, /var collapsed = isCollapsed\(state, workspaceId, group\.id\)/)
    assert.match(group, /'data-collapsed': collapsed \? 'true' : 'false'/)
    assert.match(group, /collapsed \? null : renderSubgroupZone\(group, showChats \? children\.slice\(0, chatsAt\) : children, 0\)/)
    assert.match(group, /collapsed \|\| !showChats/)
    assert.match(group, /'data-pod-chats': ''/)
    assert.match(group, /collapsed \|\| !showChats \? null : renderSubgroupZone\(group, children\.slice\(chatsAt\), chatsAt\)/)
    assert.match(group, /collapsed \? null : renderSubAdd\(group\)/)

    assert.match(sub, /var collapsed = isCollapsed\(state, workspaceId, child\.id\)/)
    assert.match(sub, /'data-collapsed': collapsed \? 'true' : 'false'/)
    assert.match(sub, /collapsed \? null : renderSessions\(child\.id\)/)

    assert.match(favorites, /renderName\(\{ id: FAV_KEY, name: t\('panel\.favorites'\) \}, false\)/)
    assert.match(favorites, /collapsed \? null : renderSessions\(FAV_KEY\)/)
  })
})

/**
 * Имя карточки — и кнопка, и обычный текст: двойной/тройной клик не должен
 * выделять слово и абзац, а выделение мышью (hold-and-drag) и копирование
 * названия должны остаться.
 */
describe('имя карточки: выделение и клик', () => {
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  it('двойной и тройной клик гасятся, первый клик не трогается', () => {
    const name = slice('function renderName', 'function renderActs')
    // Отменяется только второй и следующие mousedown (detail 2, 3, …): слово и
    // абзац двойным/тройным кликом не выделяются.
    assert.match(name, /onMouseDown: function \(event\) \{\s*if \(event\.detail > 1\) event\.preventDefault\(\)\s*\}/)
    // Никакого безусловного гашения: иначе hold-and-drag не выделил бы ничего.
    const mousedown = name.slice(name.indexOf('onMouseDown'), name.indexOf('onClick'))
    assert.equal(mousedown.match(/preventDefault\(\)/g).length, 1)
    // Простое `user-select:none` — негодное решение: оно отняло бы выделение.
    assert.doesNotMatch(I.CSS, /\.pod-name\{[^}]*user-select/)
    assert.doesNotMatch(I.CSS, /\.pod-name-text\{[^}]*user-select/)
  })

  it('выделение мышью не сворачивает карточку', () => {
    const name = slice('function renderName', 'function renderActs')
    assert.match(name, /if \(hasTextSelection\(\)\) return\s*\n?\s*toggleCollapsed\(workspaceId, node\.id\)/)
    // Клавиатура (Enter/Space) по-прежнему переключает без всяких проверок.
    assert.match(name, /event\.key !== 'Enter' && event\.key !== ' '/)
  })

  it('hasTextSelection: пустое выделение и среда без getSelection — false', () => {
    const saved = WINDOW.getSelection
    try {
      delete WINDOW.getSelection
      assert.equal(I.hasTextSelection(), false, 'вне браузера выделения нет')
      WINDOW.getSelection = () => null
      assert.equal(I.hasTextSelection(), false)
      WINDOW.getSelection = () => ({ toString: () => '' })
      assert.equal(I.hasTextSelection(), false, 'пустое выделение — не выделение')
      WINDOW.getSelection = () => ({ toString: () => '\n  ' })
      assert.equal(I.hasTextSelection(), false, 'одни пробелы — тоже пусто')
      WINDOW.getSelection = () => ({ toString: () => 'LLM learning' })
      assert.equal(I.hasTextSelection(), true)
    } finally {
      if (saved === undefined) delete WINDOW.getSelection
      else WINDOW.getSelection = saved
    }
  })
})

describe('CSS-контракт', () => {
  /** Кусок исходника между двумя маркерами. */
  function slice(from, to) {
    const start = SOURCE.indexOf(from)
    assert.ok(start > 0, `нет ${from}`)
    const end = SOURCE.indexOf(to, start)
    assert.ok(end > start, `нет ${to} после ${from}`)
    return SOURCE.slice(start, end)
  }

  it('левая половина никак не тронута: делитель — только подсказка', () => {
    assert.match(I.CSS, /\[data-row-key\^="workspace:"\]\{position:relative\}/)
    assert.match(I.CSS, /\[data-row-key\^="workspace:"\]::after\{[^}]*pointer-events:none/)
    assert.doesNotMatch(I.CSS, /\[data-row-key\^="workspace:"\](?!::after)[^{]*\{[^}]*cursor/)
  })

  it('панель прижата к первому сайдбару и рисуется поверх', () => {
    assert.match(I.CSS, /\.pod-host\{position:absolute;top:0;bottom:0/)
    assert.match(I.CSS, /box-shadow:14px 0 34px/)
    // CSS-фон по умолчанию тоже плотный: полупрозрачный токен сайдбара лежит
    // на опаковой подложке — иначе без инлайн-стиля панель просвечивала бы.
    const host = I.CSS.match(/\.pod-host\{[^}]*\}/)[0]
    assert.match(host, /background:linear-gradient\(var\(--dsw-specific-sidebar-fill,transparent\),/)
    assert.match(host, /var\(--dsw-alias-bg-layer-1,#181e1f\)/)
  })

  it('цвет группы — линия слева у карточки, объединяющей группу и её сессии', () => {
    assert.match(I.CSS, /\.pod-group\{[^}]*border-left:3px solid/)
    assert.match(I.CSS, /\.pod-group\[data-colored="true"\]\{border-left-color:var\(--pod-color/)
  })

  it('цвет меняется и после создания: единственная кнопка — кружок в шапке', () => {
    const helpers = slice('function renderColorDot', 'function renderFavorites')

    // Точка перестала быть 9-пиксельной мишенью: 16px кнопка с кружком внутри,
    // у группы без цвета кружок пунктирный (видно, что цвет можно задать).
    assert.match(I.CSS, /\.pod-dot\{[^}]*width:16px[^}]*cursor:pointer/)
    assert.match(I.CSS, /\.pod-dot-face\{[^}]*background:var\(--pod-color,transparent\)/)
    assert.match(I.CSS, /\.pod-dot\[data-empty="true"\] \.pod-dot-face\{[^}]*border-style:dashed/)
    assert.match(helpers, /className: 'pod-dot-face'/)
    assert.match(helpers, /'data-empty': colored \? 'false' : 'true'/)

    // Палитра открывается из ОДНОГО места — кружка в шапке. Капли в полосе
    // действий больше нет: две кнопки на одно действие ставили вопрос, какая
    // из них «настоящая», а палитра всё равно общая.
    assert.match(SOURCE, /function togglePalette\(groupId\)\s*\{\s*setPaletteId\(paletteId === groupId \? null : groupId\)/)
    assert.equal(helpers.match(/togglePalette\(node\.id\)/g).length, 1)
    assert.equal(helpers.match(/className: 'pod-mini'/g).length, 1, 'в действиях — только карандаш')
    assert.match(helpers, /className: 'pod-mini danger'/)
    assert.doesNotMatch(helpers, /DropletGlyph/)
    assert.doesNotMatch(SOURCE, /function DropletGlyph\(props\)/)

    // Палитра подписана — «Цвет группы», а не безымянный ряд кружков.
    assert.match(helpers, /className: 'pod-palette-lab'/)
    assert.match(I.CSS, /\.pod-palette-lab\{/)

    // В поповере «в группу» тот же цвет — уже маркер, а не кнопка.
    assert.match(SOURCE, /className: 'pod-mark'/)
    assert.match(I.CSS, /\.pod-mark\{[^}]*width:9px/)

    // Карточки обоих уровней собираются одними и теми же хелперами.
    const group = slice('function renderGroup(', 'var groups = arrangeGroups(')
    assert.match(group, /renderColorDot\(group, false\)/)
    assert.match(group, /renderActs\(group, false\)/)
    assert.match(group, /renderColorDot\(child, true\)/)
    assert.match(group, /renderActs\(child, true\)/)
  })

  it('поповер выше кадрового оверлея (z-index слоя — 20)', () => {
    assert.match(I.CSS, /\.pod-pick\{position:fixed;z-index:2147483000/)
  })

  it('бросок сессии подсвечивает карточки: пунктир у всех, кольцо у цели', () => {
    assert.match(I.CSS, /\.pod-list\[data-session-drag="true"\] \.pod-group\{outline:1px dashed var\(--dsw-alias-state-business-primary/)
    assert.match(I.CSS, /\.pod-list \.pod-group\[data-drop-session="true"\]\{outline:2px solid var\(--dsw-alias-state-business-primary/)
  })

  it('никаких хешированных классов ядра', () => {
    assert.doesNotMatch(I.CSS, /_[A-Za-z0-9]{6}_/)
  })

  it('префикс pg- не переиспользуется: он принадлежит panels-grid', () => {
    // Стили обоих плагинов уезжают в <head> без скоупа. Префикс pg занят
    // panels-grid (2026-10-11): совпадение `.pg-btn` с padding:0 12px
    // схлопывало 13-пиксельные глифы шапки в нулевую ширину — иконки
    // edit/settings выглядели пустыми.
    assert.doesNotMatch(I.CSS, /\.pg-[a-z]/)
    assert.doesNotMatch(SOURCE, /className: '[^']*\bpg-[a-z]/)
    assert.doesNotMatch(SOURCE, /'data-pg-|--pg-[a-z]/)
    assert.match(I.CSS, /\.pod-btn\{/)
  })

  it('селектор порядка и pin оформлены токенами темы', () => {
    assert.match(I.CSS, /\.pod-sort\{[^}]*font-size:10px/)
    assert.match(I.CSS, /\.pod-session:hover \.pod-session-pin,/)
    assert.match(I.CSS, /\.pod-session-pin\[data-pinned="true"\]\{color:var\(--dsw-alias-state-business-primary/)
    assert.match(I.CSS, /\.pod-group\[data-fav="true"\]\{border-left-color:var\(--dsw-alias-state-warning-primary/)
  })

  it('прозрачная панель: только токен темы, без своих цветов', () => {
    assert.match(I.CSS, /\.pod-host\[data-translucent="true"\]\{backdrop-filter:blur\(12px\)/)
    assert.doesNotMatch(I.CSS, /\.pod-set[^{]*\{[^}]*background:#[0-9a-fA-F]{3,8}/)
    assert.match(I.CSS, /\.pod-set-range\{[^}]*accent-color:var\(--dsw-alias-brand-primary/)
  })
})

/**
 * Хранение на хосте: документ `state.json` — источник правды, localStorage —
 * кэш. Здесь проверяется то, что решается в браузере: план первого разговора
 * с хостом (`syncPlan`), объединение снимков (`mergeStates`), миграция
 * браузерного состояния, дебаунс отправки и поведение без маршрутов.
 * Сам файл и маршруты проверяются host-тестами (`test/store.test.js`,
 * `test/index.test.js`).
 */
describe('хранение на хосте', () => {
  /** Микро-ожидание: ответы маршрутов асинхронны, как сеть. */
  const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

  /** Группа в форме хранилища. */
  const GROUP = (id, name) => ({ id, name, color: null, children: [] })

  /** Ответ маршрута host-половины. */
  function routeResponse(payload, status = 200) {
    return { ok: status >= 200 && status < 300, status, json: async () => payload }
  }

  /** Подменить localStorage картой; вернуть карту и восстановление. */
  function stubStorage(initial = {}) {
    const map = new Map(Object.entries(initial))
    const original = globalThis.localStorage
    globalThis.localStorage = {
      getItem: (key) => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => { map.set(key, String(value)) },
      removeItem: (key) => { map.delete(key) },
    }
    return { map, restore: () => { globalThis.localStorage = original } }
  }

  /** Подменить fetch обработчиком; журнал запросов — в `calls`. */
  function stubFetch(handler) {
    const calls = []
    const original = globalThis.fetch
    globalThis.fetch = (path, init) => {
      const method = init && init.method ? init.method : 'GET'
      const body = init && init.body !== undefined ? JSON.parse(init.body) : undefined
      calls.push({ path, method, body })
      return Promise.resolve(handler(path, method, body))
    }
    return { calls, restore: () => { globalThis.fetch = original } }
  }

  /** Включить браузерную ветку: без `window.location` канал выключен. */
  function browserWindow() {
    WINDOW.location = { origin: 'http://127.0.0.1:3080' }
    return () => { delete WINDOW.location }
  }

  it('syncPlan: таблица решений первого разговора с хостом', () => {
    assert.equal(I.syncPlan({ exists: false, localHasData: false }), 'idle')
    assert.equal(I.syncPlan({ exists: false, localHasData: true }), 'push')
    assert.equal(I.syncPlan({ exists: true, localEdited: true, localHasData: true, localSavedAt: 10, hostSavedAt: 20 }), 'merge')
    assert.equal(I.syncPlan({ exists: true, localHasData: false, localSavedAt: 0, hostSavedAt: 20 }), 'adopt')
    // Кэш без отметки — состояние «до хоста»: его нельзя выбрасывать.
    assert.equal(I.syncPlan({ exists: true, localHasData: true, localSavedAt: 0, hostSavedAt: 20 }), 'merge')
    assert.equal(I.syncPlan({ exists: true, localHasData: true, localSavedAt: 10, hostSavedAt: 20 }), 'adopt')
    assert.equal(I.syncPlan({ exists: true, localHasData: true, localSavedAt: 30, hostSavedAt: 20 }), 'merge')
    assert.equal(I.syncPlan({ exists: true, localHasData: true, localSavedAt: 20, hostSavedAt: 20 }), 'adopt')
    assert.equal(I.syncPlan(undefined), 'idle')
  })

  it('hasData: пустой снимок не создаёт файл на хосте', () => {
    assert.equal(I.hasData(I.emptyState()), false)
    assert.equal(I.hasData({ workspaces: { w1: { groups: [], assignments: {}, favorites: [], pinned: {}, notes: {} } }, seen: {} }), false)
    assert.equal(I.hasData({ workspaces: {}, seen: { s1: 1 } }), true)
    assert.equal(I.hasData({ workspaces: { w1: { groups: [GROUP('g1', 'G')], assignments: {}, favorites: [], pinned: {}, notes: {} } }, seen: {} }), true)
  })

  it('mergeStates ничего не теряет: объединение по id и по ключу', () => {
    const local = I.normalizeState({
      workspaces: {
        w1: {
          groups: [{ id: 'g1', name: 'Mine', color: '#e06666', children: [{ id: 'c1', name: 'Child' }] }],
          assignments: { s1: 'g1' },
          favorites: ['s9'],
          notes: { s1: 'заметка своя' },
          pinned: { g1: ['s1'] },
        },
      },
      settings: { sidebarOpacity: 0.5 },
      seen: { s1: 100 },
      sorts: { 'w1\u0000g1': 'name' },
    })
    const remote = I.normalizeState({
      workspaces: {
        w1: {
          groups: [
            { id: 'g1', name: 'Theirs', color: null, children: [{ id: 'c2', name: 'Other' }] },
            { id: 'g2', name: 'Remote' },
          ],
          assignments: { s2: 'g2' },
          favorites: ['s1'],
          notes: { s2: 'заметка чужая' },
        },
      },
      settings: { sidebarOpacity: 1 },
      seen: { s2: 200 },
      sorts: { 'w1\u0000g1': 'updated' },
    })
    const merged = I.mergeStates(local, remote)
    const entry = merged.workspaces.w1
    // Поля узла — локальные, дети и чужие узлы — добавлены.
    assert.deepEqual(entry.groups.map((group) => group.id), ['g1', 'g2'])
    assert.equal(entry.groups[0].name, 'Mine')
    assert.equal(entry.groups[0].color, '#e06666')
    assert.deepEqual(entry.groups[0].children.map((child) => child.id), ['c1', 'c2'])
    assert.equal(entry.assignments.s1, 'g1')
    assert.equal(entry.assignments.s2, 'g2')
    // Избранное объединено, но назначение сильнее — s1 в группе.
    assert.deepEqual(entry.favorites, ['s9'])
    assert.equal(entry.notes.s1, 'заметка своя')
    assert.equal(entry.notes.s2, 'заметка чужая')
    assert.equal(merged.settings.sidebarOpacity, 0.5)
    assert.equal(merged.seen.s1, 100)
    assert.equal(merged.seen.s2, 200)
    assert.equal(merged.sorts['w1\u0000g1'], 'name')
  })

  it('новый origin принимает документ хоста и не отправляет ничего', async () => {
    const host = I.normalizeState({
      workspaces: { w1: { groups: [GROUP('g1', 'Release')], assignments: { s1: 'g1' } } },
    })
    const storage = stubStorage()
    const fetchStub = stubFetch((path) =>
      path === I.HOST_STATE_PATH
        ? routeResponse({ ok: true, exists: true, rev: 4, savedAt: 2000, state: host })
        : routeResponse({ ok: true, rev: 5, savedAt: 2500 }))
    const restoreWindow = browserWindow()
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(5)
      assert.equal(fetchStub.calls.length, 1)
      assert.equal(fetchStub.calls[0].method, 'GET')
      assert.equal(fresh.__internals.groupsStore.get().workspaces.w1.groups[0].name, 'Release')
      assert.equal(fresh.__internals.syncStore.get().mode, 'host')
      // Кэш получил отметку ХОСТА: следующий старт не решит, что браузер новее.
      assert.equal(Number(storage.map.get(I.STORAGE_STAMP_KEY)), 2000)
      assert.ok(JSON.parse(storage.map.get(I.STORAGE_KEY)).workspaces.w1)
    } finally {
      fetchStub.restore()
      storage.restore()
      restoreWindow()
    }
  })

  it('миграция: браузерное состояние уезжает на пустой хост', async () => {
    const local = I.normalizeState({
      workspaces: { w1: { groups: [GROUP('g1', 'Release')], assignments: { s1: 'g1' } } },
    })
    const storage = stubStorage({ [I.STORAGE_KEY]: JSON.stringify(local), [I.STORAGE_STAMP_KEY]: '5000' })
    const posts = []
    const fetchStub = stubFetch((path, method, body) => {
      if (path === I.HOST_STATE_PATH) return routeResponse({ ok: true, exists: false, rev: 0, savedAt: 0, state: null })
      posts.push(body)
      return routeResponse({ ok: true, rev: 1, savedAt: 6000 })
    })
    const restoreWindow = browserWindow()
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(10)
      assert.equal(fetchStub.calls.filter((call) => call.method === 'POST').length, 1)
      assert.equal(posts[0].rev, 0)
      assert.equal(posts[0].state.workspaces.w1.groups[0].id, 'g1')
      assert.equal(fresh.__internals.sync.rev, 1)
      assert.equal(Number(storage.map.get(I.STORAGE_STAMP_KEY)), 6000)
      assert.equal(fresh.__internals.syncStore.get().mode, 'host')
    } finally {
      fetchStub.restore()
      storage.restore()
      restoreWindow()
    }
  })

  it('браузер новее хоста: снимки объединяются и уезжают одной записью', async () => {
    const local = I.normalizeState({ workspaces: { w1: { groups: [GROUP('gA', 'From browser')] } } })
    const host = I.normalizeState({ workspaces: { w1: { groups: [GROUP('gB', 'From host')] } } })
    const storage = stubStorage({ [I.STORAGE_KEY]: JSON.stringify(local), [I.STORAGE_STAMP_KEY]: '9000' })
    const posts = []
    const fetchStub = stubFetch((path, method, body) => {
      if (path === I.HOST_STATE_PATH) return routeResponse({ ok: true, exists: true, rev: 2, savedAt: 8000, state: host })
      posts.push(body)
      return routeResponse({ ok: true, rev: 3, savedAt: 9500 })
    })
    const restoreWindow = browserWindow()
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(10)
      assert.equal(posts.length, 1)
      assert.equal(posts[0].rev, 2)
      const ids = posts[0].state.workspaces.w1.groups.map((group) => group.id)
      assert.deepEqual(ids, ['gA', 'gB'])
      assert.deepEqual(fresh.__internals.groupsStore.get().workspaces.w1.groups.map((group) => group.id), ['gA', 'gB'])
      assert.equal(Number(storage.map.get(I.STORAGE_STAMP_KEY)), 9500)
    } finally {
      fetchStub.restore()
      storage.restore()
      restoreWindow()
    }
  })

  it('409 сводится объединением и повторяется с ревизией хоста', async () => {
    const local = I.normalizeState({ workspaces: { w1: { groups: [GROUP('gA', 'From browser')] } } })
    const host = I.normalizeState({ workspaces: { w1: { groups: [GROUP('gB', 'From host')] } } })
    const conflicting = I.normalizeState({ workspaces: { w1: { groups: [GROUP('gB', 'From host'), GROUP('gC', 'From third tab')] } } })
    const storage = stubStorage({ [I.STORAGE_KEY]: JSON.stringify(local), [I.STORAGE_STAMP_KEY]: '0' })
    const posts = []
    const fetchStub = stubFetch((path, method, body) => {
      if (path === I.HOST_STATE_PATH) return routeResponse({ ok: true, exists: true, rev: 5, savedAt: 12000, state: host })
      posts.push(body)
      if (posts.length === 1) {
        return routeResponse({ ok: false, error: { code: 'conflict', message: 'конфликт ревизий' }, rev: 6, savedAt: 13000, state: conflicting }, 409)
      }
      return routeResponse({ ok: true, rev: 7, savedAt: 14000 })
    })
    const restoreWindow = browserWindow()
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(30)
      assert.deepEqual(posts.map((body) => body.rev), [5, 6])
      assert.deepEqual(fresh.__internals.groupsStore.get().workspaces.w1.groups.map((group) => group.id).sort(), ['gA', 'gB', 'gC'])
      assert.equal(fresh.__internals.sync.rev, 7)
      assert.equal(Number(storage.map.get(I.STORAGE_STAMP_KEY)), 14000)
      assert.equal(fresh.__internals.syncStore.get().mode, 'host')
    } finally {
      fetchStub.restore()
      storage.restore()
      restoreWindow()
    }
  })

  it('без маршрутов живёт на одном localStorage', async () => {
    const local = I.normalizeState({ workspaces: { w1: { groups: [GROUP('g1', 'Release')] } } })
    const storage = stubStorage({ [I.STORAGE_KEY]: JSON.stringify(local), [I.STORAGE_STAMP_KEY]: '5000' })
    const fetchStub = stubFetch(() => routeResponse({ ok: false, error: { code: 'not-found', message: 'HTTP 404' } }, 404))
    const restoreWindow = browserWindow()
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(10)
      assert.equal(fetchStub.calls.filter((call) => call.method === 'POST').length, 0)
      assert.equal(fresh.__internals.sync.supported, false)
      assert.equal(fresh.__internals.syncStore.get().mode, 'local')
      assert.equal(fresh.__internals.groupsStore.get().workspaces.w1.groups[0].id, 'g1')
    } finally {
      fetchStub.restore()
      storage.restore()
      restoreWindow()
    }
  })

  it('серия правок уезжает одним запросом (дебаунс)', async () => {
    const storage = stubStorage()
    const posts = []
    const fetchStub = stubFetch((path, method, body) => {
      if (path === I.HOST_STATE_PATH) return routeResponse({ ok: true, exists: false, rev: 0, savedAt: 0, state: null })
      posts.push(body)
      return routeResponse({ ok: true, rev: posts.length, savedAt: 1000 + posts.length })
    })
    const restoreWindow = browserWindow()
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(5)
      fresh.__internals.setSidebarOpacity(0.5)
      fresh.__internals.setSidebarOpacity(0.6)
      fresh.__internals.setSidebarOpacity(0.7)
      await tick(I.PUSH_DELAY_MS + 120)
      assert.equal(posts.length, 1)
      assert.equal(posts[0].state.settings.sidebarOpacity, 0.7)
      assert.equal(fresh.__internals.sync.rev, 1)
    } finally {
      fetchStub.restore()
      storage.restore()
      restoreWindow()
    }
  })

  it('без window.location канал не включается и fetch не трогается', async () => {
    const storage = stubStorage()
    const fetchStub = stubFetch(() => routeResponse({ ok: true, exists: false, rev: 0, savedAt: 0, state: null }))
    try {
      const { exports: fresh } = loadBundle()
      fresh.apply(fakeCtx().ctx)
      await tick(5)
      assert.equal(fetchStub.calls.length, 0)
      assert.equal(fresh.__internals.sync.enabled, false)
    } finally {
      fetchStub.restore()
      storage.restore()
    }
  })

  it('настройки показывают, где лежит документ', () => {
    const { renderToStaticMarkup } = ReactDomServer
    const { ctx, registrations } = fakeCtx()
    bundle.apply(ctx)
    const card = registrations.find((entry) => entry.definition.name === 'plugins.row.config')
    I.syncStore.set({ mode: 'host' })
    try {
      const page = renderToStaticMarkup(React.createElement(card.component, { view: 'page' }))
      assert.match(page, /data-pod-storage="host"/)
      assert.match(page, /Host document/)
    } finally {
      I.syncStore.set({ mode: 'local' })
    }
    const local = renderToStaticMarkup(React.createElement(card.component, { view: 'page' }))
    assert.match(local, /data-pod-storage="local"/)
    assert.match(local, /This browser only/)
  })
})

describe('localStorage', () => {
  it('ключ версионирован', () => {
    assert.equal(I.STORAGE_KEY, 'dsh-podgroups.v1')
  })

  it('битый JSON не роняет чтение', () => {
    const original = globalThis.localStorage
    globalThis.localStorage = { getItem: () => '{not json' }
    try {
      assert.deepEqual(I.loadState(), I.emptyState())
    } finally {
      globalThis.localStorage = original
    }
  })

  it('сохранение ошибок записи не бросает', () => {
    const original = globalThis.localStorage
    globalThis.localStorage = { setItem: () => { throw new Error('quota') } }
    try {
      assert.doesNotThrow(() => I.saveState(I.emptyState()))
    } finally {
      globalThis.localStorage = original
    }
  })
})

describe('порядок групп, статус строки и меню «ещё»', () => {
  const WORKSPACE = { workspaceId: 'w', title: 'Проект', sessionIds: ['s1', 's2', 's3'] }
  const HOUR = 60 * 60 * 1000

  function harness(extra = {}) {
    const workspaces = {
      list: {
        getSnapshot: () => ({
          items: [WORKSPACE],
          archivedSessionIds: extra.archived === undefined ? [] : extra.archived,
        }),
        subscribe: () => () => {},
      },
    }
    const sessions = {
      list: {
        getSnapshot: () => ({ byId: extra.byId === undefined ? {} : extra.byId }),
        subscribe: () => () => {},
      },
    }
    const services = { workspaces, sessions }
    if (extra.uiWorkspace !== undefined) services.uiWorkspace = extra.uiWorkspace
    const { ctx, registrations } = fakeCtx(services)
    bundle.apply(ctx)
    const overlay = registrations.find((entry) => entry.definition.name === 'shell.overlay')
    assert.ok(overlay, 'панель не зарегистрирована')
    return overlay
  }

  function renderPanel(overlay, state, props = {}) {
    I.groupsStore.set(state)
    I.overlayStore.set({ workspaceId: 'w' })
    try {
      return ReactDomServer.renderToStaticMarkup(React.createElement(overlay.component, props))
    } finally {
      I.overlayStore.set({ workspaceId: null })
      I.groupsStore.set(I.emptyState())
    }
  }

  function stateWith(groups, extra = {}) {
    return I.normalizeState(Object.assign({
      v: 1,
      workspaces: { w: { groups, assignments: extra.assignments === undefined ? {} : extra.assignments } },
    }, extra.top === undefined ? {} : extra.top))
  }

  it('шпаргалка режимов: manual по умолчанию, ручной не пишется в состояние', () => {
    assert.deepEqual(I.GROUP_SORT_MODES, ['manual', 'updated', 'created'])
    const empty = I.emptyState()
    assert.deepEqual(empty.groupSorts, {})
    assert.equal(I.groupSortOf(empty, 'w'), 'manual')

    const sorted = I.setWorkspaceGroupSortIn(empty, 'w', 'created')
    assert.deepEqual(sorted.groupSorts, { w: 'created' })
    assert.equal(I.groupSortOf(sorted, 'w'), 'created')
    assert.deepEqual(I.setWorkspaceGroupSortIn(sorted, 'w', 'manual').groupSorts, {})

    // Мусор и чужой воркспейс не принимаются, повтор ничего не пересобирает.
    assert.equal(I.setWorkspaceGroupSortIn(empty, 'w', 'name'), empty)
    assert.equal(I.setWorkspaceGroupSortIn(sorted, 'w', 'created'), sorted)
  })

  it('карта порядка групп переживает нормализацию и объединение, но не чужой воркспейс', () => {
    const state = I.normalizeState({
      workspaces: { w: { groups: [{ id: 'g', name: 'G' }] } },
      groupSorts: { w: 'updated', gone: 'created', bad: 'name' },
    })
    assert.deepEqual(state.groupSorts, { w: 'updated' })

    const merged = I.mergeStates(
      { workspaces: { w: { groups: [{ id: 'g', name: 'G' }] } }, groupSorts: { w: 'created' } },
      { workspaces: { w: { groups: [{ id: 'g', name: 'G' }] } }, groupSorts: { w: 'created' } },
    )
    assert.equal(I.groupSortOf(merged, 'w'), 'created')
  })

  it('arrangeGroups: manual — порядок массива, даты — новые сверху, ничьи разводит ручной порядок', () => {
    const groups = [
      { id: 'a', name: 'A', createdAt: 100, touchedAt: 100 },
      { id: 'b', name: 'B', createdAt: 300, touchedAt: 300 },
      { id: 'c', name: 'C', createdAt: 200, touchedAt: 200 },
    ]
    const manual = I.arrangeGroups(groups, 'manual', {}, {}, {})
    assert.deepEqual(manual.map((group) => group.id), ['a', 'b', 'c'])
    assert.deepEqual(I.arrangeGroups(groups, 'created', {}, {}, {}).map((group) => group.id), ['b', 'c', 'a'])
    assert.deepEqual(I.arrangeGroups(groups, 'updated', {}, {}, {}).map((group) => group.id), ['b', 'c', 'a'])

    // Равные метки сохраняют ручной порядок, а не «как лёг массив».
    const tied = I.arrangeGroups([
      { id: 'x', name: 'X', createdAt: 100 },
      { id: 'y', name: 'Y', createdAt: 100 },
    ], 'created', {}, {}, {})
    assert.deepEqual(tied.map((group) => group.id), ['x', 'y'])
  })

  it('активность сессий группы и её подгрупп — это и есть «последнее изменение»', () => {
    const byId = {
      s1: { id: 's1', title: 'S1', updatedAt: 5000 },
      s2: { id: 's2', title: 'S2', updatedAt: 9000 },
    }
    const group = { id: 'g', name: 'G', createdAt: 1000, touchedAt: 1000, children: [{ id: 'sub', name: 'Sub', createdAt: 1500 }] }
    const stamps = I.nodeStamps(group, byId, { s1: 'g', s2: 'sub' }, {})
    assert.equal(stamps.updated, 9000, 'активность подгруппы двигает группу')
    assert.equal(stamps.created, 1000)

    // Своих дат нет (старая группа): создание оценивается первой сессией,
    // а не нулём и не текущим временем.
    const legacy = I.nodeStamps({ id: 'g2', name: 'Old' }, { s1: byId.s1 }, { s1: 'g2' }, { s1: 400 })
    assert.equal(legacy.created, 400)
    assert.equal(legacy.updated, 5000)
  })

  it('новая группа и новая подгруппа получают даты, а правка карточки двигает «изменение»', () => {
    const created = I.addGroup(I.emptyState(), 'w', { id: 'g', name: 'G' })
    const group = created.workspaces.w.groups[0]
    assert.ok(group.createdAt > 0, 'дата создания записана')
    assert.equal(group.createdAt, group.touchedAt)

    const withSub = I.addSubgroupIn(created, 'w', 'g', { id: 'sub', name: 'Sub' })
    const parent = withSub.workspaces.w.groups[0]
    const child = I.childrenOf(parent)[0]
    assert.ok(child.createdAt > 0, 'дата создания подгруппы записана')
    assert.ok(parent.touchedAt >= group.touchedAt, 'родитель помечен изменённым')

    const renamed = I.renameNodeIn(withSub, 'w', 'g', 'Новое имя')
    assert.ok(renamed.workspaces.w.groups[0].touchedAt >= parent.touchedAt)

    const painted = I.setNodeColorIn(withSub, 'w', 'sub', '#57b26a')
    assert.ok(I.childrenOf(painted.workspaces.w.groups[0])[0].touchedAt > 0)

    const assigned = I.assignToGroup(withSub, 'w', 's1', 'g')
    assert.ok(assigned.workspaces.w.groups[0].touchedAt > 0)
  })

  it('относительное время — те же пороги, что у ядра', () => {
    const now = 1000 * HOUR
    assert.equal(I.relativeTime(now - 30 * 1000, now).unit, 'now')
    assert.deepEqual(I.relativeTime(now - 3 * 60 * 1000, now), { unit: 'minutes', n: 3 })
    assert.deepEqual(I.relativeTime(now - 5 * HOUR, now), { unit: 'hours', n: 5 })
    assert.deepEqual(I.relativeTime(now - 8 * 24 * HOUR, now), { unit: 'days', n: 8 })
    assert.deepEqual(I.relativeTime(now - 60 * 24 * HOUR, now), { unit: 'months', n: 2 })
    assert.deepEqual(I.relativeTime(now - 800 * 24 * HOUR, now), { unit: 'years', n: 2 })
    assert.equal(I.timeLabel(now - 3 * 60 * 1000, now, (key, params) => (params === undefined ? key : key + ':' + params.n)), 'time.minutes:3')
  })

  it('статус строки: ожидание важнее работы, работа важнее «закончила, но не открыта»', () => {
    const t = (key) => key
    assert.equal(I.sessionStatusOf(undefined, t).state, 'idle')
    assert.equal(I.sessionStatusOf({ running: undefined, completed: false }, t).state, 'idle')
    assert.equal(I.sessionStatusOf({ running: true }, t).state, 'ongoing')
    assert.equal(I.sessionStatusOf({ completionUnread: true }, t).state, 'done')
    assert.equal(I.sessionStatusOf({ running: true, completionUnread: true }, t).state, 'ongoing')
    assert.equal(I.sessionStatusOf({ running: true, pendingInteraction: { kind: 'approval' } }, t).state, 'warning')
    assert.equal(I.sessionStatusOf({ pendingInteraction: { kind: 'plan-review' } }, t).label, 'status.planReview')
    assert.equal(I.sessionStatusOf({ pendingInteraction: { kind: 'question' } }, t).label, 'status.waitingAnswer')
    assert.equal(I.sessionStatusOf({ pendingInteraction: { kind: 'unknown' } }, t).label, 'status.waitingApproval')
    // У ожидания есть короткая подпись — она замещает счётчик, как в ядре.
    assert.equal(I.sessionStatusOf({ pendingInteraction: { kind: 'approval' } }, t).compact, 'status.compact.approval')
    assert.equal(I.sessionStatusOf({ running: true }, t).compact, undefined)
    assert.equal(I.sessionStatusOf(undefined, t).compact, undefined)
  })

  it('отказ «идёт работа» — это вопрос, а не ошибка', () => {
    const busy = Object.assign(new Error('busy'), {
      name: 'WorkspaceArchiveError',
      rpcError: { code: 'workspace/session-active', message: 'busy', details: { activity: [{ kind: 'turn' }] } },
    })
    assert.deepEqual(I.archiveActivityOf(busy), [{ kind: 'turn' }])
    assert.equal(I.archiveActivityOf(new Error('busy')), null)
    assert.equal(I.archiveActivityOf(Object.assign(new Error('x'), { name: 'WorkspaceArchiveError', rpcError: { code: 'other' } })), null)
  })

  it('панель: селектор порядка групп, грip заблокирован вне manual', () => {
    const overlay = harness()
    const manual = renderPanel(overlay, stateWith([
      { id: 'g1', name: 'Первая группа', createdAt: 10 },
      { id: 'g2', name: 'Вторая группа', createdAt: 20 },
    ]))
    assert.match(manual, /class="pod-gsort"/)
    assert.match(manual, /<option value="manual"[^>]*selected/)
    assert.match(manual, /<option value="updated">Last modified<\/option>/)
    assert.match(manual, /<option value="created">Created<\/option>/)
    assert.match(manual, /data-locked="false"/)
    // Ручной порядок — порядок массива.
    assert.ok(manual.indexOf('Первая группа') < manual.indexOf('Вторая группа'))

    const byCreated = renderPanel(overlay, stateWith([
      { id: 'g1', name: 'Первая группа', createdAt: 10 },
      { id: 'g2', name: 'Вторая группа', createdAt: 20 },
    ], { top: { groupSorts: { w: 'created' } } }))
    assert.ok(byCreated.indexOf('Вторая группа') < byCreated.indexOf('Первая группа'), 'свежая группа сверху')
    assert.match(byCreated, /<option value="created"[^>]*selected/)
    assert.match(byCreated, /data-locked="true"/)

    // Перетаскивание выключено тем же режимом, что и грip.
    assert.match(SOURCE, /function beginDrag\(event, groupId, index\) \{\n        if \(groupSort !== GROUP_SORT_MODES\[0\]\) return/)
    assert.match(SOURCE, /function moveByKeyboard\(event, groupId, index\) \{\n        if \(groupSort !== GROUP_SORT_MODES\[0\]\) return/)
  })

  it('строка группы: точка статуса, счётчик времени, архив и «ещё» из фабрики ядра', () => {
    const now = Date.now()
    const overlay = harness({
      byId: {
        s1: { id: 's1', title: 'Идущая сессия', updatedAt: now - 3 * 60 * 1000 },
        s2: { id: 's2', title: 'Завершённая сессия', updatedAt: now - 8 * 24 * HOUR },
        s3: { id: 's3', title: 'Архивная сессия', updatedAt: now - 60 * 1000 },
      },
      archived: ['s3'],
    })
    const state = stateWith(
      [{ id: 'g', name: 'Группа', createdAt: 10 }],
      { assignments: { s1: 'g', s2: 'g', s3: 'g' } },
    )
    const statuses = new Map([
      ['s1', { running: true }],
      ['s2', { completionUnread: true }],
      ['s3', { running: undefined }],
    ])
    const html = renderPanel(overlay, state, {
      useSessionStatus: (selector) => selector(statuses),
      renderFactorySlot: (name, props) => props === undefined
        ? null
        : React.createElement('button', {
          type: 'button',
          className: props.className,
          'aria-label': props.label,
          'data-factory': name,
          'data-target': props.target.value.sessionId,
        }),
    })

    // Статус: спиннер у идущей, зелёная точка у незакрытой завершённой.
    assert.match(html, /data-status="ongoing"/)
    assert.match(html, /pod-state-spin/)
    assert.match(html, /data-status="done"/)
    assert.match(html, /aria-label="Completed"/)

    // Счётчик времени — шкала ядра, а не сырая дата.
    assert.match(html, /class="pod-session-time"[^>]*>3min</)
    assert.match(html, /class="pod-session-time"[^>]*>8d</)

    // Архив: у живой строки — «архивировать», у архивной — «разархивировать»,
    // и открывать архивную строка не пытается.
    assert.match(html, /class="pod-session-arch"[^>]*aria-label="Archive session: Идущая сессия"/)
    assert.match(html, /data-archived="true"/)
    assert.match(html, /aria-label="Unarchive session: Архивная сессия"/)
    assert.match(html, /aria-label="Archived: unarchive to open: Архивная сессия"/)

    // «Ещё» — штатная фабрика контекстного меню на цель session.
    assert.match(html, /data-factory="contextMenu.button"/)
    assert.match(html, /data-target="s1"/)
    assert.match(html, /class="pod-session-more"/)
    assert.match(SOURCE, /factorySlot\('contextMenu\.button', \{/)
    assert.match(SOURCE, /target: \{ kind: 'session', value: \{ sessionId: row\.id, displayTitle: row\.title \} \}/)
  })

  it('ожидание человека замещает счётчик короткой подписью', () => {
    const now = Date.now()
    const overlay = harness({ byId: { s1: { id: 's1', title: 'Ждущая сессия', updatedAt: now - 3 * 60 * 1000 } } })
    const state = stateWith([{ id: 'g', name: 'Группа' }], { assignments: { s1: 'g' } })
    const html = renderPanel(overlay, state, {
      useSessionStatus: (selector) => selector(new Map([['s1', { pendingInteraction: { kind: 'plan-review' } }]])),
    })
    assert.match(html, /class="pod-session-time" data-compact="true" aria-hidden="true"[^>]*>Plan review</)
    assert.doesNotMatch(html, />3min</)
  })

  it('без стандартных пропсов панель работает: ни точки состояния, ни «ещё»', () => {
    const overlay = harness({ byId: { s1: { id: 's1', title: 'Сессия', updatedAt: Date.now() } } })
    const state = stateWith([{ id: 'g', name: 'Группа' }], { assignments: { s1: 'g' } })
    const html = renderPanel(overlay, state)
    assert.match(html, /Сессия/)
    assert.match(html, /class="pod-session-arch"/)
    assert.doesNotMatch(html, /pod-session-more/)
    assert.doesNotMatch(html, /pod-state-spin/)
  })

  it('архивация спрашивает согласия только на «идёт работа» и повторяет вызов с stopActivity', () => {
    assert.match(SOURCE, /nav\.archiveSession\(sessionId\)/)
    assert.match(SOURCE, /nav\.archiveSession\(sessionId, \{ stopActivity: true \}\)/)
    assert.match(SOURCE, /setArchiveAsk\(\{/)
    assert.match(SOURCE, /t\('archive\.ask'\)/)
    assert.match(SOURCE, /archiveSession\(archiveAsk\.sessionId, true, archiveAsk\.title\)/)
    assert.match(SOURCE, /function unarchiveSession\(sessionId\)[\s\S]*?nav\.unarchiveSession\(sessionId\)/)
  })

  it('клик по пункту общего меню не закрывает панель', () => {
    assert.match(SOURCE, /if \(target\.closest\('\[role="menu"\]'\) !== null\) return/)
  })

  it('стили новых элементов — только со своим префиксом', () => {
    for (const rule of ['.pod-state-dot', '.pod-state-spin', '.pod-session-time', '.pod-session-arch', '.pod-session-more', '.pod-gsort', '.pod-ask']) {
      assert.ok(I.CSS.includes(rule), `нет правила ${rule}`)
    }
    assert.match(I.CSS, /@keyframes pod-state-spin\{to\{transform:rotate\(360deg\)\}\}/)
    assert.match(I.CSS, /\.pod-grip\[data-locked="true"\]\{cursor:default;opacity:\.35\}/)
    const foreign = I.CSS.match(/\.(pg|dsh|ds|ima)-/g)
    assert.equal(foreign, null, `чужой префикс в стилях: ${foreign}`)
  })
})
