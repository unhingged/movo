import { useMutation } from '@tanstack/react-query';
import { queries } from '@/api/client';
import { removeTitle } from '@/api/titles';
import { short, toast } from '@/kit';

/** Takes a title out of the library's list. Every page that shows it asks again right away, and doesn't wait until movo says that something changed. */
export const useRemove = () => useMutation({ mutationFn: removeTitle, onSuccess: (_, t) => toast(`${short(t.name)} was removed`), onSettled: () => void queries.invalidateQueries({ queryKey: ['titles'] }) });
