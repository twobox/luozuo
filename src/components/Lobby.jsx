import { useState } from 'react';
import {
  ArrowDown, ArrowRight, Brush, Circle, Dice5, DoorOpen, Gamepad2, Grid2X2, Layers2,
  CircleHelp, History, Spade, Star, Users, MessageCircle, Headphones, Music2,
} from 'lucide-react';
import { categories, gameById, games } from '../../shared/games.js';

const filters = [
  ['all', '全部游戏', Grid2X2], ['favorites', '我的收藏', Star], ['board', '棋类', Circle], ['cards', '牌类', Spade],
  ['mahjong', '麻将', Layers2], ['party', '聚会', Users], ['casual', '休闲', Dice5],
];

const heroStones = [
  [3, 4, 'white'], [5, 2, 'black'], [4, 5, 'black'], [5, 5, 'white'], [6, 5, 'black'],
  [7, 5, 'black', true], [8, 5, 'black'], [10, 3, 'white'], [10, 4, 'black'],
  [5, 6, 'white'], [6, 6, 'white'], [7, 6, 'white'], [6, 7, 'black'], [7, 7, 'white'],
  [8, 7, 'black'], [4, 8, 'black'], [10, 9, 'white'], [9, 9, 'black'], [8, 9, 'white'],
];

function WoodBoard({ hero = false }) {
  const stones = hero ? heroStones : [[4, 4, 'black'], [5, 4, 'white'], [6, 4, 'white'], [5, 5, 'black'],
    [6, 6, 'black', true], [7, 5, 'white'], [8, 4, 'black'], [4, 6, 'white']];
  return (
    <div className="art-wood">
      <div className="art-grid">
        {[[2, 2], [6, 2], [10, 2], [2, 6], [6, 6], [10, 6], [2, 10], [6, 10], [10, 10]].map(([x, y]) =>
          <i className="art-star" key={x + ',' + y} style={{ left: x / 12 * 100 + '%', top: y / 12 * 100 + '%' }} />)}
        {stones.map(([x, y, color, last]) => (
          <i key={x + ',' + y} className={'art-stone ' + color + (last ? ' newest' : '')}
            style={{ left: x / 12 * 100 + '%', top: y / 12 * 100 + '%' }} />
        ))}
      </div>
    </div>
  );
}

export function GameArt({ game }) {
  return (
    <div className={'game-art art-' + game.art} aria-hidden="true">
      {game.art === 'gomoku' && <WoodBoard />}
      {game.art === 'cards' && <div className="card-fan"><i>A♠</i><i>K♦</i><i>Q♣</i></div>}
      {game.art === 'xiangqi' && <div className="chinese-chess"><span>車</span><span>將</span><span>馬</span></div>}
      {game.art === 'reversi' && <div className="mini-disc-board mini-reversi">{['', 'black', '', '', '', 'white', 'black', '', '', 'black', 'white', 'black', '', '', 'white', ''].map((disc, i) => <span key={i} data-disc={disc}/>)}</div>}
      {game.art === 'connect-four' && <div className="mini-disc-board mini-connect">{['', '', '', '', '', '', 'gold', '', 'red', '', 'red', 'red', 'gold', 'red', '', 'gold', 'gold', 'red', 'gold', 'red'].map((disc, i) => <span key={i} data-disc={disc}/>)}</div>}
      {game.art === 'jungle' && <div className="mini-jungle"><span>象</span><span>獅</span><span>鼠</span></div>}
      {game.art === 'arithmetic' && <div className="mini-numbers">{[6, 4, 3, 2].map(number => <span key={number}>{number}</span>)}</div>}
      {game.art === 'mahjong' && <div className="mahjong-art"><span>發</span><span>五<i>萬</i></span><span>中</span></div>}
      {game.art === 'draw' && <div className="draw-art"><div /><Brush size={74} /></div>}
      {game.art === 'party' && <div className="party-art"><Users size={78} strokeWidth={1.35} /><Circle size={14} /></div>}
      {game.art === 'score' && <div className="score-catalog-art"><span>+10</span><span>−5</span><span>−5</span></div>}
      {game.art === 'music' && <div className="music-card-art"><div className="music-card-disc" /><Headphones size={78} strokeWidth={1.35} /><Music2 size={23} className="music-card-note" /></div>}
      {game.art === 'ludo' && <div className="dice-art"><Dice5 size={72} strokeWidth={1.35} /><span /><span /></div>}
    </div>
  );
}

const availableGames = games.filter(game => game.available && game.id !== 'music-room');

function RecentGames({ ids, onGame }) {
  const recent = ids.map(id => gameById.get(id)).filter(Boolean);
  if (!recent.length) return null;
  return <section className="recent-games" aria-labelledby="recent-games-title">
    <div className="recent-games-heading"><h2 id="recent-games-title"><History size={21} /> 最近玩过</h2></div>
    <div className="recent-games-list">
      {recent.map(game => {
        const Icon = ({ board: Circle, cards: Spade, mahjong: Layers2, party: MessageCircle, casual: Dice5 })[game.category] ?? Gamepad2;
        return <button key={game.id} type="button" className="recent-game" onClick={() => onGame(game)}>
          <span className={'recent-game-art recent-game-art-' + game.category}><Icon size={23} strokeWidth={1.8} /></span>
          <span className="recent-game-info"><strong>{game.name}</strong><span>查看房间</span></span>
          <ArrowRight className="recent-game-arrow" size={16} />
        </button>;
      })}
    </div>
  </section>;
}

export function Lobby({ onJoin, onGame, onGuide, policies = {}, recent, onRecent, recentPlayed = [], favorites = [], onFavorite }) {
  const [filter, setFilter] = useState('all');
  const [featured] = useState(() => availableGames[Math.floor(Math.random() * availableGames.length)]);
  const favoriteSet = new Set(favorites);
  const categoryName = filter === 'favorites' ? '我的收藏' : categories.find(([id]) => id === filter)?.[1];
  const shown = (filter === 'all' ? games : filter === 'favorites' ? games.filter(game => favoriteSet.has(game.id)) : games.filter(game => game.category === filter))
    .slice().sort((a, b) => Number(b.available) - Number(a.available) || Number(favoriteSet.has(b.id)) - Number(favoriteSet.has(a.id)));
  return (
    <main className="container lobby">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="hero-badge"><i /> 好友联机 · 网页即玩</span>
          <h1 id="hero-title">落座，<br />来一局<span>。</span></h1>
          <p>发个链接，和朋友一起玩。<br />手机、电脑打开就能加入。</p>
          <div className="hero-actions">
            <button className="button button-primary" onClick={() => onGame(featured)}>查看{featured.name}房间</button>
            <button className="button button-outline" onClick={onJoin}><DoorOpen size={18} /> 加入房间</button>
          </div>
          {recent && <button className="text-button recent-room" onClick={() => onRecent(recent.code)}>
            <History size={17} /> 返回上次房间 · {gameById.get(recent.game)?.name ? gameById.get(recent.game).name + ' ' : ''}{recent.code}
          </button>}
        </div>
        <button className="hero-art" type="button" aria-label={'打开' + featured.name + '房间列表'} onClick={() => onGame(featured)}>
          {featured.art === 'gomoku' ? <><span className="hero-art-rings" /><WoodBoard hero /></> : <GameArt game={featured} />}
          <span className="hero-art-caption">{featured.name} <ArrowRight size={15} aria-hidden="true" /></span>
        </button>
      </section>
      <RecentGames ids={recentPlayed} onGame={onGame} />
      <section className="catalog" aria-labelledby="catalog-title">
        <div className="catalog-heading">
          <div><h2 id="catalog-title">游戏大厅</h2><p>挑一款喜欢的游戏，叫上朋友开局。</p></div>
          <a className="catalog-link" href="#game-grid"><ArrowDown size={15} /> 浏览游戏</a>
        </div>
        <div className="filters" aria-label="游戏分类">
          {filters.map(([key, name, Icon]) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={'filter ' + (filter === key ? 'filter-active' : '')}><Icon size={16} />{name}</button>
          ))}
        </div>
        {filter === 'favorites' && !shown.length && <div className="favorites-empty">
          <Star size={27} strokeWidth={1.7} /><div><strong>还没有收藏的游戏</strong><p>点击游戏卡片上的星标，就能在这里快速找到它。</p></div>
          <button type="button" className="button button-outline" onClick={() => setFilter('all')}>浏览游戏</button>
        </div>}
        <div className="game-grid" id="game-grid" aria-label={categoryName ?? '全部游戏'}>
          {shown.map(game => (
            <article className="game-card" key={game.id}>
              <button type="button" className="game-card-main" onClick={() => onGame(game)}>
                <div className="card-cover">
                  <GameArt game={game} />
                  <span className={'game-status ' + (game.available ? 'available' : '')}>
                    <i />{game.available ? policies[game.id]?.enabled === false ? '暂停创建' : policies[game.id]?.configured === false ? '待配置' : '可以开玩' : '筹备中'}
                  </span>
                </div>
                <div className="card-info">
                  <span className="card-category">{game.categoryName}</span>
                  <div className="card-title"><h3>{game.name}</h3><span><Users size={15} />{game.players}</span></div>
                  <p>{game.description}</p>
                  <div className="card-action">{game.available ? '查看房间' : '查看游戏'} <ArrowRight size={17} /></div>
                </div>
              </button>
              {game.available && <button type="button" className={'game-favorite' + (favoriteSet.has(game.id) ? ' is-favorite' : '')} aria-label={'收藏' + game.name} title={favoriteSet.has(game.id) ? '取消收藏' : '收藏游戏'} aria-pressed={favoriteSet.has(game.id)} onClick={() => onFavorite(game.id)}><Star size={17} strokeWidth={2} fill={favoriteSet.has(game.id) ? 'currentColor' : 'none'} /></button>}
            </article>
          ))}
        </div>
      </section>
      <footer className="site-footer">
        <span><Gamepad2 size={17} /> 落座 · 好友游戏厅</span>
        <button className="text-button" onClick={onGuide}><CircleHelp size={16} /> 玩法指南</button>
      </footer>
    </main>
  );
}
