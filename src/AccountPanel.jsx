import React,{useEffect,useState} from 'react';
import {readLibrary} from './storage.js';
import AccountRemovalControls from './AccountRemovalControls.jsx';
import {displayDate} from './model.js';
import {outingLabel} from './saves.js';
import {Button,Word,useConfirm} from './ui';
export function syncLabel(account,sync){
  if(!account?.owner)return 'Saved on this device';
  if(account.removal)return 'Account removal in progress';
  if(sync?.conflicts?.length)return 'Changes need your review';
  if(sync?.pending)return `${sync.pending} ${sync.pending===1?'change':'changes'} waiting to sync`;
  if(sync?.cleanup)return 'Photo removal waiting to sync';
  if(account.localOnly)return 'Using this device’s copy';
  if(account.error)return 'Sync needs attention';
  if(['receiving','sending','removing','pending'].includes(account.phase))return 'Syncing';
  if(account.lastSyncedAt&&account.phase==='idle')return 'Synced';
  return 'Saved on this device';
}
// Changes only this device holds: sign-out leaves them here, unsynced.
const unsynced=sync=>(sync?.pending||0)+(sync?.conflicts?.length||0)+(sync?.cleanup?1:0);
// The account part of Settings: signing in and out, syncing, changes that
// clash with another device, and removing the account.
export default function AccountPanel({account,library,onChanged,onExport}){
  const confirm=useConfirm();
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[guestCount,setGuestCount]=useState(null),[copyOpen,setCopyOpen]=useState(false),[review,setReview]=useState(null);
  const store=account.store;
  useEffect(()=>{let active=true;if(account.owner)readLibrary().then(data=>{if(active)setGuestCount(data.outings.length);}).catch(()=>{if(active)setGuestCount(null);});return()=>{active=false;};},[account.owner]);
  async function act(action){setBusy(true);setError('');setNotice('');try{await action();}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function copy(){
    const original=await readLibrary(),current=await store.read();
    const result=await store.importLegacy(original.outings,current.revision);await onChanged();setCopyOpen(false);
    setNotice(`Copied ${result.imported.added}`);
  }
  async function signOut(){
    const left=unsynced(library.sync);
    if(left&&!(await confirm('Sign out?',{action:'Sign out',keep:'Stay',detail:`${left} ${left===1?'change is':'changes are'} not synced yet.`})))return;
    await account.signOut();
  }
  async function resolve(id,choice){await store.resolveConflict(id,choice,review.revision);setReview(await store.conflicts());await onChanged();}
  // The question says what this device loses by it.
  async function useCloud({id,local,cloud}){
    const ask=cloud?confirm('Use the account’s version?',{action:'Use it',keep:'Not now',detail:local?'What you changed on this device is lost. There is no undo.':'You deleted it here. It comes back.'})
      :confirm('Delete it here too?',{action:'Delete',keep:'Not now',detail:'It was deleted on another device. There is no undo.'});
    if(await ask)await resolve(id,'use-cloud');
  }
  const again=account.localOnly||account.phase==='session';
  return <section className="account-panel" aria-label="Account">
    <h2 className="t-caps">Account</h2>
    {account.owner?<>
      <p className="account-email">{account.user?.email||'Google account'}</p>
      <p role="status">{syncLabel(account,library.sync)}</p>
      {account.error&&<p className={account.phase==='offline'?'':'settings-notice'}>{account.error}</p>}
      {account.removal?<AccountRemovalControls account={account} library={library} onExport={onExport} busy={busy} act={act}/>:<>
      {!!library.sync?.conflicts?.length&&!review&&<Button disabled={busy} onClick={()=>act(async()=>setReview(await store.conflicts()))}>Review changes</Button>}
      {review?.items.map(item=><div className="account-conflict" key={item.id}>
        <h3 className="set">{item.local?outingLabel(item.local):item.cloud?outingLabel(item.cloud):'Deleted'}</h3>
        <p>{item.cloud?'Changed on another device':'Deleted on another device'}</p>
        {item.cloud&&<details><summary>See the account’s version</summary><p>{displayDate(item.cloud.visitDate||item.cloud.planDate)}{item.cloud.with&&`, with ${item.cloud.with}`}</p>{item.cloud.notes&&<p>{item.cloud.notes}</p>}{item.cloud.photos.length>0&&<div className="account-photos">{item.cloud.photos.map((photo,i)=><img key={i} src={photo} alt={`Account version photo ${i+1}`}/>)}</div>}</details>}
        <div className="words">
          {item.local&&<Word disabled={busy} onClick={()=>act(()=>resolve(item.id,'keep-both'))}>Keep both</Word>}
          <Word disabled={busy} onClick={()=>act(()=>useCloud(item))}>{item.cloud?'Use account’s':'Accept deletion'}</Word>
        </div>
      </div>)}
      {again&&<Button disabled={busy} onClick={()=>act(account.signIn)}>Sign in again</Button>}
      {!!guestCount&&<details open={copyOpen} onToggle={e=>setCopyOpen(e.currentTarget.open)}><summary>Copy what this device has</summary><p>{guestCount} {guestCount===1?'place':'places'} on this device, from before you signed in.</p><Word disabled={busy} onClick={()=>act(copy)}>{busy?'Copying':'Copy to account'}</Word></details>}
      <div className="words account-words">
        <Word disabled={busy} onClick={()=>act(()=>account.sync())}>Sync now</Word>
        <Word disabled={busy} onClick={()=>act(signOut)}>Sign out</Word>
        <AccountRemovalControls account={account} library={library} onExport={onExport} busy={busy} act={act}/>
      </div>
      </>}
    </>:<><p>Sign in to have your places on every device you use.</p><Button disabled={busy||account.phase==='loading'} onClick={()=>act(account.signIn)}>{busy?'Opening Google':'Sign in with Google'}</Button>{account.error&&<p className="settings-notice">{account.error}</p>}</>}
    {!account.owner&&!!account.unfinishedRemovals&&<><p>An account removal is not confirmed yet.</p><Word disabled={busy} onClick={()=>act(account.checkRemovals)}>Check again</Word></>}
    {account.removalNotice&&<p role="status">{account.removalNotice}</p>}
    {error&&error!==account.error&&<p className="settings-notice" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>;
}
