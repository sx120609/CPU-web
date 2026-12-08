# electron-builder 的 NSIS 自定义片段（一键安装包）。
#
# 这个文件是源文件（UTF-8），由 scripts/prepare-nsis.cjs 生成带 BOM 的
# build/installer.nsh —— NSIS 的 Unicode 安装器读不带 BOM 的 UTF-8 会把中文变乱码。
#
# 0.3.34 之前发的是 portable 自解压壳 + 自己画的 Electron 安装页（electron/self-install.ts），
# 由应用自己用 PowerShell 关旧进程、用 reg.exe 写卸载项、复制文件。那套动作正是
# Defender 和 SmartScreen 最警惕的形态，所以换回标准的 NSIS 安装包。
#
# 落点不变：%LOCALAPPDATA%\Programs\cpu-web-desktop，老用户就地覆盖升级。
# 这里只做一件事：把旧自装器留下的痕迹收拾掉，免得「应用和功能」里出现两个药大拾间。

# 定义了 customCheckAppRunning 之后 electron-builder 就不再引入 getProcessInfo.nsh，
# 而下面最后仍要交回它原来的 _CHECK_APP_RUNNING，所以这里自己引入（已引入过就跳过）。
!ifndef GetProcessInfo
  !include "getProcessInfo.nsh"
  Var pid
!endif

# 自动更新时，客户端先拉起安装包、半秒后才退出。默认检查一看到应用还在跑，就弹
# 「正在运行，点确定关闭」并停在那里，用户看到的是应用消失、只剩一个对话框。
# 这里先给它几秒自己退出（每查一次进程要起一次 PowerShell，所以只查 4 次）；
# 还在的话（比如用户开着应用又双击了安装包），再走 electron-builder 原来的询问与关闭流程。
!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  StrCpy $R8 0
  cpuWaitAppExit:
    !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R9
    ${if} $R9 == 0
    ${andIf} $R8 < 4
      Sleep 1000
      IntOp $R8 $R8 + 1
      Goto cpuWaitAppExit
    ${endIf}
  !insertmacro _CHECK_APP_RUNNING
!macroend

!macro customInstall
  # 旧自装器写的卸载项（键名就是目录名）。NSIS 自己的卸载项用 GUID 作键名，不会误删。
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\cpu-web-desktop"

  # 更早的版本用产品全名建过快捷方式；现在统一叫「药大拾间」，旧名字的删掉，免得开始菜单里有两个
  Delete "$DESKTOP\药大拾间桌面端.lnk"
  Delete "$SMPROGRAMS\药大拾间桌面端.lnk"
!macroend

!macro customUnInstall
  # 卸载时同样清掉旧自装器的卸载项，以免卸完还在「应用和功能」里留一条点不动的记录
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\cpu-web-desktop"
  Delete "$DESKTOP\药大拾间桌面端.lnk"
  Delete "$SMPROGRAMS\药大拾间桌面端.lnk"
!macroend
