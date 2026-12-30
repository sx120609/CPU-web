const shape={wide:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',phone:'M8 2h8q3 0 3 3v14q0 3-3 3H8q-3 0-3-3V5q0-3 3-3ZM10 5h4m-3 14h2',
hall:'M2 10h20L12 3 2 10Zm2 10h16M2 22h20M6 12v6m4-6v6m4-6v6m4-6v6M12 7h.1',
help:'M9 9a3.2 3.2 0 1 1 5 2.5c-1.5.9-2 1-2 2.5M12 17h.1M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0',
friends:'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 20v-1a7 5 0 0 1 14 0v1M16 5a3.6 3.6 0 0 1 0 7m2 2a5 5 0 0 1 4 5v1',
gear:'M4 5h7m6 0h3M4 12h2m6 0h8M4 19h7m6 0h3M17 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0M12 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0M17 19a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
sprout:'M12 22V11C12 6 8 4 2 4c0 7 3 10 10 10m0 4C12 11 16 8 22 8c0 6-3 10-10 10',
shield:'M12 2 3 6v6q1 6 9 10 8-4 9-10V6L12 2ZM8 12l3 3 5-6',
volume:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q6 7 0 14',
mute:'M3 9h4l5-5v16l-5-5H3ZM16 10l5 5m-5 0 5-5',
left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6',arrow:'M3 12h17m-7-7 7 7-7 7',
star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',compass:'M22 12A10 10 0 1 0 2 12a10 10 0 0 0 20 0ZM9 10l8-3-3 8-7 2Z',
credit:'M1 9l11-5 11 5-11 5-11-5Zm4 3v5q6 5 14 0v-5m3-2v6',
pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
diary:'M6 3h14v18H6zM3 7h5M3 12h5M3 17h5M11 8h5m-5 4h3',energy:'M14 2 4 14h7l-1 8 10-12h-7Z',
coin:'M22 12A10 10 0 1 0 2 12a10 10 0 0 0 20 0ZM8 7l4 5 4-5m-4 5v6m-3-6h6m-6 3h6',
shop:'M4 12v9h16v-9M2 9 4 3h16l2 6a3 3 0 0 1-5 2 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-5-2ZM9 21v-6h6v6',
box:'M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10M7 5l10 5',
dorm:'M3 5v15m18 0v-9H3m0 5h18M6 7h4v4H6z',
canteen:'M2 11h20q-1 8-10 8T2 11ZM8 21h8M6 8V5m6 3V3m6 5V5',
album:'M4 4h16v16H4zM4 17l5-5 3 3 4-5 4 6M10 9a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0'
};
Object.assign(shape,{rep:shape.star,library:shape.book,startup:shape.sprout,class:shape.hall});
const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="'+(shape[name]||shape.star)+'"/></svg>';
