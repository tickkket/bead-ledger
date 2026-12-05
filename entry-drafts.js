/* Local draft guard and resumable form history, independent of inventory data. */
(()=>{
"use strict";
const DB="bead-ledger-entry-drafts-v1",STORE="drafts",FALLBACK="bead-ledger-entry-drafts-fallback-v1";
let dbPromise=null,active=null,writeQueue=Promise.resolve(),debounce=null,known=0,overlay=null;
const now=()=>Date.now();
const unique=()=>("draft-"+now().toString(36)+"-"+Math.random().toString(36).slice(2,10));
const el=s=>document.querySelector(s);
const html=s=>typeof esc==="function"?esc(s):String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function openDb(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
  if(!window.indexedDB){reject(new Error("IndexedDB 不可用"));return;}
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"id"});};
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error||new Error("草稿数据库打开失败"));
 });
 return dbPromise;
}
async function transaction(mode,fn){
 const db=await openDb();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),os=tx.objectStore(STORE);
  let result,failed=false;
  try {const request=fn(os);if(request){request.onsuccess=()=>{result=request.result};request.onerror=()=>{failed=true;reject(request.error||new Error("草稿数据库操作失败"))}}}
  catch(e){reject(e);return}
  tx.oncomplete=()=>resolve(result);
  tx.onerror=()=>{if(!failed)reject(tx.error||new Error("草稿存储失败"))};
  tx.onabort=()=>{if(!failed)reject(tx.error||new Error("草稿存储中断"))};
 });
}
function fallbackRead(){try{const arr=JSON.parse(localStorage.getItem(FALLBACK)||"[]");return Array.isArray(arr)?arr:[]}catch{return []}}
function fallbackPut(rec){const list=fallbackRead().filter(x=>x.id!==rec.id);list.push(rec);localStorage.setItem(FALLBACK,JSON.stringify(list))}
function fallbackDelete(id){const list=fallbackRead().filter(x=>x.id!==id);localStorage.setItem(FALLBACK,JSON.stringify(list))}
async function allDrafts(){
 let primary=[];try{primary=await transaction("readonly",os=>os.getAll())||[]}
 catch(err){console.warn("读取草稿数据库失败，尝试本地备用存储",err)}
 const map=new Map(fallbackRead().map(x=>[x.id,x]));
 primary.forEach(x=>map.set(x.id,x));
 return [...map.values()].sort((a,b)=>b.savedAt-a.savedAt);
}
async function put(rec){
 try {await transaction("readwrite",os=>os.put(rec));try{fallbackDelete(rec.id)}catch{}}
 catch(err){try{fallbackPut(rec)}catch(e){throw new Error("草稿未能保存，请不要离开页面（存储空间可能不足）："+(e.message||err.message))}}
}
async function remove(id){
 try {await transaction("readwrite",os=>os.delete(id))}catch(err){console.warn("无法清除主草稿记录",err)}
 try{fallbackDelete(id)}catch{}
}
function syncHtml(form){
 const clone=form.cloneNode(true);
 const originals=[...form.querySelectorAll("input,select,textarea")];
 const copies=[...clone.querySelectorAll("input,select,textarea")];
 originals.forEach((src,i)=>{
  const dst=copies[i];if(!dst)return;
  if(src.tagName==="INPUT"){
   if(src.type==="file"){dst.removeAttribute("value");return}
   if(["checkbox","radio"].includes(src.type)){if(src.checked)dst.setAttribute("checked","");else dst.removeAttribute("checked");}
   else dst.setAttribute("value",src.value);
  }else if(src.tagName==="TEXTAREA"){dst.textContent=src.value}
  else if(src.tagName==="SELECT"){
   [...dst.options].forEach((opt,k)=>{if(src.options[k]?.selected)opt.setAttribute("selected","");else opt.removeAttribute("selected")});
  }
 });
 // Images are stored once in images, and searchable result thumbnails are rebuilt from inventory.
 clone.querySelectorAll("img").forEach(img=>{
  if((img.getAttribute("src")||"").startsWith("data:image/"))img.removeAttribute("src");
 });
 const results=clone.querySelectorAll("[data-picker-results]");
 results.forEach(box=>box.innerHTML="");
 return clone.innerHTML;
}
function capture(){
 const form=el("#editor");if(!form||!active)return null;
 const name=form.querySelector('[name="name"]')?.value||form.querySelector('[name="title"]')?.value||"";
 return {id:active.id,formType:active.onSave,title:active.title,onSave:active.onSave,
  saveLabel:active.saveLabel||"保存",displayName:String(name||"未命名记录").slice(0,100),
  editedId:form.querySelector('[name="id"]')?.value||"",
  savedAt:now(),formHtml:syncHtml(form),images:{...(ui.images||{})}};
}
function updateCount(){
 const nodes=document.querySelectorAll("[data-draft-count]");
 nodes.forEach(n=>{n.textContent=known?String(known):"";n.hidden=!known});
}
async function refreshCount(){
 try{known=(await allDrafts()).length+(typeof hasBlindDraft==="function"&&hasBlindDraft()?1:0)}catch{known=0}
 updateCount();
}
function begin(info){
 clearTimeout(debounce);
 active={id:unique(),title:info.title||"未命名表单",onSave:info.onSave||"save-product",saveLabel:info.saveLabel||"保存",changed:false,saved:false,revision:0};
 // Wait for the parent form to finish assigning existing photos and building dynamic sections.
}
function changed(){
 if(!active||active.restoring||!el("#editor"))return;
 active.changed=true;active.revision=(active.revision||0)+1;
 clearTimeout(debounce);
 debounce=setTimeout(()=>{saveNow().catch(e=>notifyError(e))},600);
}
function notifyError(err){
 console.error("草稿保存失败",err);
 if(typeof toast==="function")toast("草稿暂存失败："+(err?.message||err));
}
async function saveNow(force=false){
 clearTimeout(debounce);debounce=null;
 if(!active||!el("#editor"))return false;
 if(!active.changed&&!force)return active.saved;
 const rec=capture();if(!rec)return false;
 const revision=active.revision;
 // Preserve sequence: older slow image writes must not overwrite newer revisions.
 const job=writeQueue.catch(()=>{}).then(()=>put(rec));
 writeQueue=job;
 await job;
 if(active&&active.id===rec.id){active.saved=true;if(active.revision===revision)active.changed=false;else{clearTimeout(debounce);debounce=setTimeout(()=>saveNow().catch(notifyError),150)}}
 await refreshCount();
 return true;
}
async function completed(){
 clearTimeout(debounce);debounce=null;
 const id=active?.id;active=null;
 if(!id)return;
 // A form can be successfully saved before it ever became a draft.
 try{await writeQueue.catch(()=>{});await remove(id);await refreshCount()}catch(e){console.warn("已保存正式记录，但清理草稿失败",e)}
}
function discard(){
 clearTimeout(debounce);debounce=null;
 const id=active?.id;active=null;
 if(!id)return Promise.resolve();
 return writeQueue.catch(()=>{}).then(()=>remove(id)).then(refreshCount);
}
function resetSession(){clearTimeout(debounce);debounce=null;active=null}
function closeOverlay(){overlay?.remove();overlay=null}
function dialogAction(content,buttons){
 closeOverlay();
 const layer=document.createElement("div");
 layer.className="draft-overlay";
 layer.setAttribute("role","dialog");layer.setAttribute("aria-modal","true");
 const panel=document.createElement("div");
 panel.className="draft-dialog";
 panel.innerHTML='<h3>'+html(content.title)+'</h3><p>'+html(content.message)+'</p><div class="draft-actions"></div>';
 const bar=panel.querySelector(".draft-actions");
 buttons.forEach(item=>{
  const b=document.createElement("button");b.type="button";b.className="btn "+(item.primary?"primary":"");
  b.textContent=item.label;
  b.addEventListener("click",async()=>{
   b.disabled=true;
   try{const ok=await item.run();if(ok!==false)closeOverlay();else b.disabled=false}
   catch(e){notifyError(e);b.disabled=false}
  });
  bar.append(b);
 });
 layer.append(panel);document.body.append(layer);overlay=layer;
}
async function requestLeave(next){
 if(!active||!el("#editor")){next();return}
 if(!active.changed&&!active.saved){resetSession();next();return}
 dialogAction({title:"还没录完，要先存草稿吗？",message:"当前内容尚未正式保存。可以存为草稿后离开，下次从「草稿箱」继续填写；不保存则丢弃这次记录。"},[
  {label:"继续填写",run:()=>true},
  {label:"丢弃并离开",run:async()=>{await discard();next();return true}},
  {label:"保存草稿并离开",primary:true,run:async()=>{await saveNow();resetSession();next();return true}}
 ]);
}
function listMarkup(records){
 const blind=typeof hasBlindDraft==="function"&&hasBlindDraft();
 if(!records.length&&!blind)return '<p>还没有保存的草稿。录入中途离开时可以保存，或直接在这里恢复未完成记录。</p>';
 return (blind?'<div class="draft-entry"><div><strong>散珠盲盒 · 专用草稿</strong><small>已有自动暂存的散珠盲盒，可在原来的盲盒录入中继续</small></div><button class="btn small primary" data-draft-blind>继续</button></div>':"")+
 records.map(x=>'<div class="draft-entry"><div><strong>'+html(x.displayName||"未命名记录")+'</strong><small>'+html(x.title||"录入草稿")+' · '+new Date(x.savedAt).toLocaleString("zh-CN")+'</small></div><div class="draft-entry-actions"><button class="btn small primary" data-draft-resume="'+html(x.id)+'">继续编辑</button><button class="btn small danger" data-draft-delete="'+html(x.id)+'">删除</button></div></div>').join("");
}
async function openList(){
 try{await saveNow();}catch(e){notifyError(e);return}
 const records=await allDrafts();
 closeOverlay();
 const layer=document.createElement("div");layer.className="draft-overlay";layer.setAttribute("role","dialog");layer.setAttribute("aria-modal","true");
 layer.innerHTML='<div class="draft-dialog draft-history"><div class="draft-history-head"><h3>未完成记录 · 草稿箱</h3><button class="btn small" data-draft-close>关闭</button></div><p>草稿保存在当前浏览器中，不会直接计入正式库存、成品或销售。</p><div data-draft-entries>'+listMarkup(records)+'</div></div>';
 layer.addEventListener("click",async e=>{
  const button=e.target.closest("button");if(!button)return;
  if(button.hasAttribute("data-draft-close")){closeOverlay();return}
  if(button.hasAttribute("data-draft-delete")){
   if(!confirm("确定删除这份未完成的草稿吗？此操作不可恢复。"))return;
   const id=button.getAttribute("data-draft-delete");
   await remove(id);await refreshCount();
   layer.querySelector("[data-draft-entries]").innerHTML=listMarkup(await allDrafts());return;
  }
  if(button.hasAttribute("data-draft-resume")||button.hasAttribute("data-draft-blind")){
   const id=button.getAttribute("data-draft-resume"),data=records.find(x=>x.id===id);
   closeOverlay();
   const next=()=>{
    if(button.hasAttribute("data-draft-blind")){ui.tab="materials";blindForm(true);return}
    if(data)resume(data);
   };
   await requestLeave(next);
  }
 });
 document.body.append(layer);overlay=layer;
}
function resume(rec){
 if(!rec||typeof rec.formHtml!=="string"||!rec.onSave)return;
 // Saved HTML originated from this application's own form fields, not from a remote page.
 openModal(rec.title,rec.formHtml,rec.onSave,rec.saveLabel);
 if(active){active.id=rec.id;active.saved=true;active.changed=false;active.revision=0;active.restoring=true;}
 ui.images={...(rec.images||{})};
 if(typeof updatePreview==="function")Object.keys(ui.images).forEach(key=>updatePreview(key));
 window.HandMaterialPicker?.refreshAll?.();
 if(rec.onSave==="save-product"){
  if(typeof refreshCraftSize==="function")refreshCraftSize();
  el('#editor [name="craftType"]')?.addEventListener("change",refreshCraftSize);
  if(el('#editor [name="type"]')?.value==="hand"&&typeof previewCost==="function")previewCost();
 }
 if(rec.onSave==="save-material"){
  if(typeof setMaterialFormBalance==="function")setMaterialFormBalance();
 }
 if(typeof refreshMarketEstimates==="function")refreshMarketEstimates();
 if(active){active.restoring=false;active.changed=false;}
 el(".modal-body")?.scrollTo(0,0);
}
function afterRender(){updateCount()}
function init(){
 refreshCount();
 document.addEventListener("input",e=>{if(e.target.closest?.("#editor"))changed()});
 document.addEventListener("change",e=>{if(e.target.closest?.("#editor"))changed()});
 // Delegated app handlers finish first; capture any newly inserted rows or selected stock.
 document.addEventListener("click",e=>{
  if(e.target.closest?.("#editor")&&e.target.closest?.("[data-action],[data-picker-choice],[data-picker-mode],[data-picker-clear],[data-picker-more],[data-picker-toggle]"))
   setTimeout(changed,0);
 });
 document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden"&&active?.changed)saveNow().catch(notifyError);
 });
 window.addEventListener("pagehide",()=>{if(active?.changed)saveNow().catch(notifyError)});
 window.addEventListener("beforeunload",e=>{
  if(active?.changed||active?.saved){if(active.changed)saveNow().catch(()=>{});e.preventDefault();e.returnValue="";}
 });
}
window.LedgerDrafts={init,begin,changed,saveNow,completed,discard,requestLeave,openList,afterRender,refreshCount};
init();
})();