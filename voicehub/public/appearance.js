// 与同域的主站共享外观选择，首屏和 Nuxt 水合后的页面读取同一个值。
;(() => {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    let mode
    try {
      mode = localStorage.getItem('cpu-appearance-mode-v1')
    } catch {}
    const dark = mode === 'dark' || (mode !== 'light' && media.matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#262624' : '#faf9f5')
  }

  apply()
  media.addEventListener?.('change', apply)
  window.addEventListener('storage', event => {
    if (event.key === 'cpu-appearance-mode-v1' || event.key === null) apply()
  })
  window.addEventListener('pageshow', apply)
})()
