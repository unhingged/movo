/** What movo calls "lists": they show more, or something else, once it has saved all it heard. A page of one title isn't one of them. */
const LISTS = [['titles', 'discover'], ['titles', 'row'], ['titles', 'find'], ['titles', 'search'], ['titles', 'gaps'], ['play', 'unseen'], ['library', 'list']];
/** Whether this word from movo is about that question. Every other word is the beginning of its key. */
export const about = (topic: string, key: readonly unknown[]) => (topic === 'lists' ? LISTS.some((l) => l.every((x, i) => key[i] === x)) : key[0] === topic);
