import React,{useState} from 'react';
import {tally} from './app/outings.js';
import {Button,Sheet} from './ui';
export default function AccountRemovalControls({account,library,onExport,busy,act}){
  const [open,setOpen]=useState(false),[confirmation,setConfirmation]=useState('');
  const working=busy||account.removalBusyOwner===account.owner;
  if(account.removal)return <>
    <p role="status">{working?'Removing photos':'The account is not fully removed yet.'}</p>
    <div className="actions">
      <Button kind="plain" disabled={working} onClick={()=>act(account.resumeRemoval)}>{working?'Removing':'Carry on removing'}</Button>
      <Button kind="plain" disabled={working} onClick={onExport}>Save a backup</Button>
      <Button kind="plain" disabled={working} onClick={()=>act(account.signIn)}>Sign in again</Button>
      <Button kind="plain" disabled={working} onClick={()=>act(account.signOut)}>Sign out</Button>
    </div>
  </>;
  const here=tally(library.outings);
  // Refused before anything began: the reason is on the page, so the sheet goes.
  async function remove(){try{await account.beginRemoval(confirmation);}catch(e){setOpen(false);throw e;}}
  return <>
    <Button kind="plain" className="settings-delete" disabled={working} onClick={()=>{setConfirmation('');setOpen(true);}}>Remove account</Button>
    {open&&<Sheet title="Remove this account?" canDismiss={!working} onClose={()=>setOpen(false)}>
      <p>Deletes {account.user?.email||'this account'}{here&&` with its ${here}`}, from this device and from the account. There is no undo.</p>
      <label className="field"><span>Type DELETE to go on</span><input className="input" value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck="false" disabled={working}/></label>
      <div className="actions">
        <Button disabled={working||confirmation!=='DELETE'} onClick={()=>act(remove)}>{working?'Removing':'Remove'}</Button>
        <Button kind="plain" disabled={working} onClick={onExport}>Save a backup first</Button>
      </div>
    </Sheet>}
  </>;
}
