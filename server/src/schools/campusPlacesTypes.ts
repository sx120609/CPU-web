/** 一所学校一个校区里各楼的位置，见 schools/<id>/campusPlaces.json。坐标是以米为单位的平面坐标（x 向东、z 向南）。 */
export type CampusPlaceKind = "teach" | "dorm" | "canteen" | "lab" | "library" | "other";

export type CampusPlace = {
  id: string;
  name: string;
  kind: CampusPlaceKind;
  aliases: string[];
  x: number;
  z: number;
  floors?: number;
  /** 位置是按卫星影像估的，不是地图上的轮廓 */
  approximate?: boolean;
};

export type CampusPlaces = {
  school: string;
  campus: string;
  /** 查天气用的大概经纬度 */
  geo?: { lat: number; lon: number };
  source: string;
  generated: string;
  model: {
    /** 直线距离乘这个算实际要走的路 */
    detour: number;
    /** 每分钟走多少米 */
    walkPerMin: number;
    bikePerMin: number;
    ebikePerMin: number;
    /** 停车、锁车要几分钟 */
    parkMinutes: number;
    /** 每上一层楼要几分钟 */
    floorMinutes: number;
    /** 下课高峰楼梯和路上多花几分钟 */
    peakMinutes: number;
  };
  /** 教室号怎么认出在哪栋楼几层：pattern 是正则，building 是楼的 id（可引用分组），或 alias 是楼的别名；floor 是楼层所在的分组 */
  classrooms: Array<{ pattern: string; building?: string; alias?: string; floor: string }>;
  places: CampusPlace[];
};
