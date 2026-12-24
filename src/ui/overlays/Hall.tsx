import { memo } from 'react';

const BOXES = ['', 'letter', '', '', 'letter', 'letter', '', 'broken', '', 'letter'];

/** Where these meetings happen: the entrance hall, between the notice board and the letter boxes. Decoration. */
export const Hall = memo(() => (
  <div className="meeting-wall" aria-hidden="true">
    <div className="meeting-board"><i /><i /><i /></div>
    <div className="meeting-boxes">{BOXES.map((look, i) => <i key={i} className={look} />)}</div>
  </div>
));
