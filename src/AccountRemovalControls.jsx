import React,{useState} from 'react';
import {tally} from './app/outings.js';
import {Button,Sheet,Word} from './ui';
export default function AccountRemovalControls({account,library,onExport,busy,act}){
  const [open,setOpen]=useState(false),[confirmation,setConfirmation]=useState('');
  const working=busy||account.removalBusyOwner===account.owner;
  if(account.removal)return <>
    <p role="status">{working?'Removing photos':'The account is not fully removed yet.'}</p>
    <Button disabled={working} onClick={()=>act(account.resumeRemoval)}>{working?'Removing':'Carry on removing'}</Button>
    <div className="words account-words"><Word disabled={working} onClick={onExport}>Save a backup</Word><Word disabled={working} onClick={()=>act(account.signIn)}>Sign in again</Word><Word disabled={working} onClick={()=>act(account.signOut)}>Sign out</Word></div>
  </>;
  const here=tally(library.outings);
  // Refused before anything began: the reason is on the page, so the sheet goes.
  async function remove(){try{await account.beginRemoval(confirmation);}catch(e){setOpen(false);throw e;}}
  return <>
    <Word disabled={working} onClick={()=>{setConfirmation('');setOpen(true);}}>Remove account</Word>
    {open&&<Sheet title="Remove this account?" canDismiss={!working} onClose={()=>setOpen(false)} className="account-removal">
      <p>Deletes {account.user?.email||'this account'}{here&&` with its ${here}`}, from this device and from the account. There is no undo.</p>
      <Word disabled={working} onClick={onExport}>Save a backup first</Word>
      <label className="field"><span>Type DELETE to go on</span><input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck="false" disabled={working}/></label>
      <Button ink disabled={working||confirmation!=='DELETE'} onClick={()=>act(remove)}>{working?'Removing':'Remove'}</Button>
    </Sheet>}
  </>;
}
