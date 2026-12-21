import { Suspense } from 'react';
import { LoaderCircle } from 'lucide-react';
import { gameRooms, PlaceholderRoom } from '../gameRooms.js';
import { useVoice } from '../useVoice.js';

// Platform owns the voice connection and dispatch only; room UI lives with its game.
export function Room(props) {
  const { room, connected, notify } = props;
  const voice = useVoice({ ...room, connected, notify });
  const GameRoom = gameRooms.get(room.game) ?? PlaceholderRoom;
  return (
    <Suspense fallback={<main className="container entry-page"><p role="status"><LoaderCircle className="spinning" size={22} /> 正在加载房间…</p></main>}>
      <GameRoom {...props} voice={voice} />
    </Suspense>
  );
}
