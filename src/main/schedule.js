// Schedule rules: "from this time on, on these days, show this preset". Pure, so it can be tested.
// A rule is {time: `HH:MM`, preset: name, days: [0-6]}, with 0 for Sunday as in Date.getDay;
// no days means every day.
export const Schedule = {}
Schedule.max_rules = 50
Schedule.max_name = 200

// Check one rule. Returns a clean copy, or undefined if it is not acceptable.
Schedule.clean_rule = (rule) => {
  if (!rule || typeof rule !== `object`) {
    return undefined
  }

  let time = typeof rule.time === `string` ? rule.time.trim() : ``
  let match = time.match(/^(\d{1,2}):(\d{2})$/)
  let preset = typeof rule.preset === `string` ? rule.preset.trim() : ``
  let days = rule.days === undefined ? [] : rule.days

  if (!match || parseInt(match[1]) > 23 || parseInt(match[2]) > 59) {
    return undefined
  }

  if (!preset || preset.length > Schedule.max_name || !Array.isArray(days)) {
    return undefined
  }

  if (!days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) {
    return undefined
  }

  return { time: `${match[1].padStart(2, `0`)}:${match[2]}`, preset, days: [...new Set(days)].sort() }
}

// Check a list of rules. Returns the clean list, or undefined if any rule is broken.
Schedule.clean = (list) => {
  if (!Array.isArray(list) || list.length > Schedule.max_rules) {
    return undefined
  }

  let rules = list.map(Schedule.clean_rule)
  return rules.every(Boolean) ? rules : undefined
}

// Minutes since midnight of a `HH:MM` time
Schedule.minutes = (time) => {
  let [h, m] = time.split(`:`).map((part) => parseInt(part))
  return h * 60 + m
}

// The rule in effect at a date: the one that started last, looking back up to a week.
// Returns {rule, key} or null. The key names this start of the rule (its day and time),
// so the caller acts once per start, even if the rule is the same as yesterday's.
Schedule.due = (rules, date) => {
  let now = date.getHours() * 60 + date.getMinutes()

  for (let back = 0; back <= 7; back++) {
    let day = new Date(date.getFullYear(), date.getMonth(), date.getDate() - back)
    let best = null

    for (let rule of rules) {
      let start = Schedule.minutes(rule.time)
      let on_day = rule.days.length === 0 || rule.days.includes(day.getDay())

      // Today only rules that already started count; earlier days count whole
      if (!on_day || (back === 0 && start > now)) {
        continue
      }

      if (!best || start >= Schedule.minutes(best.time)) {
        best = rule
      }
    }

    if (best) {
      let stamp = `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`
      return { rule: best, key: `${stamp} ${best.time} ${best.preset}` }
    }
  }

  return null
}

// Rules with a preset's name changed, for when the preset is renamed
Schedule.rename = (rules, old_name, new_name) => {
  return rules.map((rule) => (rule.preset === old_name ? { ...rule, preset: new_name } : rule))
}
