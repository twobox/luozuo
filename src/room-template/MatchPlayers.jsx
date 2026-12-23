import './match.css';
import { Avatar } from './RoomUI.jsx';
import { memberStatus } from './roomPresentation.js';

export function SeatMarker({ seat }) {
  return <span className={'seat-marker ' + seat.id + (seat.glyph ? ' inscribed' : '')} aria-hidden="true">{seat.glyph}</span>;
}

export function MatchPlayers({ seats, members, selfId, turn, activeSpeakerIds = [], managedSeats = {}, disconnectManagedSeats = {} }) {
  return (
    <ul className="match-players" aria-label="对局双方">
      {seats.map(seat => {
        const player = members.find(member => member.id === seat.playerId);
        const isTurn = turn === seat.id;
        const status = { speaking: Boolean(player && activeSpeakerIds.includes(player.id)), managed: Boolean(managedSeats[seat.id]), disconnected: Boolean(disconnectManagedSeats[seat.id]) };
        return (
          <li key={seat.id} className={'match-player' + (isTurn ? ' taking-turn' : '')} aria-current={isTurn || undefined}>
            <SeatMarker seat={seat} />
            {player && <Avatar member={player} {...status} />}
            <div className="match-player-info">
              <div className="match-player-name">
                <strong title={player?.name}>{player?.name ?? '空座位'}</strong>
                {player?.bot && <span className="bot-difficulty" title={`机器人 · ${player.botDifficultyName}`}>{player.botDifficultyName}</span>}
                {player?.id === selfId && <span className="match-self">你</span>}
              </div>
              <span className="match-side">{seat.label}{player ? ' · ' + memberStatus(player, status) : ''}</span>
            </div>
            {isTurn && <span className="match-turn">行棋</span>}
          </li>
        );
      })}
    </ul>
  );
}
