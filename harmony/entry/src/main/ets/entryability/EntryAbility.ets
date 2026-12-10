import UIAbility from '@ohos.app.ability.UIAbility';
import AbilityConstant from '@ohos.app.ability.AbilityConstant';
import Want from '@ohos.app.ability.Want';
import window from '@ohos.window';
import { APP_URL, destinationUrlForDeepLink, sharedPagePathForDeepLink } from '../common/AppConfig';
import { refreshAllScheduleForms } from '../common/ScheduleWidgetService';
import { requestNativeScheduleOpen } from '../schedule/NativeScheduleHost';
import { promptAppUpdate } from '../common/AppUpdatePrompt';

export default class EntryAbility extends UIAbility {
  private mainWindow?: window.Window;

  private updateSafeInsets(): void {
    if (!this.mainWindow) return;
    const system = this.mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
    const navigation = this.mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
    AppStorage.setOrCreate('systemTopInsetPx', system.topRect.height);
    AppStorage.setOrCreate('systemBottomInsetPx', Math.max(system.bottomRect.height, navigation.bottomRect.height));
  }
  private applyWant(want: Want, initial: boolean): void {
    const routedUrl = String(want.parameters?.targetUrl ?? '');
    const deepLinkUrl = destinationUrlForDeepLink(want.uri || routedUrl);
    if (initial) {
      AppStorage.setOrCreate('launchUrl', APP_URL);
      AppStorage.setOrCreate('nativeTab', 2);
    }
    // 网页上的“在 App 中打开”：页面起来、登录确认后由 Index 打开（见 openAppLink）。
    const appLinkPath = sharedPagePathForDeepLink(want.uri);
    if (appLinkPath) {
      AppStorage.setOrCreate('appLinkPath', appLinkPath);
      return;
    }
    if (deepLinkUrl) {
      AppStorage.set('nativeTab', 2);
      requestNativeScheduleOpen();
      // A desktop shortcut (shortcuts_config.json): 今日课表, 添加日程 or 找共同空闲.
      const shortcut = /[?&]action=(today|agendaList|agenda|free)/.exec(want.uri || routedUrl);
      if (shortcut) AppStorage.setOrCreate('scheduleShortcut', shortcut[1]);
    }
  }

  onCreate(want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    AppStorage.setOrCreate('appForeground', true);
    AppStorage.setOrCreate('abilityContext', this.context);
    this.applyWant(want, true);
    void refreshAllScheduleForms(this.context).catch(() => undefined);
  }

  onNewWant(want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    this.applyWant(want, false);
  }

  onForeground(): void {
    AppStorage.setOrCreate('appForeground', true);
    // 应用市场的新版本：等启动画面和课表先出来，再弹系统更新提示。
    setTimeout(() => void promptAppUpdate(this.context), 4000);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    void windowStage.getMainWindow().then(async (mainWindow) => {
      this.mainWindow = mainWindow;
      await mainWindow.setWindowLayoutFullScreen(true);
      this.updateSafeInsets();
      mainWindow.on('avoidAreaChange', () => this.updateSafeInsets());
      windowStage.loadContent('pages/Index');
    }).catch(() => windowStage.loadContent('pages/Index'));
  }

  onWindowStageDestroy(): void {
    this.mainWindow?.off('avoidAreaChange');
    this.mainWindow = undefined;
  }

  onBackground(): void { AppStorage.setOrCreate('appForeground', false); }
}
