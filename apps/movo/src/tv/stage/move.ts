/* How long things take on the TV, and how they go. One place, so what belongs together moves together. */
import { Easing, ReduceMotion } from 'react-native-reanimated';

/** A spring as Apple names it: how long it takes to answer, and it never passes its place. */
const spring = (response: number) => ({ mass: 1, stiffness: (2 * Math.PI / response) ** 2, damping: 4 * Math.PI / response, reduceMotion: ReduceMotion.Never });
/** One title becomes the next at the top of Home: its picture comes over the old one from the side, with a hard edge. With less motion it fades in, in so many milliseconds. */
export const TURNS = { slides: spring(0.65), calm: 200 };
/** The words of a title and the buttons under them stand still. They go at once, and come when the picture is nearly there: so long after the turn began, and in so long. */
export const WORDS = { goes: 120, after: 440, comes: 510 };
/** The picture at the top of Home becomes film. comes, gone: how long it takes to come, and to go when somebody does something else. ends: the film is over and its picture comes back. When all of that happens is in rest.ts. */
export const FILM = { comes: 500, gone: 200, ends: 450 };
/** Whether everything steps back while the film plays, and any press brings it back: the words go, the name gets small and stands on the buttons, the row and the sign of the menu go. An Apple TV leaves all of it where it is, and so does movo. */
export const STEPS_BACK: boolean = false;
export const STEPS = { words: [500, 220], name: [900, 340], rest: [700, 240] } as const;
/** For a picture that becomes film, and for the name that goes down to the buttons. */
export const MELTS = Easing.bezier(0.4, 0, 0.3, 1);
/** The menu at the side grows out of its small sign: so long after the press, on this spring, and its light comes in this time. It goes quicker than it comes. lifts: so long after the press that closed it, what one was on is chosen again. goes: somebody chose a place in it, and it fades while that page comes. calm: with less motion only its light changes. */
export const MENU = { after: 60, opens: spring(0.26), light: [30, 100], shuts: [20, 140], lifts: 530, calm: 120 } as const;
/** What leaves goes quicker than what comes. */
export const LEAVES = 160;
/** Something in a page opens or closes. */
export const FOLDS = 300;
/** From one page to another: the new one fades in over the old one, and nothing moves. What it still had to wait for comes in the same time. */
export const PAGE = 450;
/** The same from one place in the menu to another, and back. Somebody knows where they want to go and waits for it, so it is there as quickly as on an Apple TV: a third of a second after the press, with the time it takes to make the page. */
export const PLACE = 250;
/** A page that waits for the server shows only its calm ground for so long. After that the shapes of what comes are there, so a slow line still says that something is on its way. */
export const PATIENCE = 900;
/** So long a page waits for the pictures one sees first, when everything else is there. With them it comes in one piece. */
export const PICTURES = 300;
/** For what only fades. Reanimated leaves every movement out for somebody who wants less of it, and then it would be a cut. A short fade is right for them too; what moves asks useCalm itself. */
export const FADES = ReduceMotion.Never;
/** Slow, then quick, then slow: for a picture that comes over another one. */
export const SOFT = Easing.bezier(0.42, 0, 0.3, 1);
/** Quick at first, and it settles: for what comes to its place. */
export const SETTLE = Easing.bezier(0.16, 0.8, 0.3, 1);
