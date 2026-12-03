import {useEffect,useState} from 'react';
import useUnsavedChanges from './useUnsavedChanges.js';

const key = id => 'flow-notice-edit:' + id;
function recover(id, base) {
  if (!id) return {owner:'',text:'',base:''};
  try {
    const stored = localStorage.getItem(key(id));
    if (stored !== null) {
      try { const value=JSON.parse(stored); if(value?.kind==='notice-draft-v1' && typeof value.text==='string' && typeof value.base==='string') return {owner:id,text:value.text,base:value.base}; } catch { /* Older recovery stored the plain text. */ }
      return {owner:id,text:stored,base};
    }
  } catch { /* The editor still works when local recovery is unavailable. */ }
  return {owner:id,text:base,base};
}

export default function useNoticeDraft(id, serverText) {
  const [draft,setDraft]=useState(()=>recover(id,serverText));
  const [storageError,setStorageError]=useState(false);
  const dirty=Boolean(id && draft.owner===id && draft.text!==draft.base);
  useUnsavedChanges(dirty,'la respuesta del aviso');
  useEffect(()=>{
    setDraft(current=>{
      if(current.owner!==id)return recover(id,serverText);
      if(current.text===current.base || current.text===serverText)return {owner:id,text:serverText,base:serverText};
      return current;
    });
  },[id,serverText]);
  useEffect(()=>{
    if(!id || draft.owner!==id)return;
    try {
      if(draft.text!==draft.base)localStorage.setItem(key(id),JSON.stringify({kind:'notice-draft-v1',text:draft.text,base:draft.base}));
      else localStorage.removeItem(key(id));
      setStorageError(false);
    } catch {setStorageError(true);}
  },[id,draft]);
  return {
    text:draft.owner===id?draft.text:serverText,
    base:draft.owner===id?draft.base:serverText,
    dirty,storageError,
    setText:value=>setDraft(current=>current.owner===id?{...current,text:value}:{owner:id,text:value,base:serverText}),
    markSaved:(owner,text)=>setDraft(current=>current.owner===owner?{...current,base:text}:current),
    discard:()=>setDraft({owner:id,text:serverText,base:serverText}),
  };
}
