import './match.css';
import { PieceGlyph } from './PieceGlyph.jsx';

export function SeatMarker({ seat }) {
  return <span className={'seat-marker ' + seat.id + (seat.glyph ? ' inscribed' : '')} aria-hidden="true">{seat.glyph && <PieceGlyph glyph={seat.glyph} />}</span>;
}

export function MatchPlayers({ seats, members, selfId, turn }) {
  return (
    <ul className="match-players" aria-label="对局双方">
      {seats.map(seat => {
        const player = members.find(member => member.id === seat.playerId);
        const isTurn = turn === seat.id;
        return (
          <li key={seat.id} className={'match-player' + (isTurn ? ' taking-turn' : '')} aria-current={isTurn || undefined}>
            <SeatMarker seat={seat} />
            <div className="match-player-info">
              <div className="match-player-name">
                <strong title={player?.name}>{player?.name ?? '空座位'}</strong>
                {player?.bot && <span className="bot-difficulty" title={`机器人 · ${player.botDifficultyName}`}>{player.botDifficultyName}</span>}
                {player?.id === selfId && <span className="match-self">你</span>}
              </div>
              <span className="match-side">{seat.label}{player?.bot ? ' · 机器人' : ''}{player && !player.online ? ' · 已离线' : ''}</span>
            </div>
            {isTurn && <span className="match-turn">行棋</span>}
          </li>
        );
      })}
    </ul>
  );
}
