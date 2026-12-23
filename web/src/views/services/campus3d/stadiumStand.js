// Horizontal silhouette: 15 separately visible membrane bays; offsets from the satellite measurement 2026-12.
// Looks: school photographs of 2023-06, 2025-11 and 2026-03. Heights and the rake were scaled off those photographs
// (bay width 8.07 m as the ruler), so they are estimates good to about a metre, not a survey.
// The rake: the row at distance z from the middle of the pitch; its upper edge follows a curve and drops to the ends.
const rear=u=>84.7-12.7*(u/60.5)**2,front=u=>61.3-1.5*(u/60.5)**2;
export const STADIUM_STAND = Object.freeze({
  bays:15,roofHalfLength:60.5,bodyHalfLength:76,
  frontOffset:58,bodyDepth:30,
  roofRearOffset:84.7,roofFrontOffset:61.3,rearCurve:12.7,frontCurve:1.5,rear,front,
  deck:3.7,walk:1.9,modelRows:20,modelRowDepth:.85,modelRowRise:.43,topRow:77.5,topCurve:.0034,aisle:1.4,
  // Measured in the graduation photograph of 2023 (r44) at the north end, good to about .3 m: where the seats, the colonnade
  // and the front handrail end, and the openings [middle, half width, sill, head] in the ground floor beyond the colonnade.
  seatEnd:61,colonnade:39.9,railEnd:65.7,openings:Object.freeze([[42.35,1.35,.9,2.95],[46.4,1.35,.9,2.95],[50.4,1.35,.9,2.95],[55.2,1.2,.05,3.05]]),
  modelRoofRear:16,modelRoofFront:20,rearDrop:.0016,frontDrop:.002,
  // arched trusses under each bay, as shares of the way from the tail to the front edge
  purlins:Object.freeze([.07,.17,.28,.42,.6,.8,1]),
  masts:Object.freeze([-72,72]),
  imageryDate:'2025-04-06',photoDate:'2026-03-29',
  links:[
    {title:'学校：第五届体育文化节现场照片（2026-03-29）',url:'https://jjh.cpu.edu.cn/article/17192'},
    {title:'外国语学院：运动会看台照片（2025-11-07）',url:'https://wywy.cpu.edu.cn/7f/64/c6015a229220/page.htm'},
  ],
});
const Q=STADIUM_STAND;
export const standRow=z=>Q.deck+.2+(z-Q.frontOffset-Q.walk)/Q.modelRowDepth*Q.modelRowRise;
export const standTop=u=>Q.topRow-Q.topCurve*u*u;
// The aisles between the red, blue, yellow and green blocks fan out towards the back.
export const standAisles=z=>{const d=z-Q.frontOffset-Q.walk;return [6.3+d*.04,11.9+d*.25,30.8+d*.14,45.5+d*.12];};
// Point of the roof at u along the stand, t from tail (0) to front edge (1), s across its bay (the cloth is arched).
export function standRoof(u,t,s) {
  const low=Q.modelRoofRear-Q.rearDrop*u*u,high=Q.modelRoofFront-Q.frontDrop*u*u;
  return [u,low+(high-low)*t+Math.sin(Math.PI*t)*.55+4*s*(1-s)*(1.15+.4*t),rear(u)+(front(u)-rear(u))*t];
}

export function stadiumStandLayout(ob) {
  const q=Q,west=-ob.uz<0?1:-1;
  const point=(u,v)=>[ob.cx+ob.ux*u-ob.uz*v*west,ob.cz+ob.uz*u+ob.ux*v*west];
  const back=u=>q.frontOffset+q.bodyDepth*Math.max(0,1-(u/q.bodyHalfLength)**2);
  const footprint=[point(-q.bodyHalfLength,q.frontOffset),point(q.bodyHalfLength,q.frontOffset)];
  for(let i=1;i<48;i++){const u=q.bodyHalfLength-i/48*q.bodyHalfLength*2;footprint.push(point(u,back(u)));}
  const roof=(bay,s,t)=>{const [u,y,v]=standRoof(-q.roofHalfLength+(bay+s)*q.roofHalfLength*2/q.bays,t,s),[x,z]=point(u,v);return [x,y,z];};
  return {point,rear:back,roofRear:rear,roofFront:front,footprint,roof,west};
}
