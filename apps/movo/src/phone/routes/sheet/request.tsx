import { useLocalSearchParams } from 'expo-router';
import type { ComponentType } from 'react';
import { useRequest } from '@/api/requests';
import { Load, Sheet } from '@/kit';
import { AskBack, Decline, FileSheet, LinkSheet, Releases, type Of } from '@/phone/requests/Sheets';
import type { SheetName } from '@/phone/requests/view';

const WHAT: Record<SheetName, ComponentType<Of>> = { decline: Decline, releases: Releases, link: LinkSheet, file: FileSheet, ask: AskBack };

/** Over the page of a request: saying no, every release, a link, a file, a question. ?id=…&what=decline */
export default function RequestSheet() {
  const { id = '', what = 'decline' } = useLocalSearchParams<{ id: string; what: SheetName }>(), page = useRequest(id), One = WHAT[what] ?? Decline;
  if (!page.data) return <Sheet title="Request" cancel="Close"><Load of={page}>{() => null}</Load></Sheet>;
  return <One p={page.data} id={id} />;
}
