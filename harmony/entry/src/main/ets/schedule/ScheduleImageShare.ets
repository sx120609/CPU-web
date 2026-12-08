import fs from '@ohos.file.fs';
import fileUri from '@ohos.file.fileuri';
import image from '@ohos.multimedia.image';
import util from '@ohos.util';
import common from '@ohos.app.ability.common';
import { systemShare } from '@kit.ShareKit';
import { uniformTypeDescriptor } from '@kit.ArkData';

// Pictures handed to the share panel (iOS 4.22 NativeShareFiles). Each export gets a folder of its own
// under the cache, so two exports with the same name never overwrite each other, and the folder goes as
// soon as the share panel closes. Whatever an interrupted session left behind is swept at the next launch.
const SHARE_FOLDER: string = 'cputime-share-v1';
// The folder pictures went into before, all in one place.
const OLD_SHARE_FOLDER: string = 'share';

// A newer export makes an older one still being drawn give up.
let exportGeneration: number = 0;

function removeFolder(path: string): void {
  try {
    if (fs.accessSync(path)) fs.rmdirSync(path);
  } catch (_) {}
}

/** Clears every exported picture at launch, when no share panel can still be open. */
export function removeAbandonedShareFiles(context: common.Context): void {
  removeFolder(`${context.cacheDir}/${SHARE_FOLDER}`);
  removeFolder(`${context.cacheDir}/${OLD_SHARE_FOLDER}`);
}

/**
 * Draws `builder` off screen (componentSnapshot), saves it as a PNG in a folder of its own and opens
 * the system share panel with it; the folder is deleted when the panel closes. Resolves to '' or a
 * message to show.
 */
export async function shareSnapshotImage(context: common.UIAbilityContext, ui: UIContext, builder: CustomBuilder,
  name: string): Promise<string> {
  const generation = ++exportGeneration;
  let pixels: image.PixelMap | undefined = undefined;
  const packer = image.createImagePacker();
  const folder = `${context.cacheDir}/${SHARE_FOLDER}/${util.generateRandomUUID(false)}`;
  let handedOver = false;
  try {
    pixels = await ui.getComponentSnapshot().createFromBuilder(builder, 320, true);
    const data = await packer.packToData(pixels, { format: 'image/png', quality: 100 });
    if (generation !== exportGeneration) return '';
    fs.mkdirSync(folder, true);
    const path = `${folder}/${name}`;
    const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
    try { fs.writeSync(file.fd, data); } finally { fs.closeSync(file); }
    const shared = new systemShare.SharedData({ utd: uniformTypeDescriptor.UniformDataType.PNG, uri: fileUri.getUriFromPath(path) });
    const controller = new systemShare.ShareController(shared);
    // Shared or not, the picture goes once the panel closes.
    controller.on('dismiss', () => removeFolder(folder));
    await controller.show(context, { selectionMode: systemShare.SelectionMode.SINGLE,
      previewMode: systemShare.SharePreviewMode.DETAIL });
    handedOver = true;
    return '';
  } catch (_) {
    return '分享图片暂时生成不了，请重试';
  } finally {
    if (!handedOver) removeFolder(folder);
    void packer.release();
    if (pixels) void pixels.release();
  }
}
