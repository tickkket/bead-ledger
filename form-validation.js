/* v75: inline validation focus for ordinary and smart intake. No data mutations. */
(function(){
"use strict";
const controls='input:not([type="hidden"]):not([type="file"]),select,textarea';
const names={
 usageStatus:"使用状态",name:"名称",title:"批次名称",kind:"物料类别",craftType:"作品类型",craftSize:"手围 / 链长 / 戒号",
 price:"售价",buyPrice:"进价",producedQty:"制作件数",qty:"数量",quantity:"数量",unit:"库存单位",
 beadGroup:"珠子大类",subtype:"珠子品类",hardness:"硬度",purchaseType:"物料类型",spec:"规格",
 sourceChannel:"购买渠道",sourceDetail:"渠道备注",totalPrice:"采购总价",unitPrice:"单位成本",
 laborMode:"手工费",overheadKind:"经营费用类型",overheadAmount:"出摊费 / 店铺运营费",extraPurchaseCost:"外购实际成本价",
 manualName:"手填物料名称",manualUnit:"计量单位",manualUnitCost:"手填物料单价",component:"库存物料",
 used:"使用数量",total:"整盒成本",totalQty:"整盒颗数",newQty:"盘点数量",reason:"盘点原因",
 blindTable:"盲盒明细",bulk:"批量录入内容",productId:"成品"
};
const escape=(s)=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const byName=(root,name)=>root?.querySelector?.('[name="'+name+'"]');
const missing=(field)=>!field||String(field.value??"").trim()==="";
function first(scope,selectors){
 if(!scope)return null;
 for(const q of selectors){try{const e=scope.querySelector(q);if(e)return e}catch{}}
 return null;
}
function sectionFor(el){return el?.closest?.(".field,.di-field,.di-full,.line-entry,[data-purchase-row],[data-out-row],[data-blind-row],[data-bom-row]")||el?.parentElement||el}
function clear(scope=document){
 scope.querySelectorAll?.(".form-focus-invalid").forEach(node=>node.classList.remove("form-focus-invalid"));
 scope.querySelectorAll?.(".form-focus-invalid-label").forEach(node=>node.classList.remove("form-focus-invalid-label"));
 scope.querySelectorAll?.(".form-focus-tip").forEach(node=>node.remove());
}
function focus(target,message,scope){
 if(!target)return false;
 const host=sectionFor(target);
 clear(scope||document);
 host.classList.add("form-focus-invalid");
 const label=host.querySelector("label")||null;
 if(label)label.classList.add("form-focus-invalid-label");
 const tip=document.createElement("div");tip.className="form-focus-tip";tip.setAttribute("role","alert");
 tip.textContent="⚠ "+(message||"此处信息还未完善");
 host.append(tip);
 try{host.scrollIntoView({behavior:"smooth",block:"center",inline:"nearest"})}catch{try{target.scrollIntoView()}catch{}}
 if(target.matches?.('input:not([type="hidden"]),select,textarea,[contenteditable]')){
  try{target.focus({preventScroll:true})}catch{try{target.focus()}catch{}}
 }
 try{if(typeof navigator!=="undefined"&&typeof navigator.vibrate==="function")navigator.vibrate([75,55,95])}catch{}
 return true;
}
function problem(root,name,message){
 const el=byName(root,name);
 if(!el)return false;
 focus(el,message||"请完善："+(names[name]||name),root);return true;
}
function preflight(action,root,ui){
 if(!root)return true;
 const val=name=>String(byName(root,name)?.value??"").trim();
 const fail=(name,message)=>{
  const el=byName(root,name);if(!el)return false;
  focus(el,message||"请完善："+(names[name]||name),root);return true;
 };
 if(["save-material","save-product","save-blind","save-sale","save-market","save-adjust","save-batch"].includes(action)){
  if(action==="save-batch"&&missing(byName(root,"bulk")))return !fail("bulk","请先粘贴批量录入内容");
  if(action==="save-product"||action==="save-material"||action==="save-blind"||action==="save-market"||action==="save-adjust"){
   if(action==="save-product"){
    if(missing(byName(root,"usageStatus")))return !fail("usageStatus","请选择使用状态");
    if(missing(byName(root,"name")))return !fail("name","请填写成品名称");
    if(missing(byName(root,"price"))||Number(val("price"))<0)return !fail("price","请填写有效售价");
    const editingLinked=!!(val("id")&&typeof state!=="undefined"&&state.products?.some(p=>p.id===val("id")&&p.linkedMaterialId));
    if(!Number.isInteger(Number(val("producedQty")))||Number(val("producedQty"))<(editingLinked?0:1))return !fail("producedQty","请填写正确的入库件数");
    if(val("type")==="hand"){
     const isNew=!val("id"),craftType=val("craftType");
     if(isNew&&missing(byName(root,"craftType")))return !fail("craftType","请选择手作成品类型");
     if((craftType==="bracelet"||craftType==="necklace")&&!(Number(val("craftSize"))>0))return !fail("craftSize","请填写正确的手围或链长");
     if(craftType==="ring"&&missing(byName(root,"craftSize")))return !fail("craftSize","请填写戒号或戒围");
     if(isNew&&!ui?.images?.main){
      const img=first(root,['[data-preview="main"]','[data-image="main"]']);
      if(img){focus(img,"请先添加手作成品照片",root);return false}
     }
     if(["stall","store"].includes(val("overheadKind"))&&(val("overheadAmount")===""||!Number.isFinite(Number(val("overheadAmount")))||Number(val("overheadAmount"))<0))return !fail("overheadAmount","请填写每件出摊费或店铺运营费");
     if(val("extraPurchaseCost")!==""&&(!Number.isFinite(Number(val("extraPurchaseCost")))||Number(val("extraPurchaseCost"))<0))return !fail("extraPurchaseCost","外购实际成本价不能是负数");
     for(const row of root.querySelectorAll("[data-bom-row]")){
      const qty=Number(byName(row,"used")?.value),mode=valRow(row,"materialMode");
      if(!(qty>0)){focus(first(row,['[name="used"]']),"请填写每件物料使用数量",root);return false}
      if(mode==="manual"){
       for(const [k,msg] of [["manualName","请填写手填物料名称"],["manualUnit","请填写计量单位"],["manualUnitCost","请填写手填物料单价"]]){
        if(missing(byName(row,k))){focus(byName(row,k),msg,root);return false}
       }
      }else if(missing(byName(row,"component"))){
       focus(first(row,["[data-picker-query]","[data-picker-toggle]","[data-picker-stock]"]),"请搜索并选择具体库存物料",root);return false;
      }
     }
    }else if(missing(byName(root,"buyPrice")))return !fail("buyPrice","请填写外购成品进价");
   }else if(action==="save-material"){
    if(missing(byName(root,"usageStatus")))return !fail("usageStatus","请选择使用状态");
    if(missing(byName(root,"name")))return !fail("name","请填写物料名称");
    if(val("kind")==="bead"){
     if(missing(byName(root,"purchaseType")))return !fail("purchaseType","请选择物料类型");
     if(missing(byName(root,"beadGroup")))return !fail("beadGroup","请选择珠子大类");
     if(missing(byName(root,"subtype")))return !fail("subtype","请选择珠子品类");
     if(["水晶晶石类","玛瑙玉石类"].includes(val("beadGroup"))&&missing(byName(root,"hardness")))return !fail("hardness","请选择高硬度或低硬度");
    }
    if(missing(byName(root,"qty")))return !fail("qty","请填写库存数量");
    const priceKey=val("costMode")==="unit"?"unitPrice":"totalPrice";
    if(byName(root,priceKey)&&missing(byName(root,priceKey)))return !fail(priceKey,"请填写实际进价");
   }else if(action==="save-blind"){
    for(const name of ["title","total","totalQty"]){if(missing(byName(root,name)))return !fail(name,"请填写"+(names[name]||name))}
   }else if(action==="save-market"){if(missing(byName(root,"category")))return !fail("category","请选择行情品类")}
   else if(action==="save-adjust"){if(missing(byName(root,"reason")))return !fail("reason","请填写盘点原因")}
  }else if(action==="save-sale"){
   if(missing(byName(root,"productId")))return !fail("productId","请选择成品");
   if(missing(byName(root,"qty")))return !fail("qty","请填写售出数量");
  }
 }
 const native=[...root.querySelectorAll('[required]')].find(e=>e.matches?.(controls)&&!e.disabled&&!e.hidden&&(!e.checkValidity?.()));
 if(native){focus(native,native.validationMessage||"请完善此必填项",root);return false}
 return true;
}
function valRow(row,name){return String(byName(row,name)?.value??"").trim()}
function fromMessage(error,root){
 const msg=String(error?.message||error||"请完善信息");
 const scope=root||document.querySelector("#editor")||document.querySelector("#local-sheet")||document;
 if(error?.inventoryIssue){
  const materialId=error.materialId;
  const matched=[...scope.querySelectorAll('#bom-rows [data-bom-row]')].filter((row,index)=>
   error.specMismatch?error.rowPositions?.includes(index+1):
   row.querySelector('[name="materialMode"]')?.value!=="manual"&&row.querySelector('[name="component"]')?.value===materialId);
  if(matched.length){
   clear(scope);
   matched.forEach((row,index)=>{
    row.classList.add("form-focus-invalid");
    const tip=document.createElement("div");
    tip.className="form-focus-tip";tip.setAttribute("role","alert");
    tip.textContent=(index===0?"⚠ "+msg:"⚠ 同一库存物料也在本行使用，请检查累计用量");
    row.appendChild(tip);
   });
   const firstRow=matched[0],target=firstRow.querySelector('[data-picker-selected]')||firstRow.querySelector('[data-picker-toggle]')||firstRow.querySelector('[name="used"]');
   // Focus the entire relevant recipe line instead of the hidden material ID input.
   try{firstRow.scrollIntoView({behavior:"smooth",block:"center"})}catch{}
   if(target?.matches?.("button,input,select,textarea"))try{target.focus({preventScroll:true})}catch{}
   try{navigator.vibrate?.([75,55,95])}catch{}
   return true;
  }
 }

 const m=msg.match(/第\s*(\d+)\s*(?:条|行|款|颗)/);
 let row=scope;
 if(m){
  const index=Math.max(0,Number(m[1])-1);
  row=scope.querySelectorAll("[data-purchase-row],[data-out-row],[data-blind-row],[data-bom-row]")[index]||scope;
 }
 const rules=[
  [/照片|图片|拍照/,['[data-preview="main"]','#hand-photo','#daily-image-file','[data-image]']],
  [/外购实际|外购成本/,['[name="extraPurchaseCost"]']],
  [/出摊费|店铺运营费|经营费用/,['[name="overheadAmount"]']],
  [/硬度/,['[name="hardness"]','[name="b-hardness"]','[data-col="hardness"]','#daily-hardness']],
  [/使用状态/,['[name="usageStatus"]','[name="b-usageStatus"]','[data-field="usageStatus"]','[data-col="usageStatus"]','#daily-usage-status']],
  [/物料类型|具体类型|散珠、素串/,['[name="purchaseType"]','[data-col="purchaseType"]','#daily-purchase-type']],
  [/大类/,['[name="beadGroup"]','[name="b-group"]','[data-col="group"]','#daily-bead-group']],
  [/类别|配件分类/,['[name="kind"]','[data-col="kind"]','[data-col="accessoryGroup"]','#daily-accessory-group']],
  [/品类/,['[name="subtype"]','[name="b-subtype"]','#daily-subtype']],
  [/手围|链长|戒号|戒围/,['[name="craftSize"]','#hand-size']],
  [/作品类型|手作类型/,['[name="craftType"]','#hand-type']],
  [/名称|名字/,['[name="name"]','[name="b-name"]','[data-field="name"]','[data-col="name"]','#daily-name','#hand-name']],
  [/售价/,['[name="price"]','[data-field="price"]','#hand-price']],
  [/总价|进价|成本|价格|单价/,['[name="manualUnitCost"]','[name="totalPrice"]','[name="buyPrice"]','[data-field="cost"]','[data-col="price"]','#daily-total']],
  [/用量|库存物料|配方|批次|单位不一致/,['[data-picker-query]','[name="used"]','[data-picker-toggle]']],
  [/数量|件数|颗数/,['[name="producedQty"]','[name="qty"]','[data-field="qty"]','[data-col="qty"]','#daily-qty','#hand-count']],
  [/渠道/,['[name="sourceChannel"]','[data-field="channel"]','[data-col="channel"]','#daily-source-channel']],
  [/日期/,['[name="date"]','#daily-date','#batch-date']]
 ];
 let control=null;
 for(const [re,selectors] of rules)if(re.test(msg)){
  control=first(row,selectors)||first(scope,selectors);if(control)break;
 }
 if(!control&&/请|缺少|不正确|无效|不足|未完善|未填|未选择|确认|需要|必须|不能为空/.test(msg))control=first(row,[controls])||first(scope,[controls]);
 if(control)return focus(control,msg,scope);
 return false;
}
document.addEventListener("input",event=>{
 const container=event.target.closest?.(".form-focus-invalid");
 if(container){container.classList.remove("form-focus-invalid");container.querySelectorAll(".form-focus-invalid-label").forEach(x=>x.classList.remove("form-focus-invalid-label"));container.querySelectorAll(".form-focus-tip").forEach(x=>x.remove())}
},true);
document.addEventListener("change",event=>{
 const container=event.target.closest?.(".form-focus-invalid");
 if(container){container.classList.remove("form-focus-invalid");container.querySelectorAll(".form-focus-invalid-label").forEach(x=>x.classList.remove("form-focus-invalid-label"));container.querySelectorAll(".form-focus-tip").forEach(x=>x.remove())}
},true);
window.FormFocus={preflight,handle:fromMessage,focus,clear};
})();