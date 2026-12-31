import { HEAD, NAME } from './drawing';

/** The written name with the head beside it. The brown is --fur, and the rest has the colour of the words around it. */
export const Brand = () => (
  <div className="brand" role="img" aria-label="movo">
    <svg viewBox={`0 0 ${NAME.width} ${NAME.height}`} aria-hidden="true">
      <g transform={`translate(${NAME.head.x} ${NAME.head.y}) scale(${NAME.head.size})`}><path className="fur" d={HEAD.left + HEAD.right} /><path d={HEAD.nose} /></g>
      <path fillRule="evenodd" d={NAME.letters} />
    </svg>
  </div>
);
