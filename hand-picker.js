/* Handmade finished-product material picker: stock photos, fuzzy suggestions, and filters.
 * UI-only enhancement. Product cost, inventory mutations and persistence stay in index.html.
 */
(function(){
"use strict";
const LIMIT=6;
const MULTI_LIMIT=14;
const pieceUnits=new Set(['颗','粒','个','枚','片','件']);
const multiSelections=new WeakMap();
const kindLabels={bead:"珠子",metal:"配件",supply:"耗材"};
const text=x=>String(x??"");
const norm=x=>text(x).toLowerCase().replace(/[\s·•、，,。;；:：()（）【】\-_/\\]+/g,"");
const safe=x=>esc(text(x));
const value=x=>attr(text(x));
function materials(){return state.materials.filter(m=>m&&m.kind!=="tool");}
function category(m){return m.beadGroup||m.accessoryGroup||m.subtype||m.accessoryType||kindLabels[m.kind]||m.kind||"";}
function fields(m){
 return [m.name,m.subtype,m.beadGroup,m.accessoryGroup,m.accessoryType,m.spec,m.shape,
  m.grade,m.hardness,m.flaw,m.purchaseType,m.source,m.batchId,m.purchaseDate,m.notes,
  m.weight,m.cardCount,m.cards,m.cardNo,m.cardNumber,m.cardQty,m.qty,m.unit,kindLabels[m.kind]].map(text);
}
function searchable(m){return fields(m).join(" ").toLowerCase();}
function rating(m,query){
 const q=norm(query);if(!q)return 1;
 const name=norm(m.name),subtype=norm(m.subtype),spec=norm(m.spec),shape=norm(m.shape);
 const hay=norm(fields(m).join(" "));
 if(q===name||q===subtype)return 150;
 if(name.includes(q)||subtype.includes(q))return 110;
 if(spec.includes(q)||shape.includes(q))return 80;
 if(hay.includes(q))return 100;
 const parts=text(query).toLowerCase().trim().split(/[\s、，,;+]+/).filter(Boolean);
 if(parts.length>1&&parts.every(t=>hay.includes(norm(t))))return 90;
 const numeric=q.match(/\d+(?:\.\d+)?(?:mm|毫米|卡|厘)?/g)||[];
 const rest=q.replace(/\d+(?:\.\d+)?(?:mm|毫米|卡|厘)?/g,"");
 if(numeric.length&&numeric.every(t=>hay.includes(norm(t)))&&(!rest||hay.includes(rest)))return 85;
 const words=[];
 for(let i=0;i<q.length-1;i++)words.push(q.slice(i,i+2));
 if(!words.length)return hay.includes(q)?60:0;
 const overlap=words.filter(w=>hay.includes(w)).length/words.length;
 return overlap>=.65?Math.round(overlap*60):0;
}
function candidates(query,kind,group){
 // Only usable stock belongs in a new material-selection search. Historical,
 // fully split strand sources remain accessible by ID in saved formulas.
 let list=materials().filter(m=>!m.legacyStock&&Number(m.qty)>0&&(!kind||m.kind===kind)&&(!group||category(m)===group||m.beadGroup===group||m.accessoryGroup===group||m.subtype===group));
 const q=text(query).trim();
 if(q)list=list.map(m=>({m,score:rating(m,q)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||Number(b.m.qty>0)-Number(a.m.qty>0)||text(a.m.name).localeCompare(text(b.m.name),"zh")).map(x=>x.m);
 else list.sort((a,b)=>Number(b.qty>0)-Number(a.qty>0)||text(a.name).localeCompare(text(b.name),"zh"));
 return list;
}
function imageHtml(m){
 const src=safeImage(m&&m.image);
 return src?'<img class="hand-picker-thumb" src="'+value(src)+'" alt="'+value(m.name||"物料图片")+'">':
 '<span class="hand-picker-thumb hand-picker-no-image" aria-label="暂无库存实拍图">无图</span>';
}
function details(m){
 if(!m)return "";
 const parts=[kindLabels[m.kind]||m.kind,category(m),m.shape,m.spec&&"规格/卡数："+m.spec,m.grade&&"品相："+m.grade].filter(Boolean);
 const stock="余 "+fmt(m.qty)+" "+(m.unit||"个");
 const unitCost=m.historicalCostUnknown?"成本未确认":money(m.unitCost)+"/"+(m.unit||"个");
 const source=m.source?"渠道："+m.source:"";
 const batch=m.batchId?"批次："+m.batchId:"";
 return '<span class="hand-picker-detail">'+safe(parts.join(" · "))+'</span>'+
 '<span class="hand-picker-detail">'+safe(stock+" · "+unitCost)+'</span>'+
 (batch||source?'<span class="hand-picker-detail">'+safe([batch,source].filter(Boolean).join(" · "))+'</span>':"");
}
function selectedHtml(id){
 const m=materials().find(x=>x.id===id);
 if(!m)return '<div class="hand-picker-unselected">尚未选择具体库存物料，请先查找并确认批次</div>';
 return '<div class="hand-picker-picked">'+imageHtml(m)+'<div class="hand-picker-copy"><strong>'+safe(m.name)+'</strong>'+details(m)+
 (Number(m.qty)<=0?'<span class="hand-picker-detail" style="color:#b24f33">这条是已用完的来源记录。新成品请改选有库存的散珠。</span>':'')+
 '</div><span class="hand-picker-check">'+(Number(m.qty)<=0?'历史来源':'已选')+'</span></div>';
}
function itemHtml(m,selected){
 return '<button type="button" class="hand-picker-result'+(m.id===selected?' is-selected':'')+'" data-picker-choice="'+value(m.id)+'" aria-pressed="'+(m.id===selected?'true':'false')+'">'+
 imageHtml(m)+'<span class="hand-picker-copy"><strong>'+safe(m.name)+'</strong>'+details(m)+'</span></button>';
}
function groupOptions(){
 const set=new Set();
 candidates("").forEach(m=>{const c=category(m);if(c)set.add(c);});
 return [...set].sort((a,b)=>a.localeCompare(b,"zh"));
}

function unitCompatible(a,b){return !a||!b||a===b||(pieceUnits.has(a)&&pieceUnits.has(b));}
function unitPerPiece(unit){return pieceUnits.has(unit);}
function availableFor(m){
 const root=document.querySelector("#editor");
 const count=Number(root?.querySelector('[name="producedQty"]')?.value)||1;
 const pid=root?.querySelector('[name="id"]')?.value||"";
 const old=state.products?.find(p=>p.id===pid);
 const previously=(old?.components||[]).filter(c=>c.id===m.id&&!c.manual).reduce((s,c)=>s+Number(c.qty||0),0)*Number(old?.producedQty||0);
 return Math.max(0,(Number(m.qty||0)+previously)/Math.max(1,count));
}
function candidateUnit(root){const id=root.querySelector('[name="component"]')?.value||"";
 return materials().find(m=>m.id===id)?.unit||root.dataset.pickerUnit||"";}
function multiTarget(root){return Number(root.querySelector('[name="used"]')?.value)||1;}
function chosenMulti(root){let selected=multiSelections.get(root);if(!selected){selected=new Map();multiSelections.set(root,selected)}return selected;}
function multiSummary(root){
 const chosen=chosenMulti(root);let sum=0,cost=0,invalid=false;
 for(const [id,qty] of chosen){
  const m=materials().find(x=>x.id===id);
  if(!m||!Number.isFinite(qty)||qty<=0||qty>availableFor(m)+1e-9){invalid=true;continue;}
  sum+=qty;cost+=qty*Number(m.unitCost||0);
 }
 const target=multiTarget(root),box=root.querySelector("[data-picker-multi-summary]");
 if(box)box.innerHTML='<b>已选 '+fmt(sum)+' / '+fmt(target)+' '+safe(candidateUnit(root)||"单位")+
 '</b> · 这些物料合计 '+money(cost)+(invalid?' · <span class="hand-picker-error">存在超量或无效选项</span>':"")+
 (sum+1e-9<target?' · 还差 '+fmt(target-sum):"")+
 (sum>target+1e-9?' · 已超出目标用量':"");
}
function multiList(root){
 const q=root.querySelector("[data-picker-multi-query]")?.value||"";
 const selected=chosenMulti(root),unit=candidateUnit(root);
 const limit=Number(root.dataset.multiLimit)||MULTI_LIMIT;
 const list=candidates(q).filter(m=>unitCompatible(unit,m.unit));
 const container=root.querySelector("[data-picker-multi-results]");
 if(!container)return;
 const shown=list.slice(0,limit);
 container.innerHTML='<div class="hand-picker-count">找到 '+list.length+' 条候选库存记录。逐条勾选并确认各自用量、图片与成本。</div>'+
 (shown.length?shown.map(m=>{
  const max=availableFor(m),checked=selected.has(m.id),qty=checked?selected.get(m.id):Math.min(1,max);
  const step=unitPerPiece(m.unit)?"1":"any";
  return '<div class="hand-picker-multi-item">'+
   '<label class="hand-picker-multi-left"><input type="checkbox" data-picker-multi-id="'+value(m.id)+'" '+(checked?'checked ':'')+(max<=0?'disabled ':'')+'>'+
   imageHtml(m)+'<span class="hand-picker-copy"><strong>'+safe(m.name)+'</strong>'+details(m)+'</span></label>'+
   '<div class="hand-picker-multi-qty"><span>每件用量</span><input type="number" class="input" data-picker-multi-qty="'+value(m.id)+'" min="'+(unitPerPiece(m.unit)?'1':'0.0001')+'" max="'+value(fmt(max))+'" step="'+step+'" value="'+value(fmt(qty))+'" '+(!checked?'disabled':'')+'></div></div>';
 }).join(""):'<div class="hand-picker-unselected">没有匹配的库存，请修改搜索词。不会把不存在的珠子算作已用。</div>')+
 (list.length>limit?'<button type="button" class="btn small hand-picker-more" data-picker-multi-more>显示更多候选（剩余 '+(list.length-limit)+' 条）</button>':"");
 multiSummary(root);
}
function openMulti(root){
 const panel=root.querySelector("[data-picker-multi-panel]");if(!panel)return;
 panel.hidden=!panel.hidden;
 const toggle=root.querySelector("[data-picker-multi-toggle]");
 if(toggle)toggle.textContent=panel.hidden?"同款多记录选料":"收起多选";
 if(panel.hidden)return;
 const search=root.querySelector("[data-picker-multi-query]"),id=root.querySelector('[name="component"]')?.value;
 const m=materials().find(x=>x.id===id);
 if(search&&!search.value.trim())search.value=m?.name||root.dataset.pickerTerm||root.querySelector("[data-picker-query]")?.value||"";
 if(!multiSelections.has(root)){
  const initial=new Map();
  if(m&&availableFor(m)>0)initial.set(id,Math.min(multiTarget(root),availableFor(m)));
  multiSelections.set(root,initial);
 }
 root.dataset.multiLimit=MULTI_LIMIT;
 multiList(root);
}
function quickMatch(root){
 const chosen=chosenMulti(root),source=materials().find(m=>m.id===root.querySelector('[name="component"]')?.value)||null;
 const q=root.querySelector("[data-picker-multi-query]")?.value.trim()||source?.name||"";
 const matching=candidates(q).filter(m=>{
  if(source)return m.kind===source.kind&&norm(m.name)===norm(source.name)&&norm(m.spec||"")===norm(source.spec||"")&&
    norm(m.subtype||"")===norm(source.subtype||"")&&norm(m.shape||"")===norm(source.shape||"")&&unitCompatible(source.unit,m.unit);
  return norm(m.name)===norm(q)&&unitCompatible(candidateUnit(root),m.unit);
 });
 const target=multiTarget(root);
 let chosenQty=[...chosen.values()].reduce((a,b)=>a+b,0);
 for(const m of matching){
  if(chosenQty>=target-1e-9)break;
  const have=chosen.get(m.id)||0,available=Math.max(0,availableFor(m)-have);
  let amount=Math.min(target-chosenQty,available);
  if(unitPerPiece(m.unit))amount=Math.floor(amount);
  if(amount<=0)continue;
  chosen.set(m.id,have+amount);chosenQty+=amount;
 }
 root.dataset.multiLimit=Math.max(MULTI_LIMIT,matching.length);
 multiList(root);
}
function applyMulti(root){
 const chosen=chosenMulti(root);
 const allocations=[];
 const requiredQty=multiTarget(root);
 let sum=0;
 const unit=candidateUnit(root);
 for(const [id,qty]of chosen){
  const m=materials().find(x=>x.id===id);if(!m)throw Error("有选中的库存记录已不存在，请重新核对");
  if(!unitCompatible(unit,m.unit))throw Error("选中的物料库存单位不同，请分开填写");
  if(!Number.isFinite(qty)||qty<=0)throw Error("请核对选中物料的数量");
  if(unitPerPiece(m.unit)&&!Number.isInteger(qty))throw Error("按颗/个计数的珠子用量必须是整数");
  if(qty>availableFor(m)+1e-9)throw Error("「"+m.name+"」每件最多可使用 "+fmt(availableFor(m))+(m.unit||"单位")+"，请改选其他库存");
  allocations.push({id,qty,term:"",requestUnit:m.unit});sum+=qty;
 }
 if(!allocations.length)throw Error("请先勾选实际使用的珠子");
 if(Math.abs(sum-requiredQty)>1e-8)throw Error("本件需要 "+fmt(requiredQty)+"，已选择 "+fmt(sum)+"；请补齐或修改每件总用量");
 const container=document.querySelector("#bom-rows");
 if(!container)throw Error("配方区域不存在");
 const existing=collectRows();
 const at=[...container.querySelectorAll("[data-bom-row]")].indexOf(root);
 if(at<0)throw Error("选料行已改变，请重新打开多选");
 existing.splice(at,1,...allocations);
 ui.bomRows=existing;
 container.innerHTML=existing.map((entry,i)=>bomRow(entry,i)).join("");
 if(typeof previewCost==="function")previewCost();
 window.LedgerDrafts?.changed?.();
 if(typeof toast==="function")toast("已添加 "+allocations.length+" 条库存物料，成本按各条实际进价累计");
}

function row(x={},index=0,locked=false){
 const id=text(x.id),term=text(x.term),hintUnit=text(x.requestUnit);
 const manual=x.manual===true;
 const item=materials().find(m=>m.id===id);
 const unit=manual?text(x.unit||hintUnit||"颗"):text(item?.unit||hintUnit||"库存单位");
 const disabled=locked?" disabled":"";
 const start='<div class="line-entry hand-bom-row" data-bom-row="'+index+'" data-hand-picker data-picker-term="'+value(term)+'" data-picker-unit="'+value(hintUnit)+'" data-picker-limit="'+LIMIT+'">'+
 (term?'<div class="hint">口述：'+safe(term)+' '+safe(x.qty??"待填")+safe(hintUnit)+' · 请核对具体批次</div>':"")+
 '<div class="hand-picker-header"><b>使用物料 '+(index+1)+'</b><button class="btn small danger" type="button" data-action="remove-bom-row" data-index="'+index+'"'+disabled+'>移除</button></div>'+
 '<input type="hidden" name="component" value="'+value(id)+'">'+
 '<input type="hidden" name="materialMode" value="'+(manual?"manual":"stock")+'">';
 const tabs=locked?"":'<div class="hand-picker-mode-tabs"><button type="button" class="btn small'+(!manual?' primary':'')+'" data-picker-mode="stock" aria-pressed="'+(!manual)+'">从库存选择</button>'+
 '<button type="button" class="btn small'+(manual?' primary':'')+'" data-picker-mode="manual" aria-pressed="'+manual+'">物料未录入 · 手动填价</button></div>';
 const kinds='<option value="">所有物料类别</option>'+Object.keys(kindLabels).map(k=>'<option value="'+k+'">'+kindLabels[k]+'</option>').join("");
 const groups='<option value="">所有品类</option>'+groupOptions().map(g=>'<option value="'+value(g)+'">'+safe(g)+'</option>').join("");
 const panel='<div class="hand-picker-panel" data-picker-panel'+(id?' hidden':'')+'>'+
 '<div class="hand-picker-searchline"><input type="search" class="input" data-picker-query aria-label="按名称、品类、卡数等查找库存物料" placeholder="搜名称、品类、卡数、尺寸、形状、批次…" value="'+value(term)+'" autocomplete="off">'+
 '<button type="button" class="btn small" data-picker-clear>清空</button></div>'+
 '<div class="hand-picker-filters"><select class="select" data-picker-kind aria-label="筛选物料类别">'+kinds+'</select><select class="select" data-picker-group aria-label="筛选具体品类">'+groups+'</select></div>'+
 '<div data-picker-results>'+renderList(term,"","",LIMIT,id)+'</div></div>';
 const stock='<div data-picker-stock'+(manual?' hidden':'')+'><div data-picker-selected>'+selectedHtml(id)+'</div>'+ '<div data-strand-box>'+(locked?'':(window.StrandSplit?.miniHtml?.(item)||''))+'</div>'+
 (locked?'':panel+'<button type="button" class="btn small hand-picker-toggle" data-picker-toggle>'+(id?'更换库存物料':'收起候选')+'</button>'+
 '<div class="hand-picker-multi-actions"><button type="button" class="btn small light" data-picker-multi-toggle>同款多记录选料</button><span class="hand-picker-detail">同种珠子分散在多条库存时使用</span></div>'+
 '<div data-picker-multi-panel class="hand-picker-multi-panel" hidden><div class="hand-picker-unselected">例如手串用3颗、每条库存只有1颗：在下面分别选中3条记录，系统逐条计算成本并扣库存。</div>'+
 '<label class="hand-picker-multi-target">这款珠子每件一共需要 <input class="input" type="number" data-picker-multi-target min="0.0001" step="any" value="'+value(x.qty??1)+'"> '+safe(unit)+'（按每件成品计算）</label>'+
 '<div class="hand-picker-searchline"><input class="input" type="search" data-picker-multi-query placeholder="搜索同款珠子、规格或品类"></div>'+
 '<div data-picker-multi-results></div><div data-picker-multi-summary class="hand-picker-multi-summary"></div>'+
 '<div class="hand-picker-multi-footer"><button class="btn small" type="button" data-picker-multi-auto>按同名规格快速勾选（需核对）</button><button class="btn small primary" type="button" data-picker-multi-apply>确认这些珠子及用量</button></div></div>')+'</div>';
 const manualBox='<div class="hand-picker-manual" data-picker-manual'+(!manual?' hidden':'')+'>'+
 '<div class="hand-picker-unselected">仅用于这件手作的成本计算，不新增物料库存，也不扣库存。</div>'+
 '<div class="hand-picker-manual-fields"><label>物料名称 <input class="input" name="manualName" type="text" maxlength="100" placeholder="例如：金曜石貔貅" value="'+value(x.name||term)+'"'+disabled+'></label>'+
 '<label>计量单位 <input class="input" name="manualUnit" type="text" maxlength="12" placeholder="颗 / 个 / 米" value="'+value(x.unit||hintUnit||"颗")+'"'+disabled+'></label>'+
 '<label>每单位成本（元） <input class="input" name="manualUnitCost" type="number" min="0" step="any" placeholder="例如：0.50" value="'+value(x.unitCost??"")+'"'+disabled+'></label></div></div>';
 const qty='<div class="hand-picker-quantity"><label class="hand-picker-qty-label">每件用量（'+safe(unit)+'）</label>'+
 '<input class="input" name="used" type="number" min="0" step="any" value="'+value(x.qty??1)+'"'+disabled+'></div>';
 return start+tabs+stock+manualBox+qty+'</div>';
}
function renderList(query,kind,group,limit,selected){
 const list=candidates(query,kind,group);
 const subset=list.slice(0,limit);
 if(!list.length)return '<div class="hand-picker-unselected">没有找到相符的库存物料。可以缩短关键词、换品类，或清空搜索查看全部。</div>';
 return '<div class="hand-picker-count">找到 '+list.length+' 条库存记录（点击图片或名称选择具体批次）</div>'+
 subset.map(m=>itemHtml(m,selected)).join("")+
 (list.length>limit?'<button type="button" class="btn small hand-picker-more" data-picker-more>继续显示（还有 '+(list.length-limit)+' 条）</button>':"");
}
function redraw(root){
 const query=root.querySelector("[data-picker-query]")?.value||"";
 const kind=root.querySelector("[data-picker-kind]")?.value||"";
 const group=root.querySelector("[data-picker-group]")?.value||"";
 const selected=root.querySelector('[name="component"]')?.value||"";
 const limit=Number(root.dataset.pickerLimit)||LIMIT;
 const target=root.querySelector("[data-picker-results]");
 if(target)target.innerHTML=renderList(query,kind,group,limit,selected);
}
function collectRows(){
 return Array.from(document.querySelectorAll("#bom-rows [data-bom-row]")).map(row=>{
  const original=row.dataset.pickerTerm||"";
  return {id:row.querySelector('[name="component"]')?.value||"",
   qty:row.querySelector('[name="used"]')?.value??1,
   manual:row.querySelector('[name="materialMode"]')?.value==="manual",
   name:row.querySelector('[name="manualName"]')?.value||"",
   unit:row.querySelector('[name="manualUnit"]')?.value||"",
   unitCost:row.querySelector('[name="manualUnitCost"]')?.value??"",
   term:original||row.querySelector("[data-picker-query]")?.value||"",
   requestUnit:row.dataset.pickerUnit||""};
 });
}
document.addEventListener("click",event=>{
 const el=event.target.closest("[data-picker-choice],[data-picker-more],[data-picker-clear],[data-picker-toggle],[data-picker-mode],[data-picker-multi-toggle],[data-picker-multi-auto],[data-picker-multi-apply],[data-picker-multi-more]");
 if(!el)return;
 const root=el.closest("[data-hand-picker]");if(!root)return;
 event.preventDefault();
 if(el.hasAttribute("data-picker-multi-toggle")){openMulti(root);return;}
 if(el.hasAttribute("data-picker-multi-auto")){quickMatch(root);return;}
 if(el.hasAttribute("data-picker-multi-more")){root.dataset.multiLimit=Number(root.dataset.multiLimit||MULTI_LIMIT)+20;multiList(root);return;}
 if(el.hasAttribute("data-picker-multi-apply")){try{applyMulti(root)}catch(e){if(typeof toast==="function")toast(e.message||String(e))}return;}
 if(el.hasAttribute("data-picker-mode")){
  const mode=el.dataset.pickerMode;
  root.querySelector('[name="materialMode"]').value=mode;
  root.querySelector("[data-picker-stock]").hidden=mode==="manual";
  root.querySelector("[data-picker-manual]").hidden=mode!=="manual";
  root.querySelectorAll("[data-picker-mode]").forEach(b=>{
   const active=b.dataset.pickerMode===mode;b.classList.toggle("primary",active);
   b.setAttribute("aria-pressed",String(active));
  });
  const unit=mode==="manual"?root.querySelector('[name="manualUnit"]')?.value:
    materials().find(m=>m.id===root.querySelector('[name="component"]')?.value)?.unit;
  root.querySelector(".hand-picker-qty-label").textContent="每件用量（"+(unit||"库存单位")+"）";
  if(typeof previewCost==="function")previewCost();
  return;
 }
 if(el.hasAttribute("data-picker-choice")){
  const id=el.dataset.pickerChoice;
  const m=materials().find(x=>x.id===id);if(!m)return;
  root.querySelector('[name="component"]').value=id;
  root.dataset.pickerUnit=m.unit||'';
  root.querySelector("[data-picker-selected]").innerHTML=selectedHtml(id);
  window.StrandSplit?.updateMini?.(root);
  root.querySelector(".hand-picker-qty-label").textContent="每件用量（"+(m.unit||"库存单位")+"）";
  root.querySelector("[data-picker-panel]").hidden=true;
  const toggle=root.querySelector("[data-picker-toggle]");if(toggle)toggle.textContent="更换库存物料";
  redraw(root);if(typeof previewCost==="function")previewCost();
  return;
 }
 if(el.hasAttribute("data-picker-more")){root.dataset.pickerLimit=(Number(root.dataset.pickerLimit)||LIMIT)+20;redraw(root);return;}
 if(el.hasAttribute("data-picker-clear")){const input=root.querySelector("[data-picker-query]");input.value="";root.dataset.pickerLimit=LIMIT;redraw(root);input.focus();return;}
 const panel=root.querySelector("[data-picker-panel]");panel.hidden=!panel.hidden;
 el.textContent=panel.hidden?"更换库存物料":"收起候选";
});
document.addEventListener("input",event=>{
 const input=event.target;
 if(input.matches?.('#editor [name="manualUnit"]')){
  const root=input.closest("[data-hand-picker]");
  if(root&&root.querySelector('[name="materialMode"]')?.value==="manual")
   root.querySelector(".hand-picker-qty-label").textContent="每件用量（"+(input.value||"库存单位")+"）";
 }
 if(input.matches?.("#editor [data-picker-multi-target]")){
  const root=input.closest("[data-hand-picker]");if(!root)return;
  const used=root.querySelector('[name="used"]');if(used)used.value=input.value;
  multiSummary(root);
  return;
 }
 if(input.matches?.("#editor [data-picker-multi-query]")){
  const root=input.closest("[data-hand-picker]");if(!root)return;
  root.dataset.multiLimit=MULTI_LIMIT;multiList(root);return;
 }
 if(input.matches?.("#editor [data-picker-multi-qty]")){
  const root=input.closest("[data-hand-picker]");if(!root)return;
  const id=input.dataset.pickerMultiQty;
  if(chosenMulti(root).has(id))chosenMulti(root).set(id,Number(input.value));
  multiSummary(root);return;
 }
 if(input.matches?.('#editor [name="used"]')){
  const root=input.closest("[data-hand-picker]");
  const target=root?.querySelector("[data-picker-multi-target]");
  if(target){target.value=input.value;multiSummary(root)}
 }
 if(!input.matches?.("#editor [data-picker-query]"))return;
 const root=input.closest("[data-hand-picker]");if(!root)return;
 root.dataset.pickerLimit=LIMIT;redraw(root);
});
document.addEventListener("change",event=>{
 const input=event.target;
 if(input.matches?.("#editor [data-picker-multi-id]")){
  const root=input.closest("[data-hand-picker]");if(!root)return;
  const id=input.dataset.pickerMultiId,chosen=chosenMulti(root);
  if(input.checked){
   const m=materials().find(x=>x.id===id),max=m?availableFor(m):0;
   const qty=Math.min(1,max);if(qty<=0){input.checked=false;return;}
   chosen.set(id,qty);
  }else chosen.delete(id);
  multiList(root);return;
 }
 if(!input.matches?.("#editor [data-picker-kind],#editor [data-picker-group]"))return;
 const root=input.closest("[data-hand-picker]");if(!root)return;
 root.dataset.pickerLimit=LIMIT;redraw(root);
});
function refreshAll(){
 document.querySelectorAll("#bom-rows [data-hand-picker]").forEach(root=>{
  const id=root.querySelector('[name="component"]')?.value||"";
  const selected=root.querySelector("[data-picker-selected]");
  if(selected)selected.innerHTML=selectedHtml(id);
  window.StrandSplit?.updateMini?.(root);
  redraw(root);
 });
}
window.HandMaterialPicker={row,collectRows,candidates,rating,refreshAll,unitCompatible,availableFor};
})();