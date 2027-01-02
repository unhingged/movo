import { createContext, useContext, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import type { View } from 'react-native';
import { isPlaying } from '../play/now';
import { focusOn, gone, last, menu, showsLater } from './focus';
import { HIGH, pt } from './pt';
import { MENU } from './move';
import { PRESS, unsure } from './press';
import type { How } from './places';
import { undo } from './undo';

/** What one page of the TV knows about itself. A page that comes back is where it was. */
export class RoomState {
  /** Where it begins, and what had the focus last. When the menu closes, it is chosen again */
  first: unknown = null;
  back: unknown = null;
  /** What can be chosen on it, for a page that doesn't say where it begins */
  all: unknown[] = [];
  /** All of it, for a place in it that counts from its upper edge */
  box: ComponentRef<typeof View> | null = null;
  /** It is scrolled, so the small sign of the menu has gone */
  away = false;
  /** So far from the left its buttons go that stand at the bottom of its first screen, in points of the screen. The small message comes beside them (kit/Pill.tv.tsx). 0: there are none */
  aside = 0;
  /** How far, in points of the screen */
  far = 0;
  /** Scrolls it, for something that opened below and can't be chosen */
  to: ((y: number) => void) | null = null;
  /** The same at once, for a place nobody sees at the moment */
  jump: ((y: number) => void) | null = null;
  /** It begins with something that stands beside what scrolls, so choosing that scrolls nothing (Kinds.tsx). And this brings the page to its start */
  apart = false;
  glides: (() => void) | null = null;
  /** How far it can be scrolled */
  most = 0;
  /** What scrolls, for something that closes above what is chosen: the page goes along with it (Fold in Quiet.tsx) */
  rolls: unknown = null;
  /** Back goes to its start first, and leaves it from there */
  tops = false;
  /** What is chosen never leaves the screen, also when there is more to read below it */
  stays = false;
  /** A title that was opened from it lies over it (large.tsx). Then it doesn't come up by itself */
  covered = false;
  /** Somebody left it by the menu: when they come back it stands at its start */
  fresh = false;
  /** Keeps it where it is, whatever gets the focus */
  halts: ((on: boolean) => void) | null = null;
  /** A film behind it has the whole screen (silent.tsx). An arrow that leads nowhere then doesn't scroll what nobody sees */
  whole = false;
  /** It was left while a film lay over it. An Apple TV doesn't remember then what was chosen on it, and takes the first button when the page comes back. The page would run up to that, so it stands still until the right one has the focus again */
  lost = false;
  loses() { this.lost = true; this.halts?.(true); }
  finds() { if (!this.lost) return; this.lost = false; this.halts?.(false); }
  /** It lies in a card that isn't open yet: nothing in it has the focus */
  held = false;
  /** Its next row isn't there yet. It is made now, and the press down that found nothing goes to it as soon as it is (title.tsx) */
  comes: (() => boolean) | null = null;
  constructor(/** It lies over another page: then it has no menu */ readonly deep: boolean) {}
  // ---------- Where things are, for lines that stay where they are when they are chosen (Calm in Room.tsx) ----------
  private ears = new Set<(still: boolean) => void>();
  private still = true;
  private timer: ReturnType<typeof setTimeout> | undefined;
  hear = (f: (still: boolean) => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  scrolls() { if (this.still) { this.still = false; this.ears.forEach((f) => f(false)); } clearTimeout(this.timer); this.timer = setTimeout(() => this.settle(), 90); }
  get rests() { return this.still; }
  settle() { this.still = true; this.ears.forEach((f) => f(true)); }
}
const NONE = new RoomState(true);

/** Does it after so long. If the focus moved a moment before, somebody may have a key down that nobody has told yet: a TV tells of a press when it ends. So it waits until that is known. */
const again = (ms: number, does: () => void) => void setTimeout(() => { if (unsure(ms, Date.now() - last.moved)) again(ms, does); else does(); }, PRESS);
const sure = (ms: number, does: () => void) => void setTimeout(() => { if (unsure(ms, Date.now() - last.moved)) again(ms, does); else does(); }, ms);

/** What lies over the page: a sheet, or a question over that. */
export interface Over { key: number; draw: () => ReactNode; /** What had the focus under it */ under: unknown; onShut?: () => void; /** Where it begins, and what had the focus in it last */ first?: unknown; last?: unknown; /** When it was opened */ since: number; /** A small menu on the page: what is under it stays visible */ light?: boolean; /** So far from the left its buttons begin, in points of the screen, when they stand as low as the small message. That one comes to the left of them */ foot?: number }
/** When an open menu asks for the focus, and when it gives up and closes. */
const ASKS = [0, 20, 50, 100, 180, 300, 400, 500], GIVES_UP = 600;
interface Now { /** The menu at the side is open, and what opened it. It has the focus then, and nothing on the page can have it */ menu: How | null; /** Somebody chose a place in it: it stays, and keeps the focus, until that page is there */ goes: boolean; /** A finger opened it or closed it, and still goes on. The TV would take the focus along with it. in: what lies over the place one is in can't be chosen until the finger has stopped. out: something nobody sees has the focus until then */ slips: 'in' | 'out' | null; /** Something in it has the focus, also for the moment after it closed */ inside: boolean; away: boolean; aside: number; deep: boolean; /** Back goes to the start of the page first */ tops: boolean; back: unknown; over: Over[] }

/**
 * The frame around the pages of the TV: whether the menu is open, where the focus was, and what lies on top.
 * It isn't React state on purpose: a step to the side draws two things and not the page.
 */
class Frame {
  now: Now = { menu: null, goes: false, slips: null, inside: false, away: false, aside: 0, deep: true, tops: false, back: null, over: [] };
  room = NONE;
  private ears = new Set<() => void>();
  private n = 0;
  /** A page that has just come back */
  private coming: { room: RoomState; at: number } | null = null;
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  /** The menu (Side.tsx): what in it gets the focus, and whether something stands in it */
  side: { to: () => unknown; has: (view: unknown) => boolean } | null = null;
  /** What in the menu has the focus, as the TV said it last. `last.view` doesn't tell that: it stays what it was when the focus is lost */
  private holds: unknown = null;
  private asks: ReturnType<typeof setTimeout>[] = [];
  private gives: ReturnType<typeof setTimeout> | undefined;
  private lacks = () => !!this.now.menu && !this.now.goes && this.now.slips !== 'out' && !this.holds;
  /** An open menu has the focus. Nothing says whether a view got it that was asked for, and the TV may take it away again. So as long as the menu is open without it, it is asked for again, and if that doesn't help either, the menu closes: open and without the focus it would be a wall. after: word of the next one that has it may still be on its way. */
  private minds(after = 0) {
    this.asks.forEach(clearTimeout); this.asks = [];
    if (!this.lacks()) return;
    this.asks = ASKS.map((ms) => setTimeout(() => { if (this.lacks() && !isPlaying()) focusOn(this.side?.to()); }, after + ms));
    // Counted from when it was lost first, so nothing that takes it again and again keeps the menu open
    this.gives ??= setTimeout(() => { this.gives = undefined; if (!this.lacks()) return; if (isPlaying()) this.drops(); else this.closes(); }, GIVES_UP);
  }
  /** Something in the menu lost the focus. */
  blurs(view: unknown) { if (this.holds !== view) return; this.holds = null; this.minds(60); }
  private set(to: Partial<Now>) { if ((Object.keys(to) as (keyof Now)[]).every((k) => this.now[k] === to[k])) return; this.now = { ...this.now, ...to }; menu.open = !!this.now.menu; if (!this.now.menu) { this.holds = null; this.asks.forEach(clearTimeout); this.asks = []; clearTimeout(this.gives); this.gives = undefined; } this.ears.forEach((f) => f()); }
  busy = () => this.now.over.length > 0;
  /** Something has the focus that isn't on the page: what lies over it, or the menu */
  taken = () => this.busy() || !!this.now.menu || !!this.now.slips;

  /** Where the focus is: on this page. null: in the menu, in something over the page, or nowhere yet */
  private where: RoomState | null = null;
  /** It stands on the page that is seen. An arrow that came while the page was on its way may have met nothing but the menu that was going: nobody went anywhere then */
  private stood = () => this.where === this.room && !gone.has(last.view as object);
  /** Gives the focus to something, a few times: the TV may have put it on something else, or the view isn't on the glass yet. Whoever goes somewhere meanwhile keeps their place. */
  private give(to: () => unknown, times: number[], when: () => boolean) {
    const since = Date.now();
    for (const ms of times) sure(ms, () => { const v = to(); if (v && (last.went <= since || !this.stood()) && last.view !== v && !gone.has(v as object) && !isPlaying() && when()) focusOn(v); });
  }
  /** A page comes up, for the first time or again. */
  enter(room: RoomState) {
    if (room.fresh && this.room !== room) this.renews(room);
    const again = this.room !== room && !!room.back;
    this.coming = again ? { room, at: Date.now() } : null;
    // The page somebody chose in the menu is there, so the menu goes. When the page behind it only becomes another one, because movo has answered, the menu stays
    const stays = this.now.menu && !this.now.goes && !room.deep;
    this.room = room; this.set({ deep: room.deep, tops: room.tops, away: room.away, aside: room.aside, back: room.back, menu: stays ? this.now.menu : null, goes: false, slips: null });
    if (again) this.give(() => room.back ?? room.first, [60, 260, 700], () => this.room === room && !this.taken());
    if (room.lost && !isPlaying()) setTimeout(() => room.finds(), 900);
  }
  scrolled(room: RoomState, away: boolean) { room.away = away; if (this.room === room) this.set({ away }); }
  foot(key: number, foot: number | undefined) { const o = this.now.over.find((x) => x.key === key); /* Not a new one: where it begins is written into it */ if (o && o.foot !== foot) { o.foot = foot; this.set({}); } }
  buttons(room: RoomState, aside: number) { room.aside = aside; if (this.room === room && this.now.aside !== aside) this.set({ aside }); }
  private top = () => this.now.over.at(-1);
  /** Something has the focus now. room null: it stands in the menu, or in something over the page. sheet: in which. Nothing under the one on top can keep it. */
  at(view: unknown, room: RoomState | null, sheet: number) {
    if (room && !sheet) undo.moved(view);
    this.where = sheet ? null : room;
    const mine = !room && !sheet && !!this.side?.has(view);
    this.holds = mine && this.now.menu ? view : null;
    this.set({ inside: mine });
    const top = this.top();
    if (top) { if (sheet === top.key) top.last = view; else { const to = top.last ?? top.first; if (to && !gone.has(to as object)) setTimeout(() => { if (this.top() === top && !isPlaying()) focusOn(to); }, 0); } return; }
    if (sheet) return;
    // Nothing on the page can keep it while the menu is open
    if (this.now.menu) { this.minds(); return; }
    if (!room || this.now.slips) return;
    // On the way back an Android TV puts the focus on whatever comes first there. That isn't where somebody was
    const c = this.coming, own = this.room === room && !(c?.room === room && Date.now() - c.at < 900 && last.went <= c.at);
    if (own || !room.back || gone.has(room.back as object)) room.back = view;
    if (view === room.back) room.finds();
    if (this.room === room) this.set({ back: room.back });
  }
  /** Here the page or the sheet begins. */
  begin(view: unknown, room: RoomState | null, sheet: number) {
    if (!view) return;
    if (sheet) {
      const it = this.now.over.find((o) => o.key === sheet);
      if (!it) return;
      it.first = view;
      // The key that opened it may still be held down, so a key doesn't count at first. What comes later, after a wait, gets the focus only if nobody has pressed anything
      for (const ms of [20, 120, 300, 700]) sure(ms, () => { if (this.top() === it && (!it.last || last.pressed <= it.since + 300) && !gone.has(view as object) && !isPlaying()) focusOn(view); });
      return;
    }
    if (!room) return;
    room.first = view;
    if (!room.back) { room.back = view; if (this.room === room) this.set({ back: view }); }
    this.give(() => view, [40, 300, 800], () => this.room === room && !this.taken());
    // What had the focus went away while the page was scrolled: with its first place comes its start, or it would stand far up out of sight
    const since = Date.now();
    setTimeout(() => {
      if (this.room !== room || room.far < 2 || !room.to || last.pressed > since || last.view !== view || this.taken() || isPlaying()) return;
      (view as { measureInWindow?: (f: (x: number, y: number, w: number, h: number) => void) => void }).measureInWindow?.((_x, y, _w, h) => { if (y + h + room.far < pt(HIGH - 40)) room.to?.(0); });
    }, 450);
  }
  /** Something that can be chosen came onto the page. A page that says nowhere where it begins, begins with the first of these: otherwise the focus would stay where nobody sees it. */
  stands(view: unknown, room: RoomState | null, sheet: number) {
    if (!room || !view || sheet || room.deep || room.first || room.all.length > 40) return;
    if (room.all.push(view) > 1) return;
    setTimeout(() => {
      const it = room.first ? null : room.all.find((v) => !gone.has(v as object));
      room.all = [];
      if (it && room.back) room.first = it; else if (it) this.begin(it, room, 0);
    }, 350);
  }
  /** It isn't there any more, so nothing leads back to it. */
  left(view: unknown, room: RoomState | null) { undo.left(view); this.blurs(view); for (const o of this.now.over) { if (o.first === view) o.first = undefined; if (o.last === view) { o.last = undefined; const top = o; setTimeout(() => { if (this.top() === top && !top.last && top.first && !isPlaying()) focusOn(top.first); }, 60); } } if (!room) return; if (room.first === view) room.first = null; if (room.back === view) { room.back = room.first; if (this.room === room) this.set({ back: room.back }); } }
  /** Nothing further that way can be chosen, but there may be more to read. */
  further = (down: number) => {
    if (this.room.whole) return true;
    if (down > 0 && !this.taken() && !isPlaying() && this.room.comes?.()) return true;
    const r = this.room, box = r.stays && down > 0 ? (last.view as { getBoundingClientRect?: () => { top: number } } | null)?.getBoundingClientRect?.() : null, to = Math.max(0, Math.min(r.most, r.far + down * pt(150), box ? Math.max(r.far, r.far + box.top - pt(34)) : Infinity));
    if (!r.to || this.taken() || isPlaying() || Math.abs(to - r.far) < 2) return false;
    r.to(to);
    return true;
  };
  /** Somebody leaves this page by the menu, so it begins at its start when they come back. They never see it go there: it does as soon as the next page lies over it (hides), and at the latest when it comes up again. */
  anew() { this.room.fresh = true; }
  private renews(room: RoomState) { room.fresh = false; if (room.first && !gone.has(room.first as object)) room.back = room.first; room.far = 0; room.jump?.(0); }
  /** This page can't be seen any more. */
  hides(room: RoomState) { if (room.fresh && this.room !== room) this.renews(room); }
  /** Back to the start of this page, if what stands there is still drawn. */
  start() { const to = this.room.first; if (!to || gone.has(to as object)) return false; this.room.back = to; this.set({ back: to }); if (this.room.apart) this.room.glides?.(); focusOn(to); return true; }

  /** What on this page gets the focus back. null: movo hasn't answered yet, and there is nothing to choose. */
  private place = () => { const { back, first } = this.room; return back && !gone.has(back as object) ? back : first; };
  /** Opens the menu, if this is a page that has it. */
  opens(how: How, slides = false) { if (!this.side || this.busy() || this.now.menu || this.now.deep || isPlaying()) return false; this.set({ menu: how, goes: false, slips: slides ? 'in' : null }); this.minds(); return true; }
  /** Closes it, and what was chosen before is chosen again. It gets the focus at once, so the next press counts, and lifts a little later: first the page is seen, then where one is on it. */
  closes() {
    if (!(this.now.menu || this.now.slips) || this.now.goes) return;
    const room = this.room, to = this.place(), /* The finger took its time: then the page was seen already */ seen = this.now.slips && !this.now.menu ? Date.now() - this.shutAt : 0;
    // Before anything is drawn: the TV would look for a place by itself as soon as nothing in the menu can be chosen
    if (to) { showsLater(to, Math.max(0, MENU.lifts - seen)); focusOn(to); }
    this.set({ menu: null, slips: null });
    this.give(this.place, [120, 400], () => this.room === room && !this.taken());
  }
  private shutAt = 0;
  /** A finger closes it. First something that nobody sees gets the focus (Side.tsx), then the menu goes, and the page has the focus again when the finger has stopped. */
  slides() { if (!this.now.menu || this.now.goes || this.now.slips === 'out') return; const there = this.now.slips === 'in'; this.set({ slips: 'out' }); if (there) this.slipped(); else setTimeout(() => { if (this.now.menu && this.now.slips === 'out') this.closes(); }, 200); }
  slipped() { if (this.now.slips !== 'out' || !this.now.menu) return; this.shutAt = Date.now(); this.set({ menu: null }); setTimeout(() => { if (this.now.slips === 'out' && !this.now.menu) this.closes(); }, 800); }
  /** The finger has stopped. */
  lets = () => {
    if (this.now.slips === 'out') this.closes();
    else if (this.now.slips === 'in') this.set({ slips: null });
  };
  /** Somebody chose a place in it. It keeps the focus until that page is there (enter), or until it is clear that none comes. */
  leaves() { this.set({ goes: true }); setTimeout(() => { if (!this.now.goes) return; this.room.fresh = false; this.set({ goes: false }); this.closes(); }, 900); }
  /** At once and without the focus: everything around it goes. */
  drops() { this.set({ menu: null, goes: false, slips: null }); }

  open(draw: Over['draw'], onShut?: () => void, light?: boolean) { const key = ++this.n; this.set({ over: [...this.now.over, { key, draw, under: last.view, onShut, since: Date.now(), light }] }); return () => this.shut(key); }
  /** Closes the one on top, or this one and what lies on it. The focus goes back to where it was. */
  shut = (key = this.now.over.at(-1)?.key) => {
    const i = this.now.over.findIndex((o) => o.key === key), it = this.now.over[i], room = this.room;
    if (!it) return;
    this.set({ over: this.now.over.slice(0, i) });
    it.onShut?.();
    this.give(() => (it.under && !gone.has(it.under as object) ? it.under : room.back ?? room.first), [20, 140, 400], () => this.now.over.length <= i && this.room === room && !this.now.menu);
  };
  /** All of them, before another page comes. */
  clear() { if (this.busy()) this.set({ over: [] }); }
}
export const frame = new Frame();
last.further = frame.further;
export const useFrame = <X>(pick: (n: Now) => X) => useSyncExternalStore(frame.hear, () => pick(frame.now));

/** The page something stands on. null: in the menu at the side. */
export const InRoom = createContext<RoomState | null>(null);
/** Inside something that lies over the page: its number. */
export const Sheeted = createContext(0);
export const useSheet = () => useContext(Sheeted);
export const useInSheet = () => useSheet() > 0;
/** The menu around this has been closed and is on its way out. */
export const Leaving = createContext(false);
export const useLeaving = () => useContext(Leaving);
