import { useState } from 'react';
import { ArrowRight, Eye, Gamepad2, KeyRound, Plus } from 'lucide-react';
import { isSocialRoom, normalizeCode, validCode } from '../../shared/games.js';
import { Dialog } from './Common.jsx';
import { GameArt } from './Lobby.jsx';
import '../../games/score-room/appearance.css';

export function Entry({ mode, game, code: fixedCode, initialObserve, initialName, policy, submit, pending, connected, error, onClose }) {
  const [name, setName] = useState(initialName ?? '');
  const [changingName, setChangingName] = useState(false);
  const [code, setCode] = useState(fixedCode ?? '');
  const [observe, setObserve] = useState(initialObserve ?? false);
  const [inviteOnly, setInviteOnly] = useState(game?.id === 'music-room' || game?.id === 'score-room');
  const [creationPassword, setCreationPassword] = useState('');
  const [players, setPlayers] = useState(() => (game?.id === 'ludo' ? 4 : ['paodekuai', 'paodekuai-v2', 'draw-guess'].includes(game?.id) ? 3 : 2));
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(100);
  const [ante, setAnte] = useState(1);
  const [maxRounds, setMaxRounds] = useState(10);
  const [base, setBase] = useState(1);
  const [localError, setLocalError] = useState('');
  const create = mode === 'create';
  const voiceRoom = isSocialRoom(game?.id);
  const scoring = game?.id === 'score-room';
  const showNameInput = !initialName || changingName;
  const description = create ? '创建后就能复制邀请链接给朋友。' : !initialName && '首次填写昵称，此浏览器会记住它。';

  function onSubmit(event) {
    event.preventDefault();
    if (!connected || pending) return;
    if (!name.trim() || [...name.trim()].length > 16) {
      setLocalError('请填写 1–16 个字符的昵称');
      return;
    }
    const normalized = normalizeCode(code);
    if (!create && !validCode(normalized)) {
      setLocalError('请输入 6 位房间号');
      return;
    }
    setLocalError('');
    submit({ name: name.trim(), code: normalized, observe, inviteOnly, creationPassword, game: game?.id, players, min, max, ante, maxRounds, base });
  }

  return (
    <Dialog title={create ? '创建' + game.name + (voiceRoom ? '' : '房间') : '加入房间'} icon={create ? Plus : KeyRound} className={scoring ? "room-scope-score-room score-entry-dialog" : ""} onClose={onClose}>
      {description && <p className="dialog-description">{description}</p>}
      <form className="entry-form" onSubmit={onSubmit}>
        {!create && <label className="field">房间号
          <input name="code" placeholder="例如 BX8K2P" value={code} readOnly={Boolean(fixedCode)} maxLength={6}
            autoComplete="off" autoCapitalize="characters" spellCheck="false"
            autoFocus={!fixedCode} onChange={event => { setCode(event.target.value.toUpperCase()); setLocalError(''); }} />
        </label>}
        {showNameInput ? (
          <label className="field">你的昵称
            <input name="name" placeholder="输入你的昵称" value={name} maxLength={32} autoComplete="nickname"
              autoFocus={changingName || create || Boolean(fixedCode)} onChange={event => { setName(event.target.value); setLocalError(''); }} />
          </label>
        ) : (
          <div className="entry-nickname">
            <div><span>你的昵称</span><strong dir="auto">{name}</strong></div>
            <button type="button" className="button button-outline" aria-label="更改昵称" disabled={pending}
              onClick={() => setChangingName(true)}>更改</button>
          </div>
        )}
        {create ? <label className="observe-option"><input type="checkbox" checked={inviteOnly} onChange={event => setInviteOnly(event.target.checked)} /><KeyRound size={17} /> 仅邀请</label>
          : voiceRoom && !scoring ? null
            : <label className="observe-option"><input type="checkbox" checked={observe} onChange={event => setObserve(event.target.checked)} /><Eye size={17} /> {scoring ? '仅展示（不参与计分）' : '仅观战'}</label>}
        {create && (policy?.passwordRequired || error?.includes('创建口令')) && <label className="field">创建口令
          <input type="password" autoComplete="off" value={creationPassword} onChange={event => setCreationPassword(event.target.value)} required maxLength={256} placeholder="输入管理员设置的开房口令" />
        </label>}
        {create && ['ludo', 'twenty-four', 'draw-guess'].includes(game?.id) && <div className="game-settings">
          <label className="field">参与人数
            <select value={players} onChange={event => setPlayers(Number(event.target.value))}>
              {(game.id === 'ludo' ? [2, 3, 4] : game.id === 'draw-guess' ? [3, 4, 5, 6, 7, 8] : [2, 3, 4, 5, 6, 7, 8]).map(value => <option key={value} value={value}>{value} 人</option>)}
            </select>
          </label>
        </div>}
        {create && game?.id === 'guess-number' && <div className="game-settings">
          <label className="field">参与人数
            <select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6, 7, 8].map(value => <option key={value} value={value}>{value} 人</option>)}</select>
          </label>
          <div className="settings-range"><label className="field">最小值<input type="number" min="1" max="999999" value={min} onChange={event => setMin(Number(event.target.value))} /></label>
            <label className="field">最大值<input type="number" min="2" max="1000000" value={max} onChange={event => setMax(Number(event.target.value))} /></label></div>
        </div>}
        {create && game?.id === 'zhajinhua' && <div className="game-settings">
          <label className="field">参与人数
            <select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value} 人</option>)}</select>
          </label>
          <div className="settings-range">
            <label className="field">底注
              <select value={ante} onChange={event => setAnte(Number(event.target.value))}>{[1, 2, 5, 10].map(value => <option key={value} value={value}>{value} 分</option>)}</select>
            </label>
            <label className="field">封顶轮数
              <select value={maxRounds} onChange={event => setMaxRounds(Number(event.target.value))}>{[5, 10, 20].map(value => <option key={value} value={value}>{value} 轮</option>)}</select>
            </label>
          </div>
        </div>}
        {create && (game?.id === 'niuniu' || game?.id === 'paodekuai') && <div className="game-settings">
          <div className="settings-range">
            <label className="field">参与人数
              <select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value} 人</option>)}</select>
            </label>
            <label className="field">底分
              <select value={base} onChange={event => setBase(Number(event.target.value))}>{[1, 2, 5, 10].map(value => <option key={value} value={value}>{value} 分</option>)}</select>
            </label>
          </div>
        </div>}
        {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}
        <button className="button button-primary form-button" disabled={pending || !connected}>
          {pending || !connected ? '正在连接…' : create ? '创建房间' : '加入房间'} <ArrowRight size={17} />
        </button>
      </form>
    </Dialog>
  );
}

export function ComingSoon({ game, onClose }) {
  return (
    <Dialog title={game.name} onClose={onClose}>
      <div className="preview-cover"><GameArt game={game} /></div>
      <p className="dialog-description">{game.description}</p>
      <p className="coming-soon"><Gamepad2 size={17} /> {game.categoryName} · {game.players} · 筹备中</p>
      <button className="button button-primary form-button" onClick={onClose}>回到大厅 <ArrowRight size={17} /></button>
    </Dialog>
  );
}
