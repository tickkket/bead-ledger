/* Handmade finished-product material picker: stock photos, fuzzy suggestions, and filters.
 * UI-only enhancement. Product cost, inventory mutations and persistence stay in index.html.
 */
(function(){
"use strict";
const LIMIT=6;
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
 let list=materials().filter(m=>(!kind||m.kind===kind)&&(!group||category(m)===group||m.beadGroup===group||m.accessoryGroup===group||m.subtype===group));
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
 return '<div class="hand-picker-picked">'+imageHtml(m)+'<div class="hand-picker-copy"><strong>'+safe(m.name)+'</strong>'+details(m)+'</div><span class="hand-picker-check">已选</span></div>';
}
function itemHtml(m,selected){
 return '<button type="button" class="hand-picker-result'+(m.id===selected?' is-selected':'')+'" data-picker-choice="'+value(m.id)+'" aria-pressed="'+(m.id===selected?'true':'false')+'">'+
 imageHtml(m)+'<span class="hand-picker-copy"><strong>'+safe(m.name)+'</strong>'+details(m)+'</span></button>';
}
function groupOptions(){
 const set=new Set();
 materials().forEach(m=>{const c=category(m);if(c)set.add(c);});
 return [...set].sort((a,b)=>a.localeCompare(b,"zh"));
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
 const stock='<div data-picker-stock'+(manual?' hidden':'')+'><div data-picker-selected>'+selectedHtml(id)+'</div>'+
 (locked?'':panel+'<button type="button" class="btn small hand-picker-toggle" data-picker-toggle>'+(id?'更换库存物料':'收起候选')+'</button>')+'</div>';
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
 const el=event.target.closest("[data-picker-choice],[data-picker-more],[data-picker-clear],[data-picker-toggle],[data-picker-mode]");
 if(!el)return;
 const root=el.closest("[data-hand-picker]");if(!root)return;
 event.preventDefault();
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
  root.querySelector("[data-picker-selected]").innerHTML=selectedHtml(id);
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
 if(!input.matches?.("#editor [data-picker-query]"))return;
 const root=input.closest("[data-hand-picker]");if(!root)return;
 root.dataset.pickerLimit=LIMIT;redraw(root);
});
document.addEventListener("change",event=>{
 const input=event.target;
 if(!input.matches?.("#editor [data-picker-kind],#editor [data-picker-group]"))return;
 const root=input.closest("[data-hand-picker]");if(!root)return;
 root.dataset.pickerLimit=LIMIT;redraw(root);
});
function refreshAll(){
 document.querySelectorAll("#bom-rows [data-hand-picker]").forEach(root=>{
  const id=root.querySelector('[name="component"]')?.value||"";
  const selected=root.querySelector("[data-picker-selected]");
  if(selected)selected.innerHTML=selectedHtml(id);
  redraw(root);
 });
}
window.HandMaterialPicker={row,collectRows,candidates,rating,refreshAll};
})();