// The native navigation bar and tab bar are already excluded from h.
// Estimate for the first frame, then use the rendered grid position. This
// also handles multi-line error messages, shared schedules and custom terms.
function weekHeight(screen, periods, extras, top) {
  const {wide,split,h,readOnly} = screen
  const measured = Number.isFinite(top) && top > 0
  const header = measured ? Math.ceil(top) + 10 :
    (split ? 163 : wide ? 204 : 174) + (readOnly ? 58 : 0)
  const minimum = wide ? (h < 740 ? 33 : 42) : 39
  const available = h - header
  // Each visible note has a 40px tap area and a 4px row gap.
  const noteSpace = wide && !split && extras ? Math.min(extras,3) * 44 + 16 : 0
  const reserve = Math.min(noteSpace,Math.max(0,available-minimum*periods))
  return Math.max(minimum,Math.min(96,Math.floor((available-reserve)/periods)))
}

function weekKey(screen, periods, extras) {
  const {w,h,readOnly,origin,termLabel,warn,error,calibration,loading} = screen
  return JSON.stringify([w,h,readOnly,origin,termLabel,warn,error,calibration,loading,periods,Math.min(3,extras)])
}

// Keep the selected day's entries accessible next to a five- or six-row
// calendar. Compact windows show the remaining count by the date number.
function calendarLimit(screen, days) {
  if (!screen.split || !days) return 3
  const perRow = (screen.h - (screen.readOnly ? 220 : 165)) / (days/7)
  return perRow >= 100 ? 3 : perRow >= 81 ? 2 : 1
}

module.exports = {weekHeight,weekKey,calendarLimit}
