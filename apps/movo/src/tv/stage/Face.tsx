import { Face as Any, type FaceProps } from '@/faces/Face';
import { pt } from './pt';

/** Somebody's face on the TV. size: in points of the drawing. */
export const Face = ({ size, ...rest }: Omit<FaceProps, 'size'> & { size: number }) => <Any {...rest} size={pt(size)} />;
