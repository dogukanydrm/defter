import {useEffect,useRef,useState} from 'react';
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc=workerUrl;
export default function PdfPreview({blob,name}:{blob:Blob;name:string}){
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[error,setError]=useState(''),[ready,setReady]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{let cancelled=false;let task:ReturnType<typeof getDocument>|undefined;setPdf(null);setPage(1);setError('');
 void blob.arrayBuffer().then(data=>{if(cancelled)return;task=getDocument({data:new Uint8Array(data),wasmUrl:'/pdf-assets/wasm/',standardFontDataUrl:'/pdf-assets/standard_fonts/',cMapUrl:'/pdf-assets/cmaps/',cMapPacked:true});return task.promise.then(doc=>{if(!cancelled)setPdf(doc);});}).catch(()=>{if(!cancelled)setError('PDF önizlemesi açılamadı. Dosyayı indirerek açabilirsin.');});
 return()=>{cancelled=true;void task?.destroy();};},[blob]);
 useEffect(()=>{if(!pdf)return;let cancelled=false;let render:ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']>|undefined;setReady(false);
 void pdf.getPage(page).then(async sheet=>{if(cancelled||!canvas.current)return;const viewport=sheet.getViewport({scale:1});const scale=Math.min(2,1400/viewport.width,1800/viewport.height);const view=sheet.getViewport({scale});const el=canvas.current;el.width=Math.ceil(view.width);el.height=Math.ceil(view.height);render=sheet.render({canvas:el,viewport:view});await render.promise;if(!cancelled)setReady(true);}).catch(()=>{if(!cancelled)setError('Bu sayfa gösterilemedi. Dosyayı indirerek açabilirsin.');});return()=>{cancelled=true;render?.cancel();};},[pdf,page]);
 return <div className="pdf-preview" aria-label={name+' önizlemesi'}>{error?<p role="status">{error}</p>:<><div className="pdf-navigation"><button disabled={!pdf||page<=1} aria-label="Önceki PDF sayfası" onClick={()=>{setReady(false);setPage(p=>p-1);}}>←</button><span>{pdf?`${page} / ${pdf.numPages} sayfa`:'PDF açılıyor…'}</span><button disabled={!pdf||page>=pdf.numPages} aria-label="Sonraki PDF sayfası" onClick={()=>{setReady(false);setPage(p=>p+1);}}>→</button></div>{!ready&&pdf&&<small role="status">Sayfa hazırlanıyor…</small>}<canvas ref={canvas} role="img" aria-label={`${name}, sayfa ${page}`} hidden={!ready} data-ready={ready}/></>}</div>;
}
