import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Schedule } from '../src/main/schedule.js'
import { Settings } from '../src/main/settings.js'

// 2026-12-14 is a Monday (getDay 1)
const at = (day, hours, minutes) => new Date(2026, 11, day, hours, minutes)

test(`schedule rules are checked and tidied`, () => {
  assert.deepEqual(Schedule.clean_rule({ time: `7:05`, preset: ` news `, days: [5, 1, 1] }), { time: `07:05`, preset: `news`, days: [1, 5] })
  assert.deepEqual(Schedule.clean_rule({ time: `23:59`, preset: `night` }), { time: `23:59`, preset: `night`, days: [] })
  assert.equal(Schedule.clean_rule({ time: `24:00`, preset: `a` }), undefined)
  assert.equal(Schedule.clean_rule({ time: `12:60`, preset: `a` }), undefined)
  assert.equal(Schedule.clean_rule({ time: `noon`, preset: `a` }), undefined)
  assert.equal(Schedule.clean_rule({ time: `12:00`, preset: `` }), undefined)
  assert.equal(Schedule.clean_rule({ time: `12:00`, preset: `a`, days: [7] }), undefined)
  assert.equal(Schedule.clean_rule(null), undefined)

  // One broken rule refuses the whole list
  assert.equal(Schedule.clean([{ time: `08:00`, preset: `a` }, { time: `x`, preset: `b` }]), undefined)
  assert.equal(Schedule.clean(`08:00`), undefined)
  assert.deepEqual(Settings.clean(`schedule`, []), [])
  assert.equal(Settings.clean(`schedule`, [{ time: `x` }]), undefined)
})

test(`the rule in effect is the one that started last`, () => {
  let rules = Schedule.clean([
    { time: `07:00`, preset: `morning` },
    { time: `09:00`, preset: `work`, days: [1, 2, 3, 4, 5] },
    { time: `22:00`, preset: `night` },
  ])

  assert.equal(Schedule.due(rules, at(14, 8, 30)).rule.preset, `morning`)
  assert.equal(Schedule.due(rules, at(14, 9, 0)).rule.preset, `work`)
  assert.equal(Schedule.due(rules, at(14, 23, 0)).rule.preset, `night`)

  // Before the first rule of the day, last night's rule is still in effect
  let early = Schedule.due(rules, at(15, 3, 0))
  assert.equal(early.rule.preset, `night`)
  assert.equal(early.key, `2026-12-14 22:00 night`)

  // Saturday has no work rule
  assert.equal(Schedule.due(rules, at(19, 12, 0)).rule.preset, `morning`)
})

test(`each start of a rule has its own key, and no rules mean nothing is due`, () => {
  let rules = Schedule.clean([{ time: `07:00`, preset: `morning` }])
  let monday = Schedule.due(rules, at(14, 7, 0))
  let later = Schedule.due(rules, at(14, 18, 0))
  let tuesday = Schedule.due(rules, at(15, 7, 0))
  assert.equal(monday.key, later.key)
  assert.notEqual(monday.key, tuesday.key)
  assert.equal(Schedule.due([], at(14, 7, 0)), null)

  // A rule only on Sundays is found from the Saturday after it
  let sunday = Schedule.clean([{ time: `10:00`, preset: `brunch`, days: [0] }])
  assert.equal(Schedule.due(sunday, at(19, 12, 0)).key, `2026-12-13 10:00 brunch`)
})

test(`renaming a preset renames it in the schedule`, () => {
  let rules = Schedule.clean([{ time: `07:00`, preset: `a` }, { time: `08:00`, preset: `b` }])
  assert.deepEqual(Schedule.rename(rules, `a`, `c`).map((r) => r.preset), [`c`, `b`])
})
