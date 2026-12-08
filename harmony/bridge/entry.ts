import { installIosNativeAuthBridge, installIosNextScheduleBridge } from "../../web/src/utils/iosNextScheduleBridge";
import { installNativeLoginSchools } from "../../web/src/utils/nativeLoginSchools";
import { isNativeScheduleShell, liveApp, useAuthStore, useJwxtStore, useSiteStore } from "./adapters";
import { installHarmonyEditor } from './editor';
import { installHarmonySharing } from './sharing';
import { installHarmonyCouple } from './couple';
import { installHarmonyDorm } from './dorm';
import { installHarmonyAgenda } from './agenda';
import { installHarmonyExams } from './exams';
import { installHarmonyShellObserver } from './shell';
import { installHarmonyHeader } from './header';
import { installHarmonyNavigation } from './navigation';

if (isNativeScheduleShell() && (window as any).CPUTimeNative) {
  installHarmonyShellObserver();
  installHarmonyEditor();
  installHarmonySharing();
  installHarmonyCouple();
  installHarmonyDorm();
  // The live site's 日程 bridge is only for CPUTimeNative/ user agents; this shell brings its own.
  installHarmonyAgenda();
  installHarmonyExams();
  let attempts = 0;
  let loginInstalled = false;
  const install = () => {
    const host = window as any;
    installHarmonyNavigation();
    installHarmonyHeader();
    // The live site does not install native bridges for this shell (its user
    // agent has no CPUTimeNative/), so the login page's school choice and
    // scan verification come from this bundle, for guests too.
    if (!loginInstalled && useAuthStore() && useSiteStore()) {
      loginInstalled = true;
      installIosNativeAuthBridge(useAuthStore());
      installNativeLoginSchools();
    }
    if (typeof host.CPUTimeNativeScheduleFetch === "function") {
      host.CPUTimeNative.ready?.();
      return;
    }
    if (useAuthStore()) {
      if (useJwxtStore()) {
        installIosNextScheduleBridge(liveApp().config.globalProperties.$router, { fastRefresh: true });
      } else {
        // Guest home pages may never instantiate the academic store. They must
        // show the login state, not fail while waiting for a nonexistent store.
        const unsubscribe = useAuthStore().$subscribe(() => host.CPUTimeNative.authChanged?.(), { detached: true });
        host.CPUTimeNativeScheduleFetch = async (semester?: string, week?: string, force?: boolean) => {
          for (let n = 0; n < 12 && useAuthStore().isLoggedIn && !useJwxtStore(); n++) {
            await new Promise(resolve => setTimeout(resolve, 250));
          }
          if (!useJwxtStore()) return { version: 1, auth: { authenticated: false } };
          unsubscribe?.();
          installIosNextScheduleBridge(liveApp().config.globalProperties.$router, { fastRefresh: true });
          return host.CPUTimeNativeScheduleFetch(semester, week, force);
        };
        host.CPUTimeNative.openWebRoute = (path: string) => liveApp().config.globalProperties.$router.push(path);
        host.CPUTimeNative.ready?.();
      }
      return;
    }
    if (++attempts < 120) setTimeout(install, 250);
    else host.CPUTimeNative.ready?.(); // surface the explicit error, never stay loading forever
  };
  install();
}
