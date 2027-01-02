/** Nobody holds a key longer than this without it counting as held (0.5 s), and that is told in another way. */
const LONGEST = 700;
/**
 * Did the key that was just let go lead nowhere? Both kinds of TV move the focus when a key goes down, and tell of the key only when it is let go. With a thumb that is 100 to 200 ms later, so how long ago the focus moved says nothing.
 * What counts is whether it moved since the key before was let go. An Apple TV also moves it by a swipe, which is no key: that is long over when somebody presses next.
 */
export class Edge {
  private at = 0;
  private given = false;
  private before = 0;
  private moved = 0;
  /** How often the focus had moved when the key went down that is still down */
  private from: number | null = null;
  constructor(private readonly android: boolean) {}
  /** The focus is somewhere else now. given: the app put it there, so nobody went there */
  moves(at: number, given: boolean) { this.at = at; this.given = given; this.moved++; }
  /** An Android TV also says when a key goes down, and says it again as long as it is held. Word of the focus comes a picture later than word of the key, on a slow TV even after it was let go: then it isn't the next key that moved it. */
  down() { this.from ??= this.moved; }
  /** A key counts as held now (Android TV). Did it lead nowhere so far? Word of the focus is there by then, and how often the key was told before that says nothing */
  holds() { return this.given || this.at <= this.before; }
  /** A key was let go. The answer is asked for a moment later, because word of the focus may come after word of the key */
  key(at: number) { const since = Math.max(this.before, this.android ? 0 : at - LONGEST); const from = this.from; this.before = at; this.from = null; return () => (this.android && this.given) || (from === null ? this.at <= since : this.moved === from); }
}
