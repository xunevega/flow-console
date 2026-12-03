import { useCallback, useEffect, useId } from 'react';

// One confirmation for the current workspace, even when several versions are edited.
const pending = new Map();
export function confirmWorkspaceNavigation() {
  const labels = [...new Set(pending.values())];
  if (!labels.length) return true;
  return window.confirm(`Hay cambios sin guardar en ${labels.join(', ')}. ¿Salir sin guardarlos en Flow? Los borradores recuperables se conservarán en este navegador.`);
}

export default function useUnsavedChanges(dirty, label = 'el editor') {
  const id = useId();
  useEffect(() => {
    if (!dirty) return undefined;
    pending.set(id, label);
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => { pending.delete(id); window.removeEventListener('beforeunload', warn); };
  }, [dirty, id, label]);
  return useCallback(() => pending.delete(id), [id]);
}
