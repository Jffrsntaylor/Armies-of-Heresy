"use strict";
const shapes = {
  orbit:"M19 9a7.5 7.5 0 1 1-14 6 7.5 7.5 0 1 1 14-6ZM6 11C-7 24 12 16 18 11S22 4 17 6M10 10l1-2",
  ship:"M12 2 22 19 12 15 2 19ZM12 2v13M7 21l5-2 5 2",
  expand:"M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  aim:"M12 1v5m0 12v5M1 12h5m12 0h5M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 10v4m-2-2h4",
  dice:"M3 3h18v18H3ZM7 7h1m8 0h1m-5 5h.5M7 17h1m8 0h1",
  swords:"M3 3l5 1 12 13-3 3L4 8zM14 20l6-6m-2 4 4 4M3 21l7-7m4-4 6-6 1-1-1 5-4 4M4 14l6 6",
  helm:"M4 12V9a8 8 0 0 1 16 0v3l1 2-2 6-4-1-3 3-3-3-4 1-2-6zM4 10l8 3 8-3M9 18v-3h6v3m-3-3v6M11 2v5m2-5v5",
  castle:"M3 21V4h3v3h3V4h2v6h2V4h2v3h3V4h3v17H3zm6 0v-4a3 3 0 0 1 6 0v4M6 11v2m12-2v2",
  folder:"M2 6v14h20V6H11L9 4H2zm1 4h18",share:"M12 15V2m-5 5 5-5 5 5M4 12v9h16v-9",
  plus:"M5 12h14M12 5v14",minus:"M5 12h14",close:"M5 5l14 14M5 19 19 5",
  search:"M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  filter:"M3 6h4m4 0h10M7 4h4v4H7zm-4 14h4m4 0h10M7 16h4v4H7zm-4-6h11m4 0h3m-7-2h4v4h-4z",
  scroll:"M6 17V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v2h-6M19 3a3 3 0 0 0-3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-1h8v1a3 3 0 0 0 3 3M9 8h4m-4 4h4",
  undo:"M9 5 3 11l6 6M4 11h10q7 0 7 8",redo:"M15 5l6 6-6 6m5-6H10q-7 0-7 8",
  dots:"M5 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2",
  book:"M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15M5 8l4 1m10-1-4 1",
  edit:"M4 15 17 2l5 5L9 20l-6 1zM14 5l5 5M4 15l5 5",
  down:"M5 9l7 7 7-7",up:"M5 15l7-7 7 7",back:"M20 12H4l7-7m-7 7 7 7",next:"M9 5l7 7-7 7",
  shield:"M12 2 3 5v6q0 7 9 11 9-4 9-11V5zM12 3v18",
  flag:"M5 22V3q4-2 8 0t8 0v11q-4 2-8 0t-8 0",
  crown:"M5 16 2 6l6 5 4-8 4 8 6-5-3 10zm0 4h14",
  bolt:"M14 2 4 14h7l-1 8 10-13h-7z",star:"M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z",
  copy:"M8 8h13v13H8zM4 16H3V3h13v1",trash:"M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  check:"M3 13l6 6L21 5", warning:"M12 2 1 21h22zM12 9v5m0 3v.5", info:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6m0-10v.5",
  print:"M6 9V3h12v6M6 17H2V9h20v8h-4M6 14h12v7H6z",
  eye:"M1 12Q12-4 23 12 12 28 1 12ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  offline:"M6 18a5 5 0 0 1-1-9.9A7 7 0 0 1 18.6 9a4.5 4.5 0 0 1 .4 9M12 10v11m-4-4 4 4 4-4",
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[name] || shapes.shield}"/></svg>`;
}
document.querySelectorAll("[data-icon]").forEach(i=>i.outerHTML=icon(i.dataset.icon));
