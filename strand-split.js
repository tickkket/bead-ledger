/* Whole-strand to individual bead transfer; no additional purchase cost. */
(function(){
"use strict";
let busy=false;
const whole=x=>Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):null;
const sourceFor=id=>state.materials.find(m=>m.id===id);
const isStrandMarked=m=>m?.purchaseType==="strand"||/素串|原料串/.test(String(m?.name||"")+" "+String(m?.notes||""));
const needsUnitConfirmation=m=>!!m&&m.unit!=="串";
const canSplit=m=>!!m&&["bead","metal","supply"].includes(m.kind)&&Number(m.qty)>=1&&!m.legacyStock&&
 (m.unit==="串"||(isStrandMarked(m)&&["个","件","条"].includes(m.unit)));
function validate(m,strands,beads,confirmedUnit=false){
 if(!canSplit(m))throw Error("请选择仍有可转换库存的整串物料");
 if(needsUnitConfirmation(m)&&confirmedUnit!==true)
  throw Error("该物料原来以「"+m.unit+"」记录；请先确认每1"+m.unit+"确实代表1整串，不要把散珠误拆为整串");
 const count=whole(strands),pieces=whole(beads);
 if(!count||count>Number(m.qty))throw Error("拆串数量必须是整数，且不得超过剩余 "+fmt(m.qty)+" 串");
 if(!pieces)throw Error("请输入实际拆出的可用珠子颗数，不能自动估算");
 if(pieces<count)throw Error("拆出的颗数不能少于拆串数量，请核对");
 if(!Number.isFinite(Number(m.unitCost))||Number(m.unitCost)<0)throw Error("每串成本无效，请先核对原库存");
 return {count,pieces,total:round(count*Number(m.unitCost),8),unitCost:round(count*Number(m.unitCost)/pieces,8)};
}
function preview(m,strands,beads,confirmedUnit=false){
 try{const q=validate(m,strands,beads,confirmedUnit);return "转出 "+q.count+" "+m.unit+"（原记录单位，"+money(q.total)+"）→ 转入 "+q.pieces+" 颗，单颗成本 "+money(q.unitCost)+"；原记录余 "+fmt(n(m.qty)-q.count)+" "+m.unit;}
 catch(e){return e.message}
}
async function convert(id,strands,beads,confirmedUnit=false){
 if(busy)throw Error("上一笔转换尚未完成，请勿重复提交");
 const parent=sourceFor(id),q=validate(parent,strands,beads,confirmedUnit),backup=structuredClone(state);
 busy=true;
 try{
  const before=n(parent.qty),date=new Date().toISOString(),conversionId=uid();
  parent.qty=round(before-q.count,6);
  const child={...parent,id:uid(),kind:"bead",unit:"颗",purchaseType:"loose",
    name:parent.name.replace(/(?:\(整串\)|（整串）)$/,"")+"（拆串散珠）",
    qty:q.pieces,initialQty:q.pieces,unitCost:q.unitCost,
    batchId:undefined,originBatchId:parent.batchId||"",
    sourceStrandId:parent.id,sourceStockUnit:parent.unit,conversionId,convertedStrands:q.count,convertedBeads:q.pieces,
    convertedCost:q.total,sourceUnitCost:n(parent.unitCost),
    weight:0,marketGram:0,actualValue:null,actualValueUnit:"",
    suggestedPrice:0,stallRange:"",onlineRange:"",looseMarketPrice:"",
    usageStatus:"未用",createdAt:date,
    notes:[parent.notes,"由「"+parent.name+"」拆 "+q.count+" "+parent.unit+"（每单位确认为一整串），实得 "+q.pieces+" 颗，原采购成本 "+money(q.total)+"；来源记录 "+parent.id].filter(Boolean).join("；")
  };
  state.materials.push(child);
  state.adjustments.push({id:uid(),materialId:parent.id,name:parent.name,before,after:parent.qty,
    reason:"拆串转散珠："+q.count+parent.unit+"→"+q.pieces+"颗，成本 "+money(q.total)+"，生成 "+child.id,date,conversionId});
  state.adjustments.push({id:uid(),materialId:child.id,name:child.name,before:0,after:q.pieces,
    reason:"由整串记录 "+parent.id+" 拆出，保留采购成本 "+money(q.total),date,conversionId});
  await persist();
  return child;
 }catch(e){state=backup;throw e}
 finally{busy=false}
}
async function undo(id){
 if(busy)throw Error("有一笔转换正在进行");
 const child=sourceFor(id),parent=sourceFor(child?.sourceStrandId);
 if(!child?.sourceStrandId||!parent||parent.unit!==(child.sourceStockUnit||"串"))throw Error("来源记录的库存单位不一致，不能自动撤销");
 if(n(child.qty)!==n(child.initialQty)||state.products.some(p=>p.components?.some(c=>c.id===id)))
  throw Error("散珠已被使用或库存发生变化，不能撤销此拆串操作");
 if(!confirm("撤销这笔拆串吗？散珠记录将删除，并把 "+child.convertedStrands+" "+parent.unit+"归还原库存。"))return false;
 const backup=structuredClone(state);busy=true;
 try{
  const before=n(parent.qty),date=new Date().toISOString();
  parent.qty=round(before+n(child.convertedStrands),6);
  state.materials=state.materials.filter(m=>m.id!==id);
  state.adjustments.push({id:uid(),materialId:parent.id,name:parent.name,before,after:parent.qty,
   reason:"撤销拆串 "+child.conversionId+"，恢复 "+child.convertedStrands+" "+parent.unit,date,conversionId:child.conversionId});
  await persist();return true;
 }catch(e){state=backup;throw e}
 finally{busy=false}
}
function miniHtml(m){
 if(!canSplit(m)){
  if(m&&Number(m.qty)>0&&isStrandMarked(m)&&m.unit!=="串")
   return '<div class="hand-picker-unselected">这条标记为素串，但目前以「'+esc(m.unit||'未填单位')+'」计库存。请先核实：若整条确实代表完整手串，应在物料记录中核对并更正单位；系统不会直接按颗拆串。</div>';
  return "";
 }
 return '<div class="strand-mini" data-strand-mini>'+
 '<button type="button" class="btn small light" data-strand-toggle>已经拆串？转成散珠（颗）</button>'+
 '<div data-strand-fields hidden><p class="hint">原库存 '+fmt(m.qty)+' '+esc(m.unit)+' · '+money(m.unitCost)+'/'+esc(m.unit)+'。必须填写实际拆出的可用颗数，不会重复增加采购成本。</p>'+
 (needsUnitConfirmation(m)?'<label class="check"><input type="checkbox" data-strand-unit-confirm> 我确认原记录的 1'+esc(m.unit)+' 实际就是 1整串（不是单颗珠子）</label>':'')+
 '<div class="strand-mini-grid"><label>本次拆开几串<input class="input" type="number" data-strand-strands min="1" max="'+attr(m.qty)+'" step="1" value="1"></label>'+
 '<label>实得多少颗可用珠子<input class="input" type="number" data-strand-beads min="1" step="1" placeholder="清点后填写"></label></div>'+
 '<div class="hint" data-strand-preview>未填写实际颗数</div>'+
 '<button type="button" class="btn small primary" data-strand-confirm>确认转换并选入成品</button></div></div>';
}
function openMaterial(id){
 const m=sourceFor(id);if(!canSplit(m)){toast("该物料没有可拆的整串库存");return}
 const body='<input type="hidden" name="sourceId" value="'+attr(id)+'">'+
 '<div class="info">'+esc(m.name)+' · '+fmt(m.qty)+' '+esc(m.unit)+' · '+money(m.unitCost)+'/'+esc(m.unit)+'。原记录、成本和来源都会保留。</div>'+
 (needsUnitConfirmation(m)?'<label class="check"><input type="checkbox" name="convertConfirmUnit"> 我确认原来的 1'+esc(m.unit)+' 就是 1整串（不是单颗珠子）</label>':'')+
 num("convertStrands","本次拆开几串",1,{min:1,step:1})+
 num("convertBeads","实际拆出多少颗可用珠子","",{min:1,step:1})+
 '<div class="info" id="strand-conversion-preview">请填写实际颗数，再确认入库。</div>'+
 '<div class="warning" style="margin-top:9px">仅做库存转换，不增加采购总成本；颗数不明时请先不要转换。</div>';
 openModal("拆串转散珠",body,"save-strand-conversion","确认拆串并入库");
}
async function saveMaterial(){
 const root=document.querySelector("#editor"),id=root?.querySelector('[name="sourceId"]')?.value;
 if(!id)throw Error("原始整串库存不存在");
 const child=await convert(id,root.querySelector('[name="convertStrands"]')?.value,root.querySelector('[name="convertBeads"]')?.value,!!root.querySelector('[name="convertConfirmUnit"]')?.checked);
 await window.LedgerDrafts?.completed?.();
 closeModal();render();toast("拆串成功：新增 "+fmt(child.qty)+" 颗散珠，单颗成本 "+money(child.unitCost));
}
async function undoMaterial(id){
 try{if(await undo(id)){render();toast("已撤销拆串，原串库存已恢复")}}catch(e){toast(e.message||String(e))}
}
function updateMini(row){
 const id=row?.querySelector('[name="component"]')?.value||"",target=row?.querySelector("[data-strand-box]");
 if(target)target.innerHTML=miniHtml(sourceFor(id));
}
function refreshMini(panel){
 const row=panel?.closest("[data-hand-picker]"),m=sourceFor(row?.querySelector('[name="component"]')?.value);
 const a=panel?.querySelector("[data-strand-strands]")?.value,b=panel?.querySelector("[data-strand-beads]")?.value;
 const label=panel?.querySelector("[data-strand-preview]");
 if(label)label.textContent=preview(m,a,b,!!panel.querySelector("[data-strand-unit-confirm]")?.checked);
}
async function convertInline(row,panel,button){
 const id=row.querySelector('[name="component"]')?.value,a=panel.querySelector("[data-strand-strands]")?.value,b=panel.querySelector("[data-strand-beads]")?.value;
 button.disabled=true;
 try{
  const child=await convert(id,a,b,!!panel.querySelector("[data-strand-unit-confirm]")?.checked);
  row.querySelector('[name="component"]').value=child.id;
  row.querySelector(".hand-picker-qty-label").textContent="每件用量（颗）";
  row.dataset.pickerUnit="颗";
  window.HandMaterialPicker?.refreshAll?.();
  updateMini(row);
  window.LedgerDrafts?.changed?.();
  if(typeof previewCost==="function")previewCost();
  toast("已拆串并切换到散珠库存："+fmt(child.qty)+"颗，单颗成本 "+money(child.unitCost));
 }catch(e){toast("拆串失败："+(e.message||String(e)))}
 finally{button.disabled=false}
}
document.addEventListener("click",event=>{
 const toggle=event.target.closest("[data-strand-toggle]"),ok=event.target.closest("[data-strand-confirm]");
 if(!toggle&&!ok)return;
 const panel=event.target.closest("[data-strand-mini]"),row=panel?.closest("[data-hand-picker]");
 if(!row)return;event.preventDefault();
 if(toggle){const fields=panel.querySelector("[data-strand-fields]");fields.hidden=!fields.hidden;if(!fields.hidden)refreshMini(panel);return}
 convertInline(row,panel,ok);
});
document.addEventListener("input",event=>{
 if(event.target.matches?.("[data-strand-strands],[data-strand-beads],[data-strand-unit-confirm]"))refreshMini(event.target.closest("[data-strand-mini]"));
 if(event.target.matches?.("#editor [name='convertStrands'],#editor [name='convertBeads'],#editor [name='convertConfirmUnit']")){
  const root=document.querySelector("#editor"),m=sourceFor(root?.querySelector('[name="sourceId"]')?.value);
  const box=document.querySelector("#strand-conversion-preview");
  if(box)box.textContent=preview(m,root.querySelector('[name="convertStrands"]')?.value,root.querySelector('[name="convertBeads"]')?.value,!!root.querySelector('[name="convertConfirmUnit"]')?.checked);
 }
});
window.StrandSplit={canSplit,miniHtml,openMaterial,saveMaterial,undoMaterial,convert,undo,preview,updateMini,isBusy:()=>busy,needsUnitConfirmation};
})();