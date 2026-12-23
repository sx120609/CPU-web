# 三维校园

江宁校区的三维模型，入口在 `/services/tools/yaoda-can-fly/campus-3d`（旧地址 `/services/tools/campus-3d` 会跳转），也可以从「校历与地图 → 校园地图」或服务工具卡片「三维校园」进入。路径放在 `yaoda-can-fly` 前缀下，是因为已发布的 Android / iOS 壳只对这个前缀隐藏顶栏和底栏。

模型按 OpenStreetMap、卫星影像和实景照片还原，**非官方**，位置与通行以校内指引为准。页面保留「非官方三维模型」声明和 OpenStreetMap 署名，不内嵌卫星影像。唯一虚构的东西是过山车「胶囊飞车」，见下文。

## 能做什么

- **鸟瞰**：拖动平移、右键或 Ctrl + 拖动旋转倾斜、滚轮缩放；搜索楼宇和宿舍楼号，点建筑看简介；切换四季与昼夜、水面反射、2D 视图，量距离，小地图定位。
- **导览**：按站点自动飞行，逐个停留环绕。
- **自由探索**：第一人称在校园里走，楼、墙、围栏、柱子、车和行人都有碰撞；进湖可以游泳（冬天结冰）；停着的汽车可以开，路边停着的自行车可以骑。
- **过山车**：走到兴药楼东侧的站台就能坐，也可以从地点列表里选它。

| 操作 | 电脑 | 手机 |
|---|---|---|
| 移动 | WASD，Shift 冲刺，C 蹲，空格跳 | 左侧摇杆，推出圈外冲刺 |
| 看四周 | 鼠标（指针锁定） | 右侧拖动 |
| 查看建筑 / 上车 / 骑车 | 准星对准或靠近后按 E | 点建筑；靠近车辆时点「上车 / 骑车」提示 |
| 开车 | WASD，空格手刹，V 切换视角，E 下车 | 单摇杆：推向哪边就往哪开，往回推先刹车再倒车，松手缓停 |
| 骑车 | WASD，空格跳，B 打铃，V 切换视角，E 下车 | 单摇杆，往回推掉头 |
| 坐过山车 | 站台上按 E 上车；V 切换第一排、车尾、轨道旁视角，鼠标看四周，E 下车；到站后空格再坐一次 | 点「坐过山车」提示；「视角」「下车」按钮，拖动看四周 |
| 暂停 / 退出 | Esc | 退出按钮 |

## 过山车

「胶囊飞车」是**虚构设施**，现实校园里没有，也没有建设计划。凡是提到它的地方都要写明这一点（地点卡片、导览和这里都是），不要写成学校的建筑或规划。

- 一圈约 4.6 km、三分半钟，最快约 130 km/h，最高 50 米。轨道、支柱和车身都有碰撞，能从下面走过去。
- 「画面选项 → 过山车」可以关掉，关掉后模型、标签、列表、小地图上的线、碰撞和上车提示一起消失。
- 系统开了「减少动态效果」时，默认从轨道旁看，也不做视野拉伸。
- `rollerCoaster.js` 只算数字（线路、倾斜、速度和受力），`coasterScene.js` 建模型和支柱，乘坐、镜头和仪表在 `app.js` 与 `ui.js`。支柱会避开路面、硬质地面和建筑自动找落点，树、绿篱、路灯和长椅再给支柱让位，所以它排在种树之前生成。
- 测试：`campus3dCoasterLayout.test.mjs`、`campus3dCoasterRide.test.mjs`。挪动建筑、桥或道路后要重跑，确认没有东西伸进列车的净空。

## 联机

自由探索时能看到同时在逛的其他人（走路、游泳、开车、骑车、坐过山车都会同步），头顶显示名字，画面上显示在线人数。登录用户显示站内昵称，游客显示「游客123」这类随机名，被封禁的账号不能联机。暂停面板里可以开「隐身」：自己照样看得到别人，别人看不到你。

接口在 `server/src/routes/campus3dPresence.ts`：

| 接口 | 说明 |
|---|---|
| `POST /api/tools/campus-3d/presence/join` | 可选登录；返回 `sid`、`key`（只给本人）、对外的随机 `pid` 和名字 |
| `POST /api/tools/campus-3d/presence/sync` | 约每 250 ms 一次，上报 `[x, y, z, 朝向, 模式, 颜色, 速度]` 与是否隐身；返回附近 600 m 内最近的 40 人。模式：0 走路、1 游泳、2 开车、3 骑车、4 坐过山车 |
| `POST /api/tools/campus-3d/presence/leave` | 离开 |

- 只存在内存里，不写数据库，不留轨迹；12 秒没有上报就算离开，同时最多 400 人。
- 别人只拿得到随机 `pid` 和名字，拿不到账号 id、`sid` 或 `key`；`key` 用定长比较校验。
- 用短轮询而不是 WebSocket / SSE：nginx 只对 `/agent` 做协议升级，前面还有 CDN，而且准入控制会把长连接算作挂起请求。前端走站点自己的 `request` 封装，带 `suppressErrorMessage` 和 `preserveResponseCache`，高频同步既不弹错，也不会把别的接口缓存标成过期。
- 测试：`server/tests/campus3dPresence.test.ts`。

## 代码组织

- `web/src/views/services/Campus3D.vue` 建一个 Shadow DOM，把场景挂进去并传入联机适配器；站点样式和场景样式互不影响。
- `web/src/views/services/campus3d/` 就是**源文件，直接改**。它最早由仓库外的建模工程（cpu-jiangning-3d）导出，那边已经不再同步，不要再从那里覆盖过来。`app.js`、`ui.js`、`style.css` 用 CRLF 换行。
  - `app.js` 场景、镜头和操作；`ui.js` 界面；`placeMetadata.js` 地点卡片的说明和来源；`sportsGrounds.js`、`stadiumStand.js`、`researchCenters.js`、`graduateResidences.js`、`constructionSites.js`、`coveredAccess.js`、`pedestrianRoutes.js` 各管一类建筑或规则。
  - `osm-data.json`、`osm-outer.json` 是 2021 年的地图快照；`images.js`、`cover.jpg` 是图片。
- 界面要过站点的 CSP：不允许内联脚本、启用 Trusted Types（`innerHTML` 经过 DOMPurify，会剥掉 SVG），所以全部用 DOM 调用搭建；构建产物可能从 CDN 域名加载，所以要上传到 WebGL 的图片都内联成 data URL，避免画布被污染。
- 依赖 npm 的 `three@0.160.0`。

### 按现状修正校园（corrections/）

地图快照和现状不一样的地方写在 `corrections/` 里：`north.js`、`east.js`、`south.js`、`centre.js` 四个片区，加上它们引用的细分文件。能写什么、怎么写，见 `corrections/index.js` 开头的说明。

- **不要改冻结的输入**：`osm-data.json` 和 `app.js` 里的 NE、EXTRA、PLAZAS、XY、GATE、ZONES、ACTIVITY_CENTER 等常量。全校的树、灌木、单车和停着的车都由同一串随机数撒出来，改动其中一处会让所有东西换位置。`campus3dCorrections.test.mjs` 用哈希守着它们。
- 场景里有两份校园：LEGACY 只用来推进随机数，另一份才是画出来、能走的。撒点时先按 LEGACY 走完，再按现状去掉压在路上、楼里、水里的，所以在过滤条件里加限制是安全的，多取或少取一次随机数不行。
- 依据的先后：用户指正和实景照片、学校通知、卫星影像、OpenStreetMap。卫星影像用来定位置、轮廓和地面，影像里被树盖住的东西不能当作没有。估计出来的尺寸不要在卡片里写成事实；改过轮廓的 OSM 建筑，来源写「OpenStreetMap，按卫星影像修正」。
- 卫星影像只供对照，不进仓库，也不进页面。
- 楼面、旗杆、校门、桥和场地的依据记在 `docs/campus3d-spatial-sources.json`（建筑细节见 `buildingDetailFromPhotographs`）；照片和卫星图只在本地用，不进仓库。没有照片的立面做得简单，高度多为估计。
- 路灯按道路边线排，再由 `seatLamps` 挪到最近的路沿外，挪不开的就不立；测试保证车行道上和楼里没有灯杆。停着的车、单车也有同样的检查。
- 改完布局后运行 `node tools/campus3d-spatial-inventory.mjs`，重新生成 `docs/campus3d-spatial-inventory.json`；新出现的汉字可能要重建字体子集，`fontSubset` 测试会提示。

## 性能

- 画面在 GPU 上用 WebGL2 渲染。电脑上：场景 4 倍 MSAA、半分辨率 GTAO、4096 阴影贴图（步行时每 64 ms、坐过山车时每 32 ms、其余每 120 ms 更新，太阳或范围变了立即更新）、水面反射、夜间泛光，最后在调色锐化 pass 里完成色调映射和 sRGB 输出。帧率持续偏低时依次关 GTAO、降阴影分辨率、关水面反射。手机默认低画质：2 倍 MSAA，不开阴影、GTAO 和水面反射。
- 只有场景本身走 MSAA，后面的全屏 pass 都写普通目标；GTAO 直接乘进当前帧，不再先复制一份。
- 建筑合并成按材质分的大网格，顶点做了索引；颜色、粗糙度不同但没有专用贴图的材质再合并成一次绘制，颜色和光泽写进顶点（`mergePlain.js` 的 `mergePlain`）；所有招牌拼进同一张图（`mergeSigns`）。夜里会亮、透明或自带着色代码的材质不参与合并。
- 不同物体落在同一平面上的面由 `coplanar.js` 错开：只动平面上真正重叠的面，每一堆单独计数，最多移 2.5 厘米。
- 夜里的灯光不用真实光源：`nightLight.js` 把每盏路灯、每个入口照亮的范围画进一张俯视图，所有材质在着色时读一次，和窗户同时亮。没有路灯模型的入口和广场列在 `corrections/nightPlaces.js`，片区文件也可以用 `K.light` 添加；亮度是估计。
- 修剪绿篱用 `corrections/square.js` 的 `hedge(K, 色调, 颜色)` 取材质名，再照常交给 `addPrism`、`addBox`、`addCyl`、`addRibbon`；圆角、起伏的顶面由 `app.js` 的 `addHedge` 生成，碰撞按原来的方块算。
- 行人和汽车只把视野（放宽 40°，并检查影子落点）里的实例交给 GPU。
- 准星、悬停、点击和落脚点检测用 16 m 网格索引做射线检测，不对全部约 60 万个建筑三角形逐个求交。
- 高画质下各视角每帧约 500 到 820 次绘制调用、270 到 500 万个三角形，低画质约 170 到 260 次、80 到 120 万个。加东西时并进现有的合并缓冲或实例，不要新开材质。
- 判断点在哪座桥、哪块地上（`groundAt`、`onBridge`）先比外框再算多边形，行人每帧都要用，别绕开。
- 加载时画校园地面最久。它分几遍画，中间让出主线程；地面和遮罩用不走 GPU 的画布（`cpuCanvas`），因为显存紧张时 Chrome 会悄悄丢掉 GPU 画布上的图形，草坪变灰。阴影类的底图用小尺寸画完再放大。
- 贴图在树木模型建好后就先交给显卡（`sendTextures`），脚本接着做后面的事；再早会被后面读回画布的步骤拖住。
- 树、行人、车辆按距离和视野分级；近处草丛只在镜头低时生成。
