import { Endings } from './endings.tsx';
import { Meeting } from './meeting.tsx';
import { useMeeting } from './useMeeting.ts';

/** The full screens, one at a time: the last building may go in the very meeting that ends the game. */
export function Scenes() {
  const meeting = useMeeting();
  return (
    <>
      <Meeting {...meeting} />
      <Endings held={meeting.room !== null || meeting.ended !== null} />
    </>
  );
}
