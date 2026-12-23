// H6/H7 stays one selectable compound until north/south building numbers are verified.
// The dated imagery supports two tall end blocks and a low connecting volume.
export const GRADUATE_RESIDENCE = Object.freeze({
  name: '文正苑6、7号楼',
  modelTowerRoof: 25.6,
  modelTowerParapet: 0.9,
  modelLinkRoof: 4.5,
  modelLinkParapet: 0.55,
  checkedOn: '2026-12-23',
  sources: [
    { title: '学工处：文正苑·经纬社区（H4–H7）', url: 'https://xgc.cpu.edu.cn/81/3f/c18000a229695/page.htm' },
    { title: '学校：研究生公寓四期交付与实景照片（2024-08-23）', url: 'https://www.cpu.edu.cn/32/b3/c4132a209587/page.htm' },
    { title: 'Esri World Imagery：校园东北侧影像', url: 'https://www.arcgis.com/apps/mapviewer/index.html?basemap=satellite&center=118.9187,31.9066&level=19' },
  ],
});

// Roof outlines: satellite measurement 2026-12, +-1.5 m. Two straight slabs and a one-storey hall that curves along the
// forecourt between them; its depth, the stair and every height are modeling estimates.
export const GRADUATE_PARTS = Object.freeze([
  { role: 'north', p: [[507, -372], [574, -372], [574, -352], [507, -352]] },
  { role: 'link', p: [[511, -352], [527, -352], [529, -343], [537, -336], [545, -329], [563, -316], [566, -314], [566, -302], [556, -307], [541, -318], [529, -328], [518, -339], [512.5, -346]] },
  { role: 'south', p: [[566, -314], [630, -314], [630, -293], [566, -293]] },
  { role: 'stair', p: [[574, -373], [577, -373], [577, -362], [574, -362]] },
  { role: 'wing', p: [[630, -319], [637, -319], [637, -303], [630, -303]] },
]);

export function graduateVolumes(parts = GRADUATE_PARTS) {
  const c = GRADUATE_RESIDENCE;
  return parts.map(({ role, p }) => {
    const low = role === 'link' || role === 'wing', roof = low ? c.modelLinkRoof : c.modelTowerRoof, parapet = low ? c.modelLinkParapet : c.modelTowerParapet;
    return { role, p, roof, parapet, minY: 0, maxY: roof + parapet };
  });
}
