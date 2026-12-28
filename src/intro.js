/* Title sequence, credits and briefing. [startup overlay B694-BA75] */
(function (root) {
'use strict';
const C = root.Centurion;

/* Shimmering sea on the world picture: palette entries A2-A5 rotate through 4 shades. [B8FE] */
C.seaCycle = function (host) {
  const { d, s } = host; let last = host.ticks(), n = d.u8(0x6AE6);
  return () => {
    if (host.ticks() < last + 4) return;
    last = host.ticks(); n = n >= 4 ? 0 : n + 1;
    for (let i = 0; i < 5; i++) {
      const e = d.u16(0x6AD8 + 2 * ((n + i) % 4)), c = 0x6ABA + 6 * i;
      for (let k = 0; k < 3; k++) s.pal[e * 3 + k] = d.u16(c + 2 * k);
    }
  };
};

C.intro = async function (host, ui) {
  const { s, d } = host, wait = (from, t, f) => host.until(from + t, f);
  const world = d.arc.MINIT.read('WORLD.LZW');
  const wolf = ui.picture('MINIT', 'ROMULUS.CBM'), title = ui.picture('MINIT', 'TITLE.CBM');
  const pal = s.pal.slice(), sea = C.seaCycle(host);
  host.queue.length = 0; host.cursor = null; host.stop(); host.music(0);
  const run = async () => {
    s.fill(0, 0, 319, 199, 0); s.blit(wolf, 0, 0);
    let t = host.ticks();
    if (await wait(t, 504)) return;
    s.color = 6;
    for (let i = 0; i < 8; i++) {                       // the legend, line by line
      s.text(d.strp(0x6A5C + 2 * i), 5, 5 + i * s.lh);
      if (await wait(host.ticks(), 144)) return;
    }
    if (await wait(t, 2664)) return;
    s.px.set(world); s.blit(title, 0, 0x40);
    if (await wait(t, 3024, sea)) return;
    s.px.set(world); ui.panel(0x54, 0x28);              // credits
    for (let p = 0x6A6E; p < 0x6A9A; p += 4) {
      const head = d.strp(p), body = d.strp(p + 2), r = s.measure(body, s.width(head), 0, 0x9F, 0x63);
      s.color = 1; s.center(head, 0x9F, 0x2F);
      s.color = 0; s.center(body, 0x9F, r[1]);
      if (await wait(host.ticks(), 288, sea)) return;
      s.fill(r[0], 0x2F, r[2], r[3], C.PANEL);
    }
  };
  await run();
  s.px.set(world); ui.panel(0x54, 0x28);                // briefing
  const text = d.strp(0x6A6C);
  s.color = 15; s.center(text, 0x9F, s.measure(text, 0, 0, 0x9F, 0x63)[1]);
  await wait(host.ticks(), 720, sea);
  s.pal.set(pal); host.stop();
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
