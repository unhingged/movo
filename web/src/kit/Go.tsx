import type { ComponentProps } from 'react';
import { Link } from 'react-router';

/** A link inside movo. When it holds a poster, the poster flies to its place on the next page (move.ts). A card gets its name for moving from its address. */
export const Go = (props: ComponentProps<typeof Link>) => <Link data-k={props.className?.split(' ').includes('card') ? `c-${String(props.to)}` : undefined} {...props} />;
