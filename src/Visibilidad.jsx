import EditorTexto from "./EditorTexto.jsx";
import { useEffect, useRef, useState } from "react";
import useUnsavedChanges, { confirmWorkspaceNavigation } from "./useUnsavedChanges.js";
import "./workspace-usability.css";
import Distribucion from "./Distribucion.jsx";
import Radar from "./Radar.jsx";

// Visibilidad prepara artículos y versiones. La revisión editorial y la
// autorización de una publicación se hacen en el editor de Publicación.

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : "");

// Canales que pueden abrir el publicador existente; el resto conserva la entrega manual.
const PUBLICADORES = {linkedin:"linkedin",linkedin_article:"linkedin",linkedin_newsletter:"linkedin",instagram:"instagram",pinterest:"pinterest",blog:"blog",youtube:"youtube",youtube_long:"youtube",tiktok:"tiktok",reels:"instagram"};
const DESTINOS = { linkedin:"https://www.linkedin.com/feed/", linkedin_article:"https://www.linkedin.com/", linkedin_newsletter:"https://www.linkedin.com/", substack:"https://substack.com/", substack_notes:"https://substack.com/notes", medium:"https://medium.com/new-story", reddit:"https://www.reddit.com/", pinterest:"https://www.pinterest.com/pin-builder/", instagram:"https://www.instagram.com/", youtube:"https://studio.youtube.com/", youtube_long:"https://studio.youtube.com/", tiktok:"https://www.tiktok.com/upload", reels:"https://www.instagram.com/" };
const FORMATOS = { blog:[1200,628],linkedin:[1200,628],linkedin_article:[1200,628],linkedin_newsletter:[1200,628],substack:[1200,628],substack_notes:[1080,1080],medium:[1200,628],reddit:[1200,628],pinterest:[1000,1500],instagram:[1080,1350],youtube_long:[1920,1080],youtube:[1080,1920],tiktok:[1080,1920],reels:[1080,1920] };
const VIDEO = new Set(["youtube","youtube_long","tiktok","reels"]);
async function adaptarImagen(nombre, red) {
  const img = new Image();
  await new Promise((resolve,reject) => { img.onload=resolve; img.onerror=()=>reject(new Error("No se pudo leer la portada")); img.src="/media/publications/"+encodeURIComponent(nombre); });
  const [w,h] = FORMATOS[red] || FORMATOS.blog;
  const canvas = document.createElement("canvas"); canvas.width=w; canvas.height=h;
  const ctx=canvas.getContext("2d"); if (!ctx) throw new Error("No se pudo adaptar la imagen");
  const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
  ctx.fillStyle="#ffffff"; ctx.fillRect(0,0,w,h);
  ctx.drawImage(img,(w-img.naturalWidth*scale)/2,(h-img.naturalHeight*scale)/2,img.naturalWidth*scale,img.naturalHeight*scale);
  return canvas.toDataURL("image/jpeg",0.92);
}

function Estado({ ok, si, no }) {
  return <span className={`vis-estado ${ok ? "ok" : "mal"}`}>{ok ? si : no}</span>;
}

function Version({ red, nombre, textoVersion, api, avisar, articulo, imagen, recargar, onOpenPublication }) {
  const [texto, setTexto] = useState(textoVersion);
  const [savedText,setSavedText]=useState(textoVersion);
  const previousVersion=useRef(textoVersion);
  useUnsavedChanges(texto!==savedText,"la versión de "+nombre);
  const [media, setMedia] = useState(articulo.medios?.[red] || "");
  const savedMedia=articulo.medios?.[red]||"";
  useEffect(()=>setMedia(savedMedia),[savedMedia]);
  const [enlace, setEnlace] = useState(articulo.enlaces?.[red] || "");
  const [trabajando,setTrabajando] = useState(false);
  useEffect(()=>{const previous=previousVersion.current;setTexto(current=>current===previous?textoVersion:current);previousVersion.current=textoVersion;setSavedText(textoVersion);},[textoVersion]);
  async function guardarVersion() {
    setTrabajando(true);
    try { await api(`/visibilidad/borradores/${articulo.id}/versiones/${red}`,{method:"PATCH",body:JSON.stringify({texto})}); setSavedText(texto); setHecho("Versión guardada"); }
    catch(e){avisar(e.message,true);} finally{setTrabajando(false);}
  }
  async function guardarMedia(dataUrl,type,name) {
    const r=await api("/publications/media",{method:"POST",body:JSON.stringify({dataUrl,type,name,targetId:"blog"})});
    if(!r.fileName) throw new Error("No se recibió el archivo");
    await api(`/visibilidad/borradores/${articulo.id}/medios/${red}`,{method:"PUT",body:JSON.stringify({nombre:r.fileName})});
    setMedia(r.fileName);
  }
  async function adaptar() {
    setTrabajando(true);
    try{await guardarMedia(await adaptarImagen(imagen,red),"image/jpeg",red+".jpg");setHecho("Imagen adaptada");}catch(e){avisar(e.message,true);}finally{setTrabajando(false);}
  }
  async function subirVideo(event) {
    const f=event.target.files?.[0];event.target.value="";if(!f)return;
    if(!["video/mp4","video/webm","video/quicktime"].includes(f.type)||f.size>100*1024*1024){avisar("Vídeo MP4, MOV o WebM de hasta 100 MB.",true);return;}
    setTrabajando(true);
    try{const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);});await guardarMedia(data,f.type,f.name);setHecho("Vídeo adjuntado");}catch(e){avisar(e.message,true);}finally{setTrabajando(false);}
  }
  async function confirmar() {
    setTrabajando(true);
    try{await api(`/visibilidad/borradores/${articulo.id}/enlaces/${red}`,{method:"PUT",body:JSON.stringify({url:enlace})});setHecho("Publicación registrada por ti");}catch(e){avisar(e.message,true);}finally{setTrabajando(false);}
  }
  const [hecho, setHecho] = useState("");
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setHecho("Copiado");
    } catch {
      setHecho("No se pudo copiar");
    }
  };
  const abrirPublicador = async () => {
    setTrabajando(true);
    try {
      if(texto!==savedText) await api(`/visibilidad/borradores/${articulo.id}/versiones/${red}`,{method:'PATCH',body:JSON.stringify({texto})});
      setSavedText(texto);
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const targetId=PUBLICADORES[red];
      onOpenPublication({source:'publication',targetId,caption:texto,imageUrl:VIDEO.has(red)?'':media?'/media/publications/'+encodeURIComponent(media):imagen?'/media/publications/'+encodeURIComponent(imagen):'',videoUrl:VIDEO.has(red)&&media?'/media/publications/'+encodeURIComponent(media):'',linkedinMode:['linkedin_article','linkedin_newsletter'].includes(red)?'article':'post',linkUrl:articulo.url||'',updatedAt:Date.now()});
    } catch(error){avisar(error.message,true);}finally{setTrabajando(false);}
  };
  return (
    <article className="vis-version">
      <header>
        <b>{nombre}</b>
        <div>
          <button type="button" className="button ghost" onClick={copiar}>Copiar</button>
        </div>
      </header>
      <textarea rows={8} disabled={trabajando} value={texto} onChange={e=>setTexto(e.target.value)} />
      <div className="vis-acciones">
        <button type="button" className="button ghost" disabled={trabajando||!texto.trim()} onClick={guardarVersion}>Guardar versión</button>
        <button type="button" className="button danger" disabled={trabajando} onClick={async () => {
          if (!window.confirm(`¿Borrar el texto de ${nombre}? No borra publicaciones en la plataforma.`)) return;
          setTrabajando(true);
          try { await api(`/visibilidad/borradores/${articulo.id}/versiones/${red}`, { method: "DELETE" }); await recargar(); avisar("Texto borrado."); }
          catch (e) { avisar(e.message, true); } finally { setTrabajando(false); }
        }}>Borrar texto</button>
        {DESTINOS[red] && <a href={DESTINOS[red]} target="_blank" rel="noreferrer">Abrir plataforma</a>}
        {imagen && !VIDEO.has(red) && <button type="button" className="button ghost" disabled={trabajando} onClick={adaptar}>Adaptar imagen {FORMATOS[red]?.join(" × ")}</button>}
      </div>
      {VIDEO.has(red) && <label>Adjuntar vídeo (guion preparado, montaje externo)<input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={subirVideo} disabled={trabajando}/></label>}
      {media && (VIDEO.has(red) ? <video controls src={"/media/publications/"+encodeURIComponent(media)} style={{maxWidth:"100%"}}/> : <img src={"/media/publications/"+encodeURIComponent(media)} alt="Versión visual" style={{maxWidth:220,maxHeight:220}}/>)}
      {media && <a href={"/media/publications/"+encodeURIComponent(media)} download>Descargar archivo</a>}
      {DESTINOS[red] && <div className="vis-acciones"><input type="url" placeholder="URL de la publicación real" value={enlace} onChange={e=>setEnlace(e.target.value)}/><button type="button" className="button ghost" disabled={trabajando||!enlace.trim()} onClick={confirmar}>Registrar publicada</button></div>}
      {PUBLICADORES[red] && onOpenPublication && <button type="button" className="button" disabled={trabajando||!texto.trim()} onClick={abrirPublicador}>Revisar y publicar en Publicación →</button>}
      {hecho && <small>{hecho}</small>}
    </article>
  );
}

const PRIORIDAD={prioritario:"Prioritario",recomendado:"Recomendado",opcional:"Opcional",no_recomendado:"No recomendado"};
const sugeridos=(lista)=> (lista||[]).filter(r=>["prioritario","recomendado"].includes(r.prioridad)).map(r=>r.canal);
function Recomendaciones({lista,redes}) {
  if(!lista?.length)return null;
  return <div className="vis-lista">{lista.map(r=><article key={r.canal}><b>{redes[r.canal]||r.canal} · {PRIORIDAD[r.prioridad]}</b><p>{r.motivo}</p><small>{[r.formato,r.momento].filter(Boolean).join(" · ")}</small></article>)}</div>;
}
function recoverArticle(b) { try { const draft=JSON.parse(localStorage.getItem('flow-article-draft:'+b.id)||'null');return b.estado!=='publicado'&&draft?.revision===b.actualizado?draft:null; } catch { return null; } }
function Borrador({ b, fichas, redes, api, recargar, avisar, onOpenPublication }) {
  const [recovered]=useState(()=>recoverArticle(b));
  const [abierto, setAbierto] = useState(Boolean(recovered));
  const [titulo, setTitulo] = useState(recovered?.titulo ?? b.titulo);
  const [redActiva, setRedActiva] = useState("");
  const [descripcion, setDescripcion] = useState(recovered?.descripcion ?? b.descripcion);
  const [cuerpo, setCuerpo] = useState(recovered?.cuerpo ?? b.cuerpo);
  const [imagen, setImagen] = useState(recovered?.imagen ?? b.imagen ?? "");
  const [biblioteca, setBiblioteca] = useState([]);
  const [recomendaciones,setRecomendaciones]=useState(b.recomendaciones||[]);
  const [elegidos,setElegidos]=useState(b.recomendaciones?.length?sugeridos(b.recomendaciones):Object.keys(redes).filter(k=>!VIDEO.has(k)));
  const recomendar = async () => {
    setOcupado("recomendaciones");
    try {
      if(cambiado) await api(`/visibilidad/borradores/${b.id}`,{method:"PATCH",body:JSON.stringify({titulo,descripcion,cuerpo,imagen})});
      const r=await api(`/visibilidad/borradores/${b.id}/recomendaciones`,{method:"POST"});
      setRecomendaciones(r.recomendaciones);setElegidos(sugeridos(r.recomendaciones));
      avisar("Recomendaciones editoriales preparadas.");
    }catch(e){avisar(e.message,true);}finally{setOcupado("");}
  };
  const preparar = async () => {
    setOcupado("versiones");
    try {
      if(cambiado) await api(`/visibilidad/borradores/${b.id}`,{method:"PATCH",body:JSON.stringify({titulo,descripcion,cuerpo,imagen})});
      const r=await api(`/visibilidad/borradores/${b.id}/versiones`,{method:"POST",body:JSON.stringify({canales:elegidos})});
      const errores=[];
      if(imagen){
        const cache=new Map();
        for(const red of elegidos.filter(k=>!VIDEO.has(k)&&r.versiones?.[k])){
          try{
            const formato=(FORMATOS[red]||FORMATOS.blog).join("x");
            if(!cache.has(formato)){
              const dataUrl=await adaptarImagen(imagen,red);
              const media=await api("/publications/media",{method:"POST",body:JSON.stringify({dataUrl,type:"image/jpeg",name:formato+".jpg",targetId:"blog"})});
              if(!media.fileName)throw new Error("Subida sin archivo");
              cache.set(formato,media.fileName);
            }
            await api(`/visibilidad/borradores/${b.id}/medios/${red}`,{method:"PUT",body:JSON.stringify({nombre:cache.get(formato)})});
          }catch(e){errores.push(red+": "+e.message);}
        }
      }
      await recargar();
      if(errores.length){avisar("Textos preparados; imágenes pendientes: "+errores.join("; "),true);return;}
      avisar(r.errorVersiones ? "Faltan versiones: "+r.errorVersiones : "Versiones preparadas. Todavía no se han publicado.",Boolean(r.errorVersiones));
    }catch(e){avisar(e.message,true);}finally{setOcupado("");}
  };
  const cargarBiblioteca = async () => {
    try { const r = await api("/visibilidad/imagenes"); setBiblioteca(r.imagenes || []); }
    catch (error) { avisar(error.message, true); }
  };
  const subirImagen = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 8*1024*1024) { avisar("Selecciona JPG, PNG o WebP de hasta 8 MB.", true); return; }
    setOcupado("imagen");
    try {
      const dataUrl = await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error("No se pudo leer la imagen")); reader.readAsDataURL(file); });
      const r = await api("/publications/media", { method:"POST", body:JSON.stringify({name:file.name,type:file.type,dataUrl,targetId:"blog"}) });
      if (!r.fileName) throw new Error("La subida no devolvió el archivo");
      setImagen(r.fileName);
      setBiblioteca(current => [r.fileName,...current.filter(x => x !== r.fileName)]);
      avisar("Imagen cargada. Guarda los cambios del artículo.");
    } catch (error) { avisar(error.message,true); } finally { setOcupado(""); }
  };
  const [ocupado, setOcupado] = useState("");
  const cambiado = titulo !== b.titulo || descripcion !== b.descripcion || cuerpo !== b.cuerpo || imagen !== (b.imagen || "");
  const clearArticlePending=useUnsavedChanges(cambiado,"el artículo «"+titulo+"»");
  const editSnapshot=JSON.stringify({titulo,descripcion,cuerpo,imagen}),latestEdit=useRef(editSnapshot);
  useEffect(()=>{latestEdit.current=editSnapshot;},[editSnapshot]);
  useEffect(()=>{try{if(cambiado)localStorage.setItem('flow-article-draft:'+b.id,JSON.stringify({revision:b.actualizado,titulo,descripcion,cuerpo,imagen}));else localStorage.removeItem('flow-article-draft:'+b.id);}catch{ /* El borrador local no sustituye al guardado en Flow. */ }},[cambiado,b.id,b.actualizado,titulo,descripcion,cuerpo,imagen]);
  const ficha = fichas.find((f) => f.id === b.producto);

  const guardar = async () => {
    setOcupado("guardar");
    try {
      await api(`/visibilidad/borradores/${b.id}`, { method: "PATCH", body: JSON.stringify({ titulo, descripcion, cuerpo, imagen }) });
      await recargar();
      avisar("Guardado.");
    } catch (error) {
      avisar(error.message, true);
    } finally {
      setOcupado("");
    }
  };
  const publicar = async () => {
    if(!onOpenPublication){avisar('El editor de Publicación no está disponible. Conserva el borrador y vuelve a abrir este apartado.',true);return;}
    const submitted={titulo,descripcion,cuerpo,imagen},snapshot=editSnapshot;
    setOcupado("publicar");
    try {
      if (cambiado) await api(`/visibilidad/borradores/${b.id}`, { method: "PATCH", body: JSON.stringify(submitted) });
      await recargar();
      if(latestEdit.current!==snapshot){avisar('Se guardó la versión anterior. Has seguido editando; guarda los cambios actuales antes de abrir Publicación.');return;}
      clearArticlePending();
      try{localStorage.removeItem('flow-article-draft:'+b.id);}catch{ /* La copia local no impide revisar el borrador guardado. */ }
      onOpenPublication({source:'publication',targetId:'blog',caption:submitted.titulo+'\n\n'+submitted.cuerpo,originalCaption:submitted.titulo+'\n\n'+(b.original||b.cuerpo),imageUrl:submitted.imagen?'/media/publications/'+encodeURIComponent(submitted.imagen):'',blogArticleDraft:{title:submitted.titulo,excerpt:submitted.descripcion,lede:submitted.descripcion},visibilityDraftId:b.id});
    } catch (error) {
      avisar(error.message, true);
    } finally {
      setOcupado("");
    }
  };
  const borrar = async () => {
    if (!window.confirm("¿Borrar definitivamente este borrador?")) return;
    try {
      await api(`/visibilidad/borradores/${b.id}`, { method: "DELETE" });
      await recargar();
    } catch (error) {
      avisar(error.message, true);
    }
  };

  return (
    <article className={`vis-borrador ${b.estado}`}>
      <header><button type="button" className="workspace-disclosure" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <div>
          <b>{b.titulo}</b>
          <small>
            {b.estado === "publicado" ? `Publicado ${fecha(b.publicado)}` : `Borrador · ${fecha(b.actualizado)}`}
            {ficha ? ` · ${ficha.nombre}` : ""}
            {b.busqueda ? ` · «${b.busqueda}»` : ""}
          </small>
        </div>
        <span aria-hidden="true">{abierto ? "▾" : "▸"}</span>
      </button></header>

      {abierto && b.estado !== "publicado" && (
        <div className="vis-editor">
          <label>Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} /></label>
          <label>Descripción para Google <small>{descripcion.length}/160</small><textarea rows={2} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={300} /></label>
          <div><strong>Artículo</strong><EditorTexto label="Contenido del artículo" value={cuerpo} onChange={setCuerpo} rows={18}/></div>
          <div>
              <small>Imagen de portada</small>
              <div className="vis-acciones">
                <label>Subir imagen <input type="file" accept="image/png,image/jpeg,image/webp" onChange={subirImagen} disabled={Boolean(ocupado)} /></label>
                <button type="button" className="button ghost" onClick={cargarBiblioteca} disabled={Boolean(ocupado)}>Elegir de la biblioteca</button>
              </div>
              <div className="vis-imagenes elegir">
                <button type="button" className={`vis-sin-imagen ${!imagen ? "elegida" : ""}`} onClick={() => setImagen("")}>Sin imagen</button>
                {[...new Set([imagen,...biblioteca].filter(Boolean))].map(nombre => (
                  <button type="button" key={nombre} className={imagen === nombre ? "elegida" : ""} onClick={() => setImagen(nombre)}>
                    <img src={`/media/publications/${encodeURIComponent(nombre)}`} alt="Portada" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          <div className="vis-acciones">
            <button type="button" className="button" onClick={publicar} disabled={Boolean(ocupado)||!onOpenPublication}>{ocupado === "publicar" ? "Guardando para revisar…" : "Revisar en Publicación →"}</button>
            <button type="button" className="button ghost" onClick={guardar} disabled={!cambiado || Boolean(ocupado)}>Guardar cambios</button>
            <button type="button" className="button ghost" onClick={borrar} disabled={Boolean(ocupado)}>Borrar borrador</button>
          </div>
        </div>
      )}

      {abierto && b.estado === "publicado" && (
        <div className="vis-publicado">
          <p>
            <a href={b.url} target="_blank" rel="noreferrer">{b.url}</a>
            {" · "}
            {b.aviso?.estado === "ok" ? "Bing avisado" : b.aviso?.estado === "sin_clave" ? "Aviso a Bing sin configurar" : b.aviso ? `Aviso a Bing: ${b.aviso.estado}` : ""}
          </p>
          {b.lecciones?.length > 0 && <p className="est-pie">Aprendido de tus cambios: {b.lecciones.join(" · ")}</p>}
          {b.errorVersiones && <p className="vis-error">No se pudieron preparar las versiones: {b.errorVersiones}</p>}

        </div>
      )}
      {abierto && <div className="vis-editor">
        <h3>Distribuir artículo</h3>
        <p className="est-pie">Recomendaciones editoriales, no predicciones de alcance. Los vídeos los produces tú.</p>
        <button type="button" className="button ghost" disabled={Boolean(ocupado)||!cuerpo.trim()} onClick={recomendar}>{ocupado==="recomendaciones"?"Analizando…":"Recomendar destinos y momento"}</button>
        <Recomendaciones lista={recomendaciones} redes={redes}/>
        <button type="button" className="button ghost" disabled={!recomendaciones.length||Boolean(ocupado)} onClick={()=>setElegidos(sugeridos(recomendaciones))}>Seleccionar recomendados</button>
        <div className="vis-acciones">{Object.entries(redes).map(([red,nombre])=><label key={red}><input type="checkbox" checked={elegidos.includes(red)} onChange={e=>setElegidos(current=>e.target.checked?[...current,red]:current.filter(k=>k!==red))}/>{nombre}</label>)}</div>
        <button type="button" className="button" disabled={Boolean(ocupado)||!elegidos.length||!cuerpo.trim()} onClick={preparar}>{ocupado==="versiones"?"Preparando…":"Preparar todos los destinos seleccionados"}</button>
        {b.errorVersiones && <p className="vis-error">Versiones pendientes: {b.errorVersiones}</p>}
        {Object.keys(b.versiones || {}).length > 0 && <details className="vis-text-generator">
          <summary>Versiones de texto · {Object.keys(b.versiones).length} destinos</summary>
          <label className="vis-destination-label">Versión que quieres editar
            <select value={Object.hasOwn(b.versiones || {}, redActiva) ? redActiva : Object.keys(b.versiones || {})[0]} onChange={e => setRedActiva(e.target.value)}>
              {Object.keys(b.versiones || {}).map(red => <option key={red} value={red}>{redes[red] || red}</option>)}
            </select>
          </label>
          <div className="vis-versiones">{Object.entries(b.versiones || {}).map(([red,t]) => <div key={red} hidden={red !== (Object.hasOwn(b.versiones || {}, redActiva) ? redActiva : Object.keys(b.versiones || {})[0])}><Version red={red} nombre={redes[red]||red} textoVersion={t} titulo={b.titulo} api={api} avisar={avisar} articulo={b} imagen={imagen} recargar={recargar} onOpenPublication={onOpenPublication}/></div>)}</div>
        </details>}
      </div>}
    </article>
  );
}

function Fichas({ fichas, api, recargar, avisar }) {
  const [lista, setLista] = useState(fichas);
  const [actualizando, setActualizando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const editado = JSON.stringify(lista) !== JSON.stringify(fichas);
  const previousFichas=useRef(fichas);
  useUnsavedChanges(editado,"las fichas de proyectos");
  const actualizar = async () => {
    setActualizando(true);
    try {
      const r = await api("/visibilidad/fichas/actualizar", { method: "POST" });
      await recargar();
      avisar(`${r.actualizadas} proyectos actualizados · ${r.nuevas} nuevos.${r.parciales ? ` ${r.parciales} usan el resumen del catálogo porque su página no respondió.` : ""}`);
    } catch (error) { avisar(error.message, true); }
    finally { setActualizando(false); }
  };
  useEffect(() => {const previous=previousFichas.current;setLista(current=>JSON.stringify(current)===JSON.stringify(previous)?fichas:current);previousFichas.current=fichas;}, [fichas]);
  const cambiar = (i, campo, valor) => setLista(lista.map((f, j) => (j === i ? { ...f, [campo]: valor } : f)));
  const guardar = async () => {
    setGuardando(true);
    try {
      const saved=await api("/visibilidad/fichas", { method: "PUT", body: JSON.stringify({ fichas: lista }) });
      setLista(saved.fichas);
      await recargar();
      avisar("Fichas guardadas.");
    } catch (error) {
      avisar(error.message, true);
    } finally { setGuardando(false); }
  };
  return (
    <section className="panel est-panel vis-fichas">
      <div className="est-panel-cab"><h3>Documentación de proyectos</h3><small>{lista.length} fichas</small></div>
      <div className="vis-acciones">
        <button type="button" className="button" onClick={actualizar} disabled={actualizando || guardando || editado}>{actualizando ? "Leyendo proyectos y actualizando…" : "Actualizar desde Æternal Flow"}</button>
        <small>{editado ? "Guarda tus cambios antes de actualizar desde la web." : "Lee los proyectos publicados y completa sus características y búsquedas en foros. Las fichas que no estén en la web se conservan."}</small>
      </div>
      <fieldset disabled={actualizando || guardando} style={{border:0,padding:0,margin:0,minWidth:0}}>
      {lista.map((f, i) => (
        <fieldset key={f.id || i}>
          <legend>{f.nombre || "Nuevo proyecto"}</legend>
          {f.fuente && <p className="est-pie"><a className="button ghost" href={f.fuente} target="_blank" rel="noreferrer">Ver fuente</a> Actualizado {fecha(f.actualizado)}{f.fuenteParcial ? " · solo resumen del catálogo" : ""}</p>}
          <div className="vis-fila">
            <label>Nombre<input value={f.nombre} onChange={(e) => cambiar(i, "nombre", e.target.value)} /></label>
            <label>Web<input value={f.url || ""} onChange={(e) => cambiar(i, "url", e.target.value)} /></label>
            <label>Demo<input value={f.demo || ""} onChange={(e) => cambiar(i, "demo", e.target.value)} /></label>
          </div>
          <label>Para quién<textarea rows={2} value={f.para || ""} onChange={(e) => cambiar(i, "para", e.target.value)} /></label>
          <label>Hechos<textarea rows={3} value={f.hechos || ""} onChange={(e) => cambiar(i, "hechos", e.target.value)} /></label>
          <label>Qué buscar en foros (en inglés, separado por comas; vacío = lo de serie)<input value={f.buscar || ""} onChange={(e) => cambiar(i, "buscar", e.target.value)} /></label>
          <button type="button" className="button ghost" onClick={() => setLista(lista.filter((_, j) => j !== i))}>Borrar ficha</button>
        </fieldset>
      ))}
      <div className="vis-acciones">
        <button type="button" className="button ghost" onClick={() => setLista([...lista, { id: "", nombre: "", url: "", demo: "", para: "", hechos: "" }])}>Añadir ficha</button>
        <button type="button" className="button" onClick={guardar}>{guardando ? "Guardando…" : "Guardar fichas"}</button>
      </div>
      </fieldset>
    </section>
  );
}

export default function Visibilidad({ api, onOpenPublication, modo = "visibilidad" }) {
  const [apartado, setApartado] = useState(()=>{try{const saved=sessionStorage.getItem('flow-visibility-section:'+modo);return (modo==='editorial'?['plan','especiales']:['radar','distribucion','oportunidades','articulos','proyectos']).includes(saved)?saved:modo==='editorial'?'':'radar';}catch{return modo==='editorial'?'':'radar';}});
  const [articleQuery,setArticleQuery]=useState('');
  function changeApartado(id){if(!confirmWorkspaceNavigation())return;setApartado(id);try{sessionStorage.setItem('flow-visibility-section:'+modo,id);}catch{ /* La navegación sigue disponible sin almacenamiento local. */ }}
  const [datos, setDatos] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const [mensaje, setMensaje] = useState({ texto: "", error: false });
  const [enfoqueSemanal, setEnfoqueSemanal] = useState("");
  const [temaEspecial, setTemaEspecial] = useState("");
  const [tema, setTema] = useState("");
  const [producto, setProducto] = useState("");
  const [vez, setVez] = useState(0);

  const avisar = (texto, error = false) => setMensaje({ texto, error });
  const recargar = () => api("/visibilidad").then(setDatos);

  useEffect(() => {
    let vivo = true;
    api("/visibilidad")
      .then((r) => vivo && setDatos(r))
      .catch((e) => vivo && setMensaje({ texto: e.message, error: true }));
    return () => {
      vivo = false;
    };
  }, [api, vez]);

  const copiarPlan = async (texto) => {
    try { await navigator.clipboard.writeText(texto); avisar("Texto copiado. Revísalo antes de publicarlo o enviarlo."); }
    catch { avisar("No se pudo copiar. Puedes seleccionar el texto del plan.", true); }
  };
  const generarSemana = async () => {
    if (datos?.planSemanal && !window.confirm("¿Sustituir el plan semanal guardado por uno nuevo?")) return;
    setOcupado("plan"); avisar("Preparando publicaciones y newsletter…");
    try { await api("/visibilidad/plan-semanal", { method: "POST", body: JSON.stringify({ enfoque: enfoqueSemanal, soloNewsletter: modo === "editorial" }) }); await recargar(); avisar("Plan guardado. Revisa los materiales pendientes antes de publicar."); }
    catch (e) { avisar(e.message, true); } finally { setOcupado(""); }
  };
  const buscarIdeas = async () => {
    setOcupado("ideas");
    avisar("");
    try {
      await api("/visibilidad/ideas", { method: "POST" });
      setVez((v) => v + 1);
    } catch (error) {
      avisar(error.message, true);
    } finally {
      setOcupado("");
    }
  };
  const escribir = async (idea) => {
    setOcupado(idea.id || "tema");
    avisar("Escribiendo el borrador… (tarda un minuto)");
    try {
      await api("/visibilidad/borradores", { method: "POST", body: JSON.stringify(idea) });
      await recargar();
      setTema("");
      setApartado("articulos");try{sessionStorage.setItem("flow-visibility-section:"+modo,"articulos");}catch{ /* Sin almacenamiento local la pantalla sigue disponible. */ }
      avisar("Borrador listo: abre el artículo para revisarlo.");
    } catch (error) {
      avisar(error.message, true);
    } finally {
      setOcupado("");
    }
  };

  const ideas = datos?.ideas || { lista: [] };
  const fichas = datos?.fichas || [];
  const nombreFicha = (id) => fichas.find((f) => f.id === id)?.nombre || "";

  return (
    <main className={`stats-workspace ${modo === "visibilidad" && apartado === "radar" ? "visibility-radar-workspace" : ""}`}>
      <section className="stats-shell est vis">
        <header className="est-cabecera">
          <div>
            <span className="eyebrow">Visibilidad</span>
            <h2>{modo === "editorial" ? "Planificación de newsletter y especiales" : apartado === "radar" ? "Radar de hoy" : "Dónde publicar y distribuir tus artículos"}</h2>
          </div>
          {datos && apartado !== "radar" && (
            <div className="est-nav">
              <Estado ok={datos.estado.ia} si="IA lista" no="Falta IA" />
              <Estado ok={datos.estado.blog} si="Blog conectado" no="Blog sin token" />
              <Estado ok={datos.estado.indexnow} si="Aviso a Bing listo" no="Aviso a Bing sin clave" />
            </div>
          )}
        </header>

        <p className="est-frase">
          {modo === "editorial" ? "Prepara la próxima lectura del correo o un especial ocasional. La redacción, la maquetación y el envío están aquí, en Publicación." : apartado === "radar" ? "Encuentra una conversación o un tema en el que aportar. Revisa la evidencia y prepara la respuesta o publicación en el editor de siempre." : "Elige dónde publicar tus artículos, adapta cada versión al sitio y conserva el enlace de cada entrega. Añade comunidades con sus normas; las conversaciones siguen en Avisos."}
        </p>

        {mensaje.texto && apartado !== "radar" && <div role={mensaje.error ? "alert" : "status"} className={`publication-feedback ${mensaje.error ? "error" : "success"}`}>{mensaje.texto}</div>}
        {!datos && !mensaje.error && apartado !== "radar" && <p className="est-vacio">Cargando…</p>}
        {modo === "visibilidad" && apartado === "radar" && <Radar api={api} onOpenPublication={onOpenPublication} onShowSections={() => changeApartado("")}/>}
        {modo === "visibilidad" && apartado !== "radar" && !datos && <button type="button" className="button ghost" onClick={() => changeApartado("radar")}>Volver al Radar de hoy</button>}

        {datos && apartado !== "radar" && (
          <>
            <nav className="vis-section-menu" aria-label="Apartados de Visibilidad" hidden={Boolean(apartado)}>
              {[
                ["radar", "R", "Radar de hoy", "Descubre conversaciones y actualidad con fuentes, relación temática y material pendiente.", "#448675"],
                ["distribucion", "D", "Distribución", "Adapta artículos, imágenes y vídeos. Detecta qué difundir y qué preparar con fuentes recientes.", "#448675"],
                ["especiales", "E", "Especiales ocasionales", "Dossiers, comparativas o recursos para captar suscriptores. El tema decide formato y extensión.", "#8b703d"],
                ["plan", "S", "Plan de próxima edición", "Prepara la lectura del próximo correo.", "#426b9b"],
                ["oportunidades", "O", "Oportunidades editoriales", "Explora ideas y prepara un texto a partir de un tema.", "#448675"],
                ["articulos", "A", "Artículos", "Revisa borradores, publica y adapta las versiones para cada destino.", "#426b9b"],
                ["proyectos", "P", "Documentación de proyectos", "Actualiza características y búsquedas en foros desde Æternal Flow.", "#75658e"],
              ].filter(([id]) => modo === "editorial" ? ["plan","especiales"].includes(id) : !["plan","especiales"].includes(id)).map(([id,icon,nombre,descripcion,color]) => <button type="button" key={id} onClick={() => changeApartado(id)} aria-label={`Abrir ${nombre}`}>
                <span className="vis-section-icon" style={{background:color}} aria-hidden="true">{icon}</span>
                <strong>{nombre}</strong><span className="vis-section-description">{descripcion}</span><span className="vis-section-open">Abrir →</span>
              </button>)}
            </nav>
            {apartado && apartado !== "radar" && <div className="vis-section-back"><button type="button" className="button" onClick={() => changeApartado("")}>{modo === "editorial" ? "← Planificación" : "← Apartados de Visibilidad"}</button>{modo === "visibilidad" && <button type="button" className="button ghost" onClick={() => changeApartado("radar")}>Radar de hoy</button>}</div>}
            {apartado === "distribucion" && <Distribucion api={api} onOpenPublication={onOpenPublication} onOpenRadar={() => changeApartado("radar")} />}
            <section className="panel est-panel" hidden={apartado !== "especiales"}>
              <div className="est-panel-cab"><h3>Especiales ocasionales</h3></div>
              <p>La newsletter semanal puede ser una lectura interesante. De vez en cuando, prepara un especial que dé un motivo concreto para suscribirse: divulgación, una comparativa, una colección o una guía. La extensión depende del contenido.</p>
              <label>Tema o idea (opcional)<textarea rows={3} value={temaEspecial} maxLength={1200} onChange={e=>setTemaEspecial(e.target.value)} placeholder="Un tema general, una curiosidad, varias herramientas, un proyecto… Si lo dejas vacío, Flow propone uno."/></label>
              <button type="button" className="button" disabled={Boolean(ocupado)} onClick={async()=>{
                setOcupado("especial");avisar("Preparando propuesta de especial y promoción…");
                try{await api("/visibilidad/especiales",{method:"POST",body:JSON.stringify({tema:temaEspecial})});await recargar();avisar("Propuesta guardada. El material y su entrega deben prepararse antes de anunciarlo.");}catch(e){avisar(e.message,true);}finally{setOcupado("");}
              }}>{ocupado === "especial" ? "Preparando…" : "Proponer un especial"}</button>
              <p className="est-pie">Prepara una propuesta y los textos de promoción. No genera por sí solo el dossier final ni activa entregas automáticas.</p>
              {!(datos.especiales||[]).length&&<p className="est-vacio">Todavía no hay especiales propuestos.</p>}
              {(datos.especiales||[]).map(e=><details className="vis-text-generator" key={e.id}>
                <summary>{e.titulo} · {e.formato}</summary>
                <p><strong>Para quién:</strong> {e.publico}</p><p><strong>Por qué:</strong> {e.interes}</p><p><strong>Cuándo:</strong> {e.momento}</p><p><strong>Alcance:</strong> {e.alcance}</p>
                {[["Índice y contenido",e.indice],["Material por preparar",e.materiales],["Fuentes y hechos por verificar",e.verificaciones],["Antes de ofrecerlo",e.terminado],["Qué medir",e.medicion]].map(([titulo,items])=><details className="vis-text-generator" key={titulo}><summary>{titulo}</summary><ul>{items.map((x,i)=><li key={i}>{x}</li>)}</ul></details>)}
                <details className="vis-text-generator"><summary>Cómo entregarlo</summary><p style={{whiteSpace:"pre-wrap"}}>{e.entrega}</p></details>
                {e.promocion.map((p,i)=><details className="vis-text-generator" key={i}><summary>Promoción {i+1} · {p.angulo}</summary><p style={{whiteSpace:"pre-wrap"}}>{p.texto}</p><button type="button" className="button" onClick={()=>copiarPlan(p.texto)}>Copiar publicación</button><p><strong>Visual:</strong> {p.visual}</p><p><strong>Invitación:</strong> {p.cta}</p><p><strong>Respuesta manual:</strong> {p.respuesta}</p><p><strong>Preparar antes:</strong> {p.antes}</p></details>)}
                <div className="vis-acciones"><button type="button" className="button" onClick={()=>copiarPlan([e.titulo,e.formato,e.alcance,...e.indice,...e.materiales,e.entrega].join("\n\n"))}>Copiar propuesta</button><button type="button" className="button danger" disabled={Boolean(ocupado)} onClick={async()=>{
                  if(!window.confirm("¿Borrar esta propuesta de especial?"))return;
                  setOcupado("borrar-especial");try{await api(`/visibilidad/especiales/${e.id}`,{method:"DELETE"});await recargar();avisar("Propuesta borrada.");}catch(error){avisar(error.message,true);}finally{setOcupado("");}
                }}>Borrar propuesta</button></div>
              </details>)}
            </section>
            <section className="panel est-panel" hidden={apartado !== "plan"}>
              <div className="est-panel-cab"><h3>Plan de próxima edición</h3></div>
              <div className="vis-lista">
                <article><b>1 · Preparar la continuación</b><p>Elige una promesa concreta. Prepara primero la newsletter gratuita: lectura divulgativa con ejemplos o edición práctica con pasos, según el tema. Verifica las funciones que vas a mostrar.</p></article>
                <article><b>2 · Mostrar la posibilidad en LinkedIn</b><p>Combina una idea general, una demostración visual del resultado y un recordatorio desde otro ángulo. El post explica qué se consigue; el correo desarrolla el tema. No hace falta un recurso nuevo cada semana. Alterna «comenta una palabra y te paso el recurso» con acceso directo.</p></article>
                <article><b>3 · Facilitar el alta y comprobar resultados</b><p>Usa una invitación relacionada con ese contenido. Anota visitas y suscripciones confirmadas. Los comentarios no equivalen a suscriptores.</p></article>
              </div>
              <label>Enfoque de esta semana (opcional)
                <textarea rows={3} value={enfoqueSemanal} onChange={e => setEnfoqueSemanal(e.target.value)} maxLength={1200} placeholder="Por ejemplo: ideas para organizar documentos y una demostración con alguna de mis apps. Puedes combinar varios proyectos." />
              </label>
              <div className="vis-acciones"><button type="button" className="button" onClick={generarSemana} disabled={Boolean(ocupado)}>{ocupado === "plan" ? "Preparando semana…" : datos.planSemanal ? "Generar otra semana" : "Preparar mi semana"}</button></div>
              <p className="est-pie">Genera y guarda un plan para revisar. No publica, graba GIF ni envía correos. Los días sugeridos no programan ningún envío.</p>
              {datos.planSemanal && <>
                <div className="vis-lista"><article><b>{datos.planSemanal.tema}</b><p>{datos.planSemanal.publico}</p><p><strong>Promesa de suscripción:</strong> {datos.planSemanal.promesa}</p><p>{datos.planSemanal.razon}</p><small>Guardado: {fecha(datos.planSemanal.fecha)}</small></article></div>
                <details className="vis-text-generator" open><summary>Antes de publicar · material pendiente</summary><ul>{datos.planSemanal.pendientes.map((p,i) => <li key={i}>{p}</li>)}</ul></details>
                {modo !== "editorial" && datos.planSemanal.publicaciones.map((p,i) => <details className="vis-text-generator" key={i}>
                  <summary>{p.dia} · LinkedIn · {p.tipo}</summary>
                  <p><strong>Objetivo:</strong> {p.objetivo}</p>
                  <article className="publication-draft-panel"><h4>Texto de la publicación</h4><p style={{whiteSpace:"pre-wrap"}}>{p.texto}</p><button type="button" className="button" onClick={() => copiarPlan(p.texto)}>Copiar publicación</button></article>
                  <article className="publication-draft-panel"><h4>Cómo mostrarlo · guion visual</h4><p style={{whiteSpace:"pre-wrap"}}>{p.visual}</p><button type="button" className="button" onClick={() => copiarPlan(p.visual)}>Copiar guion visual</button></article>
                  <p><strong>Invitación:</strong> {p.cta}</p>
                  {(p.palabra || p.respuesta || p.mensaje || p.fijado) && <article className="publication-draft-panel">
                    <h4>Captación por comentarios · entrega manual</h4>
                    {p.palabra && <p><strong>Palabra que pedir:</strong> {p.palabra}</p>}
                    {[["Respuesta pública",p.respuesta],["Mensaje privado",p.mensaje],["Comentario para fijar",p.fijado]].filter(([,t]) => t).map(([titulo,t]) => <div key={titulo}><h4>{titulo}</h4><p style={{whiteSpace:"pre-wrap"}}>{t}</p><button type="button" className="button" onClick={() => copiarPlan(t)}>Copiar {titulo.toLowerCase()}</button></div>)}
                    <p className="est-pie">Responder y entregar manualmente. Comentar no suscribe a nadie. Comprueba que el recurso prometido está listo antes de publicar.</p>
                  </article>}
                  <p><strong>Preparar primero:</strong> {p.preparar}</p>
                </details>)}
                <details className="vis-text-generator"><summary>{datos.planSemanal.newsletter.dia} · Newsletter gratuita · {datos.planSemanal.newsletter.tipo === "divulgativa" ? "lectura divulgativa" : datos.planSemanal.newsletter.tipo === "practica" ? "edición práctica" : "desarrollo del tema"}</summary>
                  <h4>{datos.planSemanal.newsletter.asunto}</h4><p>{datos.planSemanal.newsletter.preencabezado}</p><p style={{whiteSpace:"pre-wrap"}}>{datos.planSemanal.newsletter.contenido}</p><p><strong>Entrega:</strong> {datos.planSemanal.newsletter.recurso}</p>
                  <div className="vis-acciones"><button type="button" className="button" onClick={() => copiarPlan(datos.planSemanal.newsletter.asunto)}>Copiar asunto</button><button type="button" className="button" onClick={() => copiarPlan(datos.planSemanal.newsletter.contenido)}>Copiar newsletter</button></div>
                  <p className="est-pie">Pega el contenido en Publicación → Newsletter, revisa y manda una prueba antes del envío.</p>
                </details>
                <details className="vis-text-generator"><summary>Después · qué medir y cómo decidir</summary><ul>{datos.planSemanal.medicion.map((p,i) => <li key={i}>{p}</li>)}</ul><p>Registro manual de esta prueba: publicación, visitas al enlace, altas confirmadas, clics y respuestas. Si falta un dato, déjalo como no disponible.</p></details>
                <div className="vis-acciones"><button type="button" className="button danger" disabled={Boolean(ocupado)} onClick={async () => {
                  if (!window.confirm("¿Borrar el plan semanal guardado?")) return;
                  setOcupado("borrar-plan"); try { await api("/visibilidad/plan-semanal", {method:"DELETE"}); await recargar(); avisar("Plan borrado."); } catch(e) { avisar(e.message,true); } finally { setOcupado(""); }
                }}>Borrar plan semanal</button></div>
              </>}
            </section>
            <section className="panel est-panel vis-opportunities" hidden={apartado !== "oportunidades"}>
              <div className="est-panel-cab">
                <h3>Oportunidades editoriales</h3>
                <button type="button" className="button ghost" onClick={buscarIdeas} disabled={Boolean(ocupado)}>
                  {ocupado === "ideas" ? "Buscando…" : "Buscar oportunidades nuevas"}
                </button>
              </div>
              {ideas.fecha && (
                <p className="est-pie">
                  {fecha(ideas.fecha)} · {ideas.fuentes?.busquedas || 0} búsquedas reales
                  {ideas.fuentes?.google !== "ok" ? " · Google sin datos" : ""}
                  {ideas.fuentes?.bing !== "ok" ? " · Bing sin datos" : ""}
                </p>
              )}
              {!ideas.lista?.length && <p className="est-vacio">Todavía no hay ideas. Pulsa «Buscar ideas nuevas» (Flow también lo hace solo una vez por semana).</p>}
              <div className="vis-ideas" role="region" aria-label="Oportunidades editoriales" tabIndex={0}>
                {(ideas.lista || []).map((idea) => (
                  <article key={idea.id} className={idea.tipo === "libre" ? "libre" : ""}>
                    {idea.tipo === "libre" && <span className="vis-etiqueta">Tema libre</span>}
                    <b>{idea.titulo}</b>
                    <small>{idea.busqueda ? `Se busca: «${idea.busqueda}»` : ""}{nombreFicha(idea.producto) ? ` · lleva a ${nombreFicha(idea.producto)}` : ""}</small>
                    <p>{idea.porque}</p><Recomendaciones lista={idea.recomendaciones} redes={datos.redes||{}}/>
                    <button type="button" className="button ghost" onClick={() => escribir(idea)} disabled={Boolean(ocupado)}>
                      {ocupado === idea.id ? "Escribiendo…" : "Escribir este"}
                    </button>
                    <button type="button" className="button danger" disabled={Boolean(ocupado)} onClick={async () => {
                      if (!window.confirm("¿Borrar esta oportunidad editorial?")) return;
                      setOcupado("borrar-idea");
                      try { await api(`/visibilidad/ideas/${encodeURIComponent(idea.id)}`, { method: "DELETE" }); await recargar(); avisar("Oportunidad borrada."); }
                      catch (e) { avisar(e.message, true); } finally { setOcupado(""); }
                    }}>Borrar idea</button>
                  </article>
                ))}
              </div>
              <details className="vis-text-generator">
                <summary>Generador de texto · tema propio</summary>
                <div className="vis-tema">
                <input aria-label="Tema del artículo" placeholder="Escribe tu propio tema…" value={tema} onChange={(e) => setTema(e.target.value)} />
                <select value={producto} onChange={(e) => setProducto(e.target.value)}>
                  <option value="">Sin producto</option>
                  {fichas.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
                </select>
                <button type="button" className="button ghost" disabled={!tema.trim() || Boolean(ocupado)} onClick={() => escribir({ titulo: tema.trim(), producto })}>
                  {ocupado === "tema" ? "Escribiendo…" : "Escribir"}
                </button>
                </div>
              </details>
            </section>

            <section className="panel est-panel" hidden={apartado !== "articulos"}>
              <div className="est-panel-cab"><h3>Artículos</h3></div><label>Buscar artículo<input type="search" value={articleQuery} onChange={e=>setArticleQuery(e.target.value)} placeholder="Título o contenido…"/></label>
              {!datos.borradores.length && <p className="est-vacio">Aún no hay borradores.</p>}
              <div className="vis-borradores">
                {datos.borradores.filter(b=>(b.titulo+' '+b.cuerpo).toLocaleLowerCase().includes(articleQuery.toLocaleLowerCase())).map((b) => (
                  <Borrador key={b.id} b={b} fichas={fichas} redes={datos.redes || {}} api={api} recargar={recargar} avisar={avisar} onOpenPublication={onOpenPublication} />
                ))}
              </div>
            </section>

            <div className="vis-section-content" hidden={apartado !== "proyectos"}><Fichas fichas={fichas} api={api} recargar={recargar} avisar={avisar} /></div>
          </>
        )}
      </section>
    </main>
  );
}
