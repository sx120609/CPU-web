import type { OrganicMechanism } from "./contract";

// 内置机理。只写带编号的结构和讲解，箭头由浏览器里的程序推。
export interface OrganicLibraryItem extends OrganicMechanism { /** 问题里必须出现的反应名；光提到同样的底物不算。 */ must: RegExp; tags: string[]; keywords: string[]; /** 有就用它作回答，没有只写一句标题。 */ intro?: string }
export const ORGANIC_LIBRARY: OrganicLibraryItem[] = [
  {
    id: "sn2", must: /sn2|双分子亲核取代/u, title: "SN2 亲核取代", subtitle: "(R)-2-溴丁烷 + HS⁻", tags: ["取代", "立体化学"], keywords: ["sn2", "取代", "2-溴丁烷", "构型翻转", "瓦尔登"],
    steps: [{
      title: "背面进攻，溴同时离去", conditions: "DMF",
      reactants: ["[SH-:1]", "[CH3:2][C@H:3]([CH2:4][CH3:5])[Br:6]"], products: ["[CH3:2][C@@H:3]([CH2:4][CH3:5])[SH:1]", "[Br-:6]"],
      why: "硫的孤对电子多、碱性弱，是好的亲核试剂。C–Br 的反键轨道在溴的背面，所以只能从背面进攻，成键和断键同时发生，中心碳像雨伞一样翻过去，R 变成 S。",
    }],
  },
  {
    id: "e2", must: /e2|双分子消除/u, title: "E2 消除", subtitle: "2-溴-2-甲基丁烷 + EtO⁻", tags: ["消除"], keywords: ["e2", "消除", "查依采夫", "2-溴-2-甲基丁烷", "乙醇钠"],
    steps: [{
      title: "夺 β-H、成双键、溴离去同时发生", conditions: "EtOH，加热",
      reactants: ["[CH3:20][CH2:21][O-:1]", "[H:9][CH:2]([CH3:7])[C:3]([CH3:5])([CH3:6])[Br:4]"], products: ["[CH3:20][CH2:21][O:1][H:9]", "[CH3:7][CH:2]=[C:3]([CH3:5])[CH3:6]", "[Br-:4]"],
      why: "叔碳的背面被挡住，SN2 不行。乙氧基是强碱，夺走 β-H，C–H 的电子压成双键，把溴推走。H 和 Br 要反式共平面。夺取代基多的碳上的 H，得到更稳定的 2-甲基-2-丁烯（查依采夫规则）。",
    }],
  },
  {
    id: "addition", must: /氰醇|hcn|氢氰酸|氰化|氰根|亲核加成/u, title: "羰基亲核加成", subtitle: "丙酮 + HCN，生成氰醇", tags: ["加成", "羰基"], keywords: ["羰基", "加成", "氰醇", "丙酮", "hcn", "氰化"],
    steps: [
      {
        title: "氰根进攻羰基碳", conditions: "CN⁻（催化量）",
        reactants: ["[N:1]#[C-:2]", "[CH3:3][C:4]([CH3:5])=[O:6]"], products: ["[N:1]#[C:2][C:4]([CH3:3])([CH3:5])[O-:6]"],
        why: "羰基氧吸电子，羰基碳带部分正电。氰根的碳用孤对电子进攻羰基碳，π 电子全部推到氧上，碳由 sp² 变成 sp³。",
      },
      {
        title: "烷氧负离子夺取质子", conditions: "HCN",
        reactants: ["[N:1]#[C:2][C:4]([CH3:3])([CH3:5])[O-:6]", "[H:10][C:11]#[N:12]"], products: ["[N:1]#[C:2][C:4]([CH3:3])([CH3:5])[O:6][H:10]", "[C-:11]#[N:12]"],
        why: "烷氧负离子的共轭酸是醇，pKa 约 16；HCN 的 pKa 约 9.2，所以质子转移顺利进行。同时放出新的氰根，继续下一轮。",
      },
    ],
  },
  {
    id: "nitration", must: /硝化/u, title: "苯的硝化", subtitle: "HNO₃ / H₂SO₄", tags: ["芳香亲电取代"], keywords: ["硝化", "苯", "芳香", "亲电取代", "硝酸", "混酸"],
    steps: [
      {
        title: "硝酸被质子化", conditions: "H₂SO₄",
        reactants: ["[O-:1][N+:2](=[O:3])[O:4][H:10]", "[H:11][O:20][S:21](=[O:22])(=[O:23])[OH:24]"], products: ["[O-:1][N+:2](=[O:3])[O+:4]([H:10])[H:11]", "[O-:20][S:21](=[O:22])(=[O:23])[OH:24]"],
        why: "硫酸比硝酸更强，把质子给了硝酸的羟基氧。质子化以后，羟基变成好的离去基——水。",
      },
      {
        title: "失水生成硝鎓离子", conditions: "",
        reactants: ["[O-:1][N+:2](=[O:3])[O+:4]([H:10])[H:11]"], products: ["[O:1]=[N+:2]=[O:3]", "[H:10][O:4][H:11]"],
        why: "氧负离子的孤对电子压下来形成 N=O，水带着 N–O 键的电子离去，得到直线形的 NO₂⁺。它才是真正的亲电试剂。",
      },
      {
        title: "苯环进攻 NO₂⁺，生成 σ 络合物", conditions: "慢步骤",
        reactants: ["[O:1]=[N+:2]=[O:3]", "[cH:31]1[cH:32][cH:33][cH:34][cH:35][cH:36]1"], products: ["[CH:31]1([N+:2](=[O:1])[O-:3])[CH:32]=[CH:33][CH:34]=[CH:35][CH+:36]1"],
        why: "苯环的 π 电子进攻缺电子的氮，N=O 的 π 电子推到氧上。苯环暂时失去芳香性，正电荷分散在环上，这一步能垒最高。",
      },
      {
        title: "失去质子，恢复芳香性", conditions: "",
        reactants: ["[C:31]1([H:12])([N+:2](=[O:1])[O-:3])[CH:32]=[CH:33][CH:34]=[CH:35][CH+:36]1", "[O-:20][S:21](=[O:22])(=[O:23])[OH:24]"], products: ["[c:31]1([N+:2](=[O:1])[O-:3])[cH:32][cH:33][cH:34][cH:35][cH:36]1", "[H:12][O:20][S:21](=[O:22])(=[O:23])[OH:24]"],
        why: "硫酸氢根夺走 sp³ 碳上的氢，C–H 的电子回到环里，恢复芳香性。硫酸再生，所以它是催化剂。",
      },
    ],
  },
  {
    id: "saponification", must: /水解|皂化/u, title: "酯的碱性水解", subtitle: "乙酸乙酯 + OH⁻", tags: ["酰基取代", "羰基"], keywords: ["酯", "水解", "皂化", "乙酸乙酯", "酰基"],
    steps: [
      {
        title: "氢氧根加成到羰基碳", conditions: "NaOH，H₂O",
        reactants: ["[OH-:1]", "[CH3:2][C:3](=[O:4])[O:5][CH2:6][CH3:7]"], products: ["[CH3:2][C:3]([O-:4])([OH:1])[O:5][CH2:6][CH3:7]"],
        why: "羰基碳上的取代不走 SN2。氢氧根先加成到羰基碳上，π 电子推到氧，得到四面体中间体。",
      },
      {
        title: "四面体中间体塌陷，乙氧基离去", conditions: "",
        reactants: ["[CH3:2][C:3]([O-:4])([O:1][H:9])[O:5][CH2:6][CH3:7]"], products: ["[CH3:2][C:3](=[O:4])[O:1][H:9]", "[CH3:7][CH2:6][O-:5]"],
        why: "氧负离子的孤对电子压下来，重新形成 C=O，把乙氧基推走。乙氧基平时离不去，这里是因为有氧负离子在推，而且换回了很稳的羰基。",
      },
      {
        title: "羧酸把质子交给乙氧负离子", conditions: "",
        reactants: ["[CH3:2][C:3](=[O:4])[O:1][H:9]", "[CH3:7][CH2:6][O-:5]"], products: ["[CH3:2][C:3](=[O:4])[O-:1]", "[CH3:7][CH2:6][O:5][H:9]"],
        why: "羧酸 pKa 约 4.8，乙醇约 16，差了 11 个单位，这一步几乎不可逆。碱性水解能进行到底，靠的就是它。",
      },
    ],
  },
  {
    id: "sn1", must: /sn1|溶剂解|单分子亲核取代/u, title: "SN1 取代", subtitle: "叔丁基溴在水中溶剂解", tags: ["取代"], keywords: ["sn1", "溶剂解", "叔丁基溴", "水解", "碳正离子"],
    steps: [
      { title: "溴离去，生成叔碳正离子", conditions: "H₂O，慢步骤", reactants: ["[CH3:1][C:2]([CH3:3])([CH3:4])[Br:5]"], products: ["[CH3:1][C+:2]([CH3:3])[CH3:4]", "[Br-:5]"], why: "叔碳正离子有三个甲基的超共轭稳定，极性的水又能稳定离子，所以 C–Br 键先断。这一步最慢，决定速率。" },
      { title: "水进攻碳正离子", conditions: "", reactants: ["[CH3:1][C+:2]([CH3:3])[CH3:4]", "[H:11][O:10][H:12]"], products: ["[CH3:1][C:2]([CH3:3])([CH3:4])[O+:10]([H:11])[H:12]"], why: "碳正离子是平面的，水从两面都能进攻。若中心碳有手性，产物会外消旋化。" },
      { title: "失去质子，得到叔丁醇", conditions: "", reactants: ["[CH3:1][C:2]([CH3:3])([CH3:4])[O+:10]([H:11])[H:12]", "[H:21][O:20][H:22]"], products: ["[CH3:1][C:2]([CH3:3])([CH3:4])[O:10][H:11]", "[H:21][O+:20]([H:22])[H:12]"], why: "质子化的醇酸性很强，把质子交给溶剂水。" },
    ],
  },
  {
    id: "hbr", must: /hbr|溴化氢|氢溴酸|马氏/u, title: "烯烃加 HBr", subtitle: "丙烯 + HBr，马氏加成", tags: ["加成"], keywords: ["hbr", "丙烯", "马氏", "加成", "烯烃"],
    steps: [
      { title: "双键夺取质子，生成仲碳正离子", conditions: "", reactants: ["[CH3:1][CH:2]=[CH2:3]", "[H:4][Br:5]"], products: ["[CH3:1][CH+:2][CH2:3][H:4]", "[Br-:5]"], why: "质子加到含氢多的碳上，正电荷落在取代多的碳上，仲碳正离子比伯碳正离子稳定得多。" },
      { title: "溴负离子进攻碳正离子", conditions: "", reactants: ["[CH3:1][CH+:2][CH3:3]", "[Br-:5]"], products: ["[CH3:1][CH:2]([CH3:3])[Br:5]"], why: "得到 2-溴丙烷，也就是马氏产物。" },
    ],
  },
  {
    id: "aldol", must: /羟醛|aldol/u, title: "羟醛加成", subtitle: "乙醛，稀碱", tags: ["羰基", "加成"], keywords: ["羟醛", "乙醛", "aldol", "烯醇负离子", "稀碱"],
    steps: [
      { title: "碱夺取 α-H，生成烯醇负离子", conditions: "稀 NaOH", reactants: ["[OH-:1]", "[H:9][CH2:2][CH:3]=[O:4]"], products: ["[OH:1][H:9]", "[CH2:2]=[CH:3][O-:4]"], why: "α-H 受羰基影响，pKa 约 17 到 20，可以被氢氧根夺走。负电荷分散到氧上。" },
      { title: "烯醇负离子进攻另一分子醛", conditions: "", reactants: ["[CH2:2]=[CH:3][O-:4]", "[CH3:5][CH:6]=[O:7]"], products: ["[O:4]=[CH:3][CH2:2][CH:6]([CH3:5])[O-:7]"], why: "氧上的电子压回来重建羰基，双键的 π 电子从 α-碳进攻另一分子的羰基碳，形成新的碳碳键。" },
      { title: "夺取质子，得到 β-羟基醛", conditions: "", reactants: ["[O:4]=[CH:3][CH2:2][CH:6]([CH3:5])[O-:7]", "[H:11][O:10][H:12]"], products: ["[O:4]=[CH:3][CH2:2][CH:6]([CH3:5])[O:7][H:11]", "[O-:10][H:12]"], why: "烷氧负离子从水夺取质子，氢氧根再生，所以碱是催化量。" },
    ],
  },
  {
    id: "chlorination", must: /氯代|氯化|卤代|链反应/u, title: "甲烷的自由基氯代", subtitle: "Cl₂，光照", tags: ["自由基"], keywords: ["自由基", "氯代", "甲烷", "光照", "卤代", "链反应"],
    steps: [
      { title: "链引发：氯分子均裂", conditions: "hν", reactants: ["[Cl:1][Cl:2]"], products: ["[Cl:1]", "[Cl:2]"], why: "光子的能量打断 Cl–Cl 键，两个氯各带走一个电子。一个电子的移动用鱼钩箭头表示。" },
      { title: "链增长：氯原子夺氢", conditions: "", reactants: ["[Cl:1]", "[H:5][CH3:6]"], products: ["[Cl:1][H:5]", "[CH3:6]"], why: "氯原子的单电子和 C–H 键里的一个电子配成 H–Cl，另一个电子留在碳上，生成甲基自由基。" },
      { title: "链增长：甲基自由基夺氯", conditions: "", reactants: ["[CH3:6]", "[Cl:3][Cl:4]"], products: ["[CH3:6][Cl:3]", "[Cl:4]"], why: "得到一氯甲烷，同时放出新的氯原子，回到上一步，链就这样传下去。" },
    ],
  },
  {
    id: "fischer-indole", must: /(?:费歇尔|费舍尔|费歇|fischer).*(?:吲哚|indole)/u, title: "费歇尔吲哚合成", subtitle: "苯肼 + 丙酮，酸催化，得 2-甲基吲哚", tags: ["杂环", "重排"], keywords: ["酸性", "费歇尔", "费舍尔", "fischer", "吲哚", "indole", "苯肼", "丙酮"],
    intro: "**费歇尔吲哚合成**：芳基肼和醛、酮在酸里加热，一锅得到吲哚。这里以苯肼 {{mol:NNc1ccccc1}} 和丙酮 {{mol:CC(C)=O}} 为例，产物是 2-甲基吲哚 {{mol:Cc1cc2ccccc2[nH]1}}，同时放出 NH₃。\n- **成腙**：末端 NH₂ 进攻羰基，脱水成腙\n- **互变**：腙异构成烯肼\n- **[3,3]-σ 重排**：N–N 断开，苯环邻位成 C–C 键，这一步决定产物的骨架\n- **恢复芳香、关环、脱氨**：氨基进攻亚胺碳，失去 NH₃，得到吲哚\n\n要点：酮的 α 位至少有一个 CH₂ 或 CH₃；丢掉的是末端氮，连着苯环的氮留在吲哚里；常用的酸有 HCl、H₂SO₄、多聚磷酸、ZnCl₂。",
    steps: [
      { title: "羰基质子化", conditions: "H⁺，加热", reactants: ["[CH3:11][C:9](=[O:10])[CH3:12]","[OH2+:20][H:21]"], products: ["[CH3:11][C:9](=[O+:10][H:21])[CH3:12]","[OH2:20]"], why: "酸让丙酮的羰基氧带上正电，羰基碳更缺电子。" },
      { title: "末端氮加成到羰基碳", conditions: "", reactants: ["[c:1]1([NH:7][NH2:8])[cH:2][cH:3][cH:4][cH:5][cH:6]1","[CH3:11][C:9](=[O+:10][H:21])[CH3:12]"], products: ["[c:1]1([NH:7][NH2+:8][C:9]([CH3:11])([CH3:12])[O:10][H:21])[cH:2][cH:3][cH:4][cH:5][cH:6]1"], why: "苯肼的两个氮里，连着苯环的氮把孤对电子分给了环，亲核性弱；末端的 NH₂ 更容易进攻。" },
      { title: "质子从氮移到氧", conditions: "", reactants: ["[c:1]1([NH:7][NH+:8]([H:22])[C:9]([CH3:11])([CH3:12])[O:10][H:21])[cH:2][cH:3][cH:4][cH:5][cH:6]1"], products: ["[c:1]1([NH:7][NH:8][C:9]([CH3:11])([CH3:12])[O+:10]([H:21])[H:22])[cH:2][cH:3][cH:4][cH:5][cH:6]1"], why: "加成后氮带正电、羟基不好离去。质子从氮移到氧上，羟基变成水。" },
      { title: "氮推电子，脱水", conditions: "", reactants: ["[c:1]1([NH:7][NH:8][C:9]([CH3:11])([CH3:12])[O+:10]([H:21])[H:22])[cH:2][cH:3][cH:4][cH:5][cH:6]1"], products: ["[c:1]1([NH:7][NH+:8]=[C:9]([CH3:11])[CH3:12])[cH:2][cH:3][cH:4][cH:5][cH:6]1","[O:10]([H:21])[H:22]"], why: "氮的孤对电子压下来，把水推走，得到质子化的腙。" },
      { title: "α-H 离去，生成烯肼", conditions: "", reactants: ["[c:1]1([NH:7][NH+:8]=[C:9]([CH3:11])[CH2:12][H:23])[cH:2][cH:3][cH:4][cH:5][cH:6]1","[O:10]([H:21])[H:22]"], products: ["[c:1]1([NH:7][NH:8][C:9]([CH3:11])=[CH2:12])[cH:2][cH:3][cH:4][cH:5][cH:6]1","[O+:10]([H:21])([H:22])[H:23]"], why: "亚胺离子让 α-H 变酸。失去它，电子移成 C=C，腙变成烯肼，凑齐重排要的六个原子。" },
      { title: "[3,3]-σ 迁移", conditions: "", reactants: ["[C:1]1([NH:7][NH:8][C:9]([CH3:11])=[CH2:12])=[CH:2][CH:3]=[CH:4][CH:5]=[CH:6]1"], products: ["[C:1]1(=[NH:7])[CH:2]([CH2:12][C:9]([CH3:11])=[NH:8])[CH:3]=[CH:4][CH:5]=[CH:6]1"], why: "关键一步。弱的 N–N 键断开，苯环邻位碳与烯碳之间成键，六个电子协同移动，推动力是生成更稳定的 C=N。苯环暂时失去芳香性。" },
      { title: "环上亚胺氮质子化", conditions: "", reactants: ["[C:1]1(=[NH:7])[CH:2]([CH2:12][C:9]([CH3:11])=[NH:8])[CH:3]=[CH:4][CH:5]=[CH:6]1","[O+:10]([H:21])([H:22])[H:23]"], products: ["[C:1]1(=[NH+:7][H:23])[CH:2]([CH2:12][C:9]([CH3:11])=[NH:8])[CH:3]=[CH:4][CH:5]=[CH:6]1","[O:10]([H:21])[H:22]"], why: "环上的亚胺氮质子化，为恢复芳香性做准备。" },
      { title: "失去质子，恢复芳香性", conditions: "", reactants: ["[C:1]1(=[NH+:7][H:23])[C:2]([H:24])([CH2:12][C:9]([CH3:11])=[NH:8])[CH:3]=[CH:4][CH:5]=[CH:6]1","[O:10]([H:21])[H:22]"], products: ["[C:1]1([NH:7][H:23])=[C:2]([CH2:12][C:9]([CH3:11])=[NH:8])[CH:3]=[CH:4][CH:5]=[CH:6]1","[O+:10]([H:21])([H:22])[H:24]"], why: "邻位碳上的氢离去，电子回到环里，苯环恢复芳香性，环上留下氨基。" },
      { title: "侧链亚胺氮质子化", conditions: "", reactants: ["[c:1]1([NH:7][H:23])[c:2]([CH2:12][C:9]([CH3:11])=[NH:8])[cH:3][cH:4][cH:5][cH:6]1","[O+:10]([H:21])([H:22])[H:24]"], products: ["[c:1]1([NH:7][H:23])[c:2]([CH2:12][C:9]([CH3:11])=[NH+:8][H:24])[cH:3][cH:4][cH:5][cH:6]1","[O:10]([H:21])[H:22]"], why: "侧链的亚胺氮质子化，亚胺碳更容易被进攻。" },
      { title: "氨基进攻亚胺碳，关环", conditions: "", reactants: ["[c:1]1([NH:7][H:23])[c:2]([CH2:12][C:9]([CH3:11])=[NH+:8][H:24])[cH:3][cH:4][cH:5][cH:6]1"], products: ["[c:1]12[NH+:7]([H:23])[C:9]([CH3:11])([NH:8][H:24])[CH2:12][c:2]1[cH:3][cH:4][cH:5][cH:6]2"], why: "邻位的氨基正好够得着亚胺碳，五元环很容易关上。" },
      { title: "质子在两个氮之间转移", conditions: "", reactants: ["[c:1]12[NH+:7]([H:23])[C:9]([CH3:11])([NH:8][H:24])[CH2:12][c:2]1[cH:3][cH:4][cH:5][cH:6]2"], products: ["[c:1]12[NH:7][C:9]([CH3:11])([NH+:8]([H:24])[H:23])[CH2:12][c:2]1[cH:3][cH:4][cH:5][cH:6]2"], why: "质子从一个氮移到另一个氮，把要离去的氮变成铵。" },
      { title: "氮推电子，失去氨", conditions: "", reactants: ["[c:1]12[NH:7][C:9]([CH3:11])([NH+:8]([H:24])[H:23])[CH2:12][c:2]1[cH:3][cH:4][cH:5][cH:6]2"], products: ["[c:1]12[NH+:7]=[C:9]([CH3:11])[CH2:12][c:2]1[cH:3][cH:4][cH:5][cH:6]2","[NH:8]([H:24])[H:23]"], why: "环上氮的孤对电子推动 C–N 键断开，放出氨。离开的是原来苯肼的末端氮，连着苯环的氮留在吲哚里。" },
      { title: "失去质子，得到 2-甲基吲哚", conditions: "", reactants: ["[c:1]12[NH+:7]=[C:9]([CH3:11])[CH:12]([H:26])[c:2]1[cH:3][cH:4][cH:5][cH:6]2","[NH:8]([H:24])[H:23]"], products: ["[c:1]12[NH:7][C:9]([CH3:11])=[CH:12][c:2]1[cH:3][cH:4][cH:5][cH:6]2","[NH+:8]([H:24])([H:23])[H:26]"], why: "失去亚甲基上的氢，形成十电子的芳香吲哚环，这是整条路线的终点和推动力。" },
    ],
  },
];

// 问题里写明了条件或底物、而这条机理没写到的，不算命中（“酯的酸性水解”不能给碱性水解）。
const QUALIFIERS = /丁酮|戊酮|丙醛|丁醛|丙酮酸|甲氧基|取代苯肼|酸性|酸催化|稀酸|碱性|碱催化|过氧化物|反马氏|格氏|还原|氢化|交叉|甲苯|苯酚|硝基苯|氯苯|溴苯|苯胺|萘|吡啶|乙烷|丙烷|丁烷|环己|苯甲|苯乙|环氧|酰胺|酰氯|酸酐/gu;

/** 命中两个以上关键词才算，宁可漏也不要答非所问。 */
export function findOrganicLibraryItem(question: string): OrganicLibraryItem | null {
  const q = question.toLowerCase().replace(/s+/gu, "");
  if (q.length > 60 || /比较|区别|为什么|哪个|命名|怎么区分|还是|能不能|会不会|是否|应用|用途|考点|历史|产率|实验/u.test(q)) return null;
  let best: { item: OrganicLibraryItem; n: number } | null = null;
  const qualifiers = q.match(QUALIFIERS) ?? [];
  for (const item of ORGANIC_LIBRARY) {
    const about = `${item.title}${item.subtitle ?? ""}${item.keywords.join("")}`;
    if (!item.must.test(q)) continue;
    if (qualifiers.some((word) => !about.includes(word))) continue;
    const n = item.keywords.filter((k) => q.includes(k.toLowerCase().replace(/s+/gu, ""))).length;
    if (n >= 2 && (!best || n > best.n)) best = { item, n };
  }
  return best?.item ?? null;
}
