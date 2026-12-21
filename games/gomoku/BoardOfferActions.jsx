export function BoardOfferActions({ requesting, label, disabled, act }) {
  return <span className="board-offer-actions" role="group" aria-label={label + '请求'}>
    {requesting
      ? <button type="button" className="button button-outline" disabled={disabled} onClick={() => act('cancel')}>撤回申请</button>
      : <>
        <button type="button" className="button button-outline" disabled={disabled} onClick={() => act('decline')}>拒绝</button>
        <button type="button" className="button button-primary" disabled={disabled} onClick={() => act('accept')}>同意{label}</button>
      </>}
  </span>;
}
