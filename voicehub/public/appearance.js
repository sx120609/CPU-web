// 与同域的主站共享外观选择，首屏和 Nuxt 水合后的页面读取同一个值。
;(() => {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const root = document.documentElement
  const ua = window.navigator?.userAgent || ''
  const native = /CPUTimeNative\//i.test(ua)
  const platform = !native || /CPUWebHarmonyApp/i.test(ua) ? 'mobile'
    : /CPUWebNextApp/i.test(ua) ? 'next'
    : /CPUWebScheduleApp|Android/i.test(ua) ? 'android' : 'ios'
  const frame = {
    ios: ['#ffffff', '#000000'],
    android: ['#f7f8f6', '#111416'],
    next: ['#f3f4f3', '#0e0f10'],
  }[platform]
  if (frame) {
    root.style.setProperty('--cpu-frame-light', frame[0])
    root.style.setProperty('--cpu-frame-dark', frame[1])
  }
  const compact = window.matchMedia('(max-width: 768px), (pointer: coarse) and (max-width: 1023px)')
  const phone = native || /iPhone|iPod|Android.*Mobile|CPUWeb(?:Flutter|Harmony|IOS|Schedule)App/i.test(ua)
  const apply = () => {
    let mode
    try {
      mode = localStorage.getItem('cpu-appearance-mode-v1')
    } catch {}
    const dark = mode === 'dark' || (mode !== 'light' && media.matches)
    const mobile = phone || compact.matches
    root.dataset.theme = dark ? 'dark' : 'light'
    if (mobile) root.dataset.cpuMobilePalette = platform
    else delete root.dataset.cpuMobilePalette
    const colors = frame || (mobile ? ['#f2f3f5', '#0e1012'] : ['#faf9f5', '#262624'])
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors[Number(dark)])
  }

  apply()
  media.addEventListener?.('change', apply)
  compact.addEventListener?.('change', apply)
  window.addEventListener('storage', event => {
    if (event.key === 'cpu-appearance-mode-v1' || event.key === null) apply()
  })
  window.addEventListener('pageshow', apply)
})()
